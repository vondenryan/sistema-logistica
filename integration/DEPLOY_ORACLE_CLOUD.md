# Deploy numa VM da Oracle Cloud

Guia para publicar o HexLog numa instância Always Free da Oracle Cloud Infrastructure (OCI), com o banco no Supabase. É um deploy de demonstração para o projeto acadêmico, não uma configuração de produção.

## Viabilidade

| Item | Situação |
| --- | --- |
| Arquitetura | Todas as imagens usadas têm versão `arm64` e `amd64`: `eclipse-temurin:21-jre-jammy`, `nginx:1.28-alpine`, `axllent/mailpit:v1.27.8` e `postgres:16`. O JAR e os arquivos das interfaces não dependem de arquitetura. |
| Forma recomendada | `VM.Standard.A1.Flex` (Ampere, arm64) com Ubuntu 24.04. O limite Always Free atual é de 2 OCPU e 12 GB no total, o que sobra para o backend, o gateway e o Mailpit. |
| Forma não recomendada | `VM.Standard.E2.1.Micro` (1 GB de RAM). Com o banco no Supabase talvez rode com `BACKEND_JAVA_OPTS=-Xmx384m`, mas não compila o projeto e fica sem folga. |
| Banco | Supabase pelo *Session pooler*, que é IPv4 e funciona a partir da VM sem configuração de IPv6. A saída da VM para a internet é liberada por padrão na OCI. |
| Rota e frete | O backend precisa alcançar o OSRM configurado em `OSRM_BASE_URL`. Um OSRM em rede privada (de laboratório, por exemplo) não é acessível da nuvem. |
| E-mail | Continua indo para o Mailpit, cuja interface fica só em `127.0.0.1` da VM (acesso por túnel SSH). Nenhum e-mail sai para a internet. |
| HTTPS | Não incluído. O gateway atende HTTP na porta 80, então as senhas de login trafegam sem criptografia. Use apenas contas de demonstração. |
| Ociosidade da VM | A Oracle pode parar instâncias Always Free que ficam ociosas por 7 dias (CPU, rede e, no A1, memória abaixo do limite da política). Se a VM parar, reinicie-a pelo console. |
| Ociosidade do banco | O Supabase pausa projetos do plano gratuito com pouca atividade por cerca de 7 dias. Com o projeto pausado, o backend não conecta; retome em **Resume project** no painel, sem perda de dados. Confira os dois antes de uma apresentação. |

## 1. Criar a VM e liberar a porta 80

1. No console da OCI, crie uma instância com a forma `VM.Standard.A1.Flex` (até 2 OCPU e 12 GB) e a imagem Ubuntu 24.04, numa sub-rede pública, com sua chave SSH.
2. Na *Security List* (ou NSG) da sub-rede, adicione uma regra de entrada: origem `0.0.0.0/0`, TCP, porta de destino `80`. Não abra as portas 18025 (Mailpit) nem 5432.

As imagens Ubuntu da OCI trazem um firewall `iptables` que só aceita SSH na cadeia `INPUT` e rejeita o resto no fim da `FORWARD`. Para o HexLog não é preciso mudar esse firewall. A porta 80 é publicada pelo Docker, e o tráfego de fora chega ao gateway pelo DNAT e pela cadeia `FORWARD`, não pela `INPUT`. O Docker põe as regras dele no início da `FORWARD`, antes do `REJECT` da imagem. Isso foi conferido reproduzindo essas regras com Docker 29, mas não numa VM da OCI.

O cuidado é outro: com o Docker rodando, não use `netfilter-persistent save` nem `reload` (nem `iptables-restore`). Recarregar as regras salvas apaga as regras do Docker, e a porta 80 para de responder até reiniciar o Docker (`sudo systemctl restart docker`).

## 2. Instalar Docker e preparar o projeto

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker "$USER"   # saia e entre de novo no SSH
```

O `compose.oracle.yml` usa `!override`, que exige Docker Compose 2.24.4 ou mais recente. Confira com `docker compose version`; se o pacote da distribuição for mais antigo, instale o plugin pelo repositório oficial do Docker.

Clone o repositório na VM e gere os artefatos de uma destas formas:

- **Na própria VM (A1):** instale JDK 21, Maven 3.9 e Node 22 e rode `bash integration/build.sh`, como no [README da integração](README.md#subir).
- **Na sua máquina:** rode `bash integration/build.sh` e copie a pasta `integration/artifacts/` para o mesmo caminho na VM (por exemplo com `scp -r`). O conteúdo serve para arm64 e amd64.

## 3. Configurar e subir

Em `integration/`, crie o `.env` privado a partir do `.env.example` com permissão restrita (`chmod 600 .env`). Preencha `JWT_SECRET`, `FREIGHT_TARIFF_PER_KM`, `OSRM_BASE_URL` e as variáveis do Supabase descritas em [Usar o banco do Supabase](README.md#usar-o-banco-do-supabase). Opcionalmente, defina `PUBLIC_HTTP_PORT` (padrão 80) e `BACKEND_JAVA_OPTS` (padrão `-XX:MaxRAMPercentage=50`).

```bash
cd integration
docker compose -f compose.yml -f compose.supabase.yml -f compose.oracle.yml up -d --build --wait
curl -fsS http://127.0.0.1/ready
```

Antes da primeira subida, desative a Data API do Supabase ou, se for mantê-la, rode o `supabase-protect-public.sql` logo depois. Para contas de demonstração, rode os seeds. Os comandos, que primeiro carregam o `.env` no shell, estão em [Rodar scripts SQL no Supabase](README.md#rodar-scripts-sql-no-supabase). Depois abra `http://<IP público da VM>/`.

Os serviços sobem de novo sozinhos após um reboot (`restart: unless-stopped`). Para ver os e-mails no Mailpit a partir da sua máquina:

```bash
ssh -L 18025:127.0.0.1:18025 ubuntu@<IP público da VM>
```

e abra http://127.0.0.1:18025/.

Para atualizar a versão: `git pull`, gere os artefatos de novo e repita o `up` com `--build`.

## Se a página não abrir

- Na VM, `curl http://127.0.0.1/ready` deve responder. Se não responder, veja `docker compose logs backend`; uma falha de conexão com o banco costuma ser o host do pooler, o usuário `postgres.<id>` ou a falta de `sslmode=require`.
- Se responde na VM mas não de fora, confira a regra de entrada da porta 80 na Security List. Depois confira se as regras do Docker vêm antes do `REJECT` na cadeia `FORWARD` (`sudo iptables -L FORWARD --line-numbers`: `DOCKER-USER` e `DOCKER-FORWARD` nas primeiras linhas). Se não vierem, rode `sudo systemctl restart docker`.
- Se o backend não conecta ao banco depois de dias parado, confira se o projeto do Supabase não foi pausado.
