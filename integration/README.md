# Aplicação integrada

A composição reaproveita o perfil Maven `integration` do backend P2. Um único JAR reúne a identidade JWT, pedidos, frete e rotas (P1), parceiros e frota (P2), e entregas, rastreamento, notificações e documentos (P3). A ligação usa as portas Java v1. O perfil integrado usa os adaptadores reais e tem dois resolvedores de IP com nomes distintos para login e rastreamento. O gateway substitui os cabeçalhos de IP e o backend confia apenas no IP exato do gateway.

## Base da integração

A integração começou em `076a5ae` e incorporou a `develop` de `5db7d4f`, que trouxe a Sprint 4 do P1.

| Pessoa | Sprints presentes na base atualizada, em ordem |
| --- | --- |
| P1 | Sprint 1 via `57767b3` (#2), Sprint 2 via `e510adc` (#4), Sprint 3 via `16dd845` (#5), Sprint 4 via `5db7d4f` (#7) |
| P2 | `21ae327` (#11), `3c17e53` (#13), `a9972fe` (#17), `076a5ae` (#16) |
| P3 | `7fc19f5` (#9), `36520ad` (#10), `9274902` (#12), `18acff2` (#15) |

## Subir

Requisitos: JDK 21 com `javac`, Maven 3.9, Node 22, npm e Docker Compose v2. Confira o Java que o Maven usa com `mvn -v`. No WSL, execute o build em um clone dentro da pasta pessoal do Ubuntu e use o Java, Node e npm instalados nessa distribuição.

No WSL, o script verifica os executáveis e a versão do Node antes de iniciar o Maven e usa um cache npm no Ubuntu. Use Node 22.22.2 ou mais recente da série 22. Com o NVM instalado, ative o Node na mesma janela do build.

```bash
source "$HOME/.nvm/nvm.sh"
nvm install 22
nvm use 22
node -p 'process.platform + " " + process.version'
command -v node npm
```

Na raiz, rode:

```sh
bash integration/build.sh
cp integration/.env.example integration/.env
```

Preencha o arquivo privado com uma senha para o PostgreSQL, um segredo JWT independente (ao menos 32 bytes), a URL do OSRM acessível ao backend e a tarifa aprovada para esse ambiente. Para OSRM em rede privada atrás de uma configuração de proxy, acrescente o hostname a `OSRM_NO_PROXY`. Se a sub-rede Docker padrão colidir com outra rede, ajuste `INTEGRATION_SUBNET`, `INTEGRATION_DYNAMIC_RANGE` e `GATEWAY_IPV4` juntos. O IP fixo deve estar na sub-rede e fora da faixa dinâmica.

```sh
cd integration
docker compose up -d --build --wait
curl -fsS http://127.0.0.1:18000/ready
```

O gateway abre em **http://127.0.0.1:18000/**. Use os links para pedidos, frota e entregas. As três interfaces enviam requisições ao mesmo `/api/v1`. Cada módulo mantém a sessão JWT da própria interface durante a recarga da aba. O rastreamento é acessível pelo link público sem autenticação. O Mailpit abre em **http://127.0.0.1:18025/** e recebe SMTP internamente em `mailpit:1025`. O PostgreSQL e o servidor Java ficam na rede do Compose. A prontidão exige que o Spring conclua a inicialização, incluindo o Flyway, e consiga consultar o banco.

Para dados de demonstração, defina `INTEGRATION_PROFILE=integration-demo` no arquivo privado antes de subir. Esse perfil cria parceiros e frota fictícios e usa as mesmas portas e a mesma identidade JWT da integração. Em um banco descartável, exporte uma senha de demonstração e faça o seed das contas:

```sh
export P2_SMOKE_PASSWORD="$(openssl rand -hex 16)"
docker compose exec -T -e P2_SMOKE_PASSWORD postgres psql -U logistics -d logistics \
  < ../workspaces/pessoa-2/scripts/seed-integration-actors.sql
docker compose exec -T -e P2_SMOKE_PASSWORD postgres psql -U logistics -d logistics \
  < ../workspaces/pessoa-3/scripts/seed-smoke-drivers.sql
```

Use `sprint4-operator@example.invalid` para administrar e `sprint4-driver@example.invalid` para o motorista predefinido. Ao iniciar uma rota, o motorista registra a entrada em trânsito no painel. Quando todas as entregas estiverem concluídas, um operador pode concluir a rota pelo painel P1 ou com `POST /api/v1/routes/{id}/complete` e corpo `{}`. O comando verifica as entregas pela porta do P3 e libera motorista e veículo pela porta do P2 na mesma transação. Repetir o comando devolve a rota concluída.

## Usar o banco do Supabase

O arquivo `compose.supabase.yml` troca o PostgreSQL local por um projeto do Supabase. O backend continua igual: o Flyway cria os schemas e tabelas na primeira subida e valida os checksums nas seguintes. O PostgreSQL local não sobe e o volume dele fica intacto. Para voltar ao banco local, basta subir sem esse arquivo. O arquivo usa `!override`, que exige Docker Compose 2.24.4 ou mais recente (`docker compose version`).

No painel do Supabase, abra **Connect** e copie os dados do **Session pooler**. Não use a conexão direta, que só funciona por IPv6, e o Docker costuma ter apenas IPv4. Também não use o *Transaction pooler* (porta 6543), que não aceita prepared statements nem o Flyway. No `.env` privado, preencha:

| Variável | Valor |
| --- | --- |
| `SUPABASE_DB_URL` | `'jdbc:postgresql://<host do session pooler>:5432/postgres?sslmode=require'` |
| `SUPABASE_DB_USER` | `postgres.<id do projeto>`, como aparece no painel |
| `DB_PASSWORD` | `'<senha do banco do projeto Supabase>'` |
| `SUPABASE_POOL_SIZE` | opcional; padrão 5, por causa do limite de conexões do pooler no plano gratuito |

Coloque a URL e a senha entre aspas simples. Assim o Compose e o shell leem o mesmo valor, mesmo com `$`, `&` ou espaço. Não coloque a senha na URL nem em arquivos versionados.

```sh
cd integration
docker compose -f compose.yml -f compose.supabase.yml up -d --build --wait
```

O SSL é obrigatório: sem ele o backend não conecta. O `sslmode=require` criptografa a conexão, mas não confere o certificado do servidor. Para conferir, baixe o certificado da CA em **Database Settings → SSL Configuration**, salve como `integration/supabase-ca.crt`, troque a URL para `...?sslmode=verify-full&sslrootcert=/app/supabase-ca.crt` e monte o arquivo no backend com um override local não versionado, por exemplo `compose.ca.yml`:

```yaml
services:
  backend:
    volumes:
      - ./supabase-ca.crt:/app/supabase-ca.crt:ro
```

e acrescente `-f compose.ca.yml` ao comando de subida.

### Proteger o schema public

O Supabase publica o schema `public` pela Data API, e a única tabela do HexLog nele é o histórico do Flyway do P1. O HexLog não usa a Data API, então o mais simples é **desativá-la no painel antes da primeira subida** (**Integrations → Data API**, opção **Enable Data API**). Assim o histórico nunca fica exposto, mesmo que ninguém lembre de rodar o script abaixo.

Se preferir manter a Data API ligada, rode uma vez o `supabase-protect-public.sql` logo depois da primeira subida. Ele tira o acesso dos papéis `anon` e `authenticated` ao histórico e às tabelas futuras do `public`.

### Rodar scripts SQL no Supabase

O `docker compose` lê o `.env`, mas o shell não. Carregue as variáveis antes de usar o psql do Docker (ainda em `integration/`):

```sh
set -a; . ./.env; set +a
PSQL_CONN="host=<host do session pooler> port=5432 dbname=postgres user=$SUPABASE_DB_USER sslmode=require"

docker run --rm -i -e PGPASSWORD="$DB_PASSWORD" postgres:16 psql "$PSQL_CONN" \
  < supabase-protect-public.sql
```

Para as contas de demonstração, defina também `P2_SMOKE_PASSWORD` no `.env` (a senha das contas) e rode os seeds com o mesmo `PSQL_CONN`:

```sh
for seed in ../workspaces/pessoa-2/scripts/seed-integration-actors.sql \
            ../workspaces/pessoa-3/scripts/seed-smoke-drivers.sql; do
  docker run --rm -i -e PGPASSWORD="$DB_PASSWORD" -e P2_SMOKE_PASSWORD postgres:16 \
    psql "$PSQL_CONN" < "$seed"
done
```

Os seeds acham o `pgcrypto` tanto em `public` (banco local) quanto em `extensions` (Supabase).

### Pausa por inatividade

O Supabase pausa projetos do plano gratuito que ficam cerca de 7 dias com pouca atividade. O backend passa a falhar ao conectar. Para voltar, abra o projeto no painel e clique em **Resume project**; os dados e as configurações são mantidos. Antes de uma apresentação, confira se o projeto está ativo.

Para publicar o sistema numa VM, veja [DEPLOY_ORACLE_CLOUD.md](DEPLOY_ORACLE_CLOUD.md).

## Diagnosticar a cotação no OSRM real

Um `502` com código `UPSTREAM_ERROR` significa que o backend recebeu uma resposta inesperada do OSRM. Depois de reproduzir, confira o código e os detalhes da requisição de frete na aba **Rede** do navegador. Execute os comandos abaixo em `integration/` para verificar o log e consultar a URL configurada com coordenadas de exemplo a partir da rede do backend.

```bash
docker compose logs --since 5m backend | grep -i osrm
docker compose exec -T backend sh -c '
  curl -sS --max-time 10 -i "${OSRM_BASE_URL%/}/route/v1/driving/-49.074,-26.483;-49.067,-26.478?overview=false"
'
```

Uma resposta funcional contém `"code":"Ok"` e a distância da rota. Se o exemplo funcionar, repita a consulta localmente com as coordenadas do pedido afetado na ordem `longitude,latitude;longitude,latitude`. Se o log indicar redirecionamento ou a resposta tiver o cabeçalho `Location`, confirme com o responsável pelo serviço a URL base final antes de configurar `OSRM_BASE_URL`. Ao compartilhar a saída, remova credenciais e coordenadas de clientes. O teste automatizado abaixo usa um OSRM simulado.

## Validar

Instale a dependência dos testes de contrato no mesmo ambiente Python que executará o smoke integrado. Ele usa o schema v1 para validar as respostas de erro do gateway.

```sh
python3 -m pip install -r workspaces/pessoa-1/contract-tests/requirements.txt
```

Na raiz, após o build, rode `bash integration/verify.sh` com Python 3, OpenSSL, curl e `pdftotext` instalados. O script usa um projeto Compose descartável, portas locais 18000 e 18025 e uma resposta OSRM determinística. Use `TEST_GATEWAY_PORT` e `TEST_MAILPIT_PORT` para trocar essas portas. O smoke cadastra os recursos, testa autorização e rastreamento, confirma a entrega, confere notificações e PDFs e faz duas rotas disputarem o par liberado. Em seguida restaura uma cópia do banco com dados e histórico Flyway e compara os checksums e as reservas após reiniciar. Ele limpa os recursos descartáveis ao terminar.

Para validar também a navegação no Chromium, instale Playwright para Python e seu navegador, depois execute `RUN_BROWSER_SMOKE=1 bash integration/verify.sh`. Com Chromium instalado no sistema, use `CHROMIUM_PATH` com o caminho do executável.

A CI executa as suítes isoladas dos três workspaces e os contratos, compila os três frontends e executa a jornada pelo Compose. As migrações versionadas já existentes continuam nos conjuntos de origem, com históricos independentes para o núcleo, P2 e P3. A restauração automatizada cobre cópias de um banco integrado. Para trazer dados de um workspace isolado, siga as regras de importação do módulo, especialmente para tabelas da Pessoa 2 que precisam estar no schema `pessoa2`.

## Pontos para revisão do contrato v1

Estes pontos registram o comportamento existente para revisão do grupo. A aprovação formal das extensões e uma eventual mudança de regra ou estrutura devem ficar registradas no contrato.

| Tema | Implementação atual |
| --- | --- |
| Entregas por motorista | `DriverRouteLookupPort.findRouteIdsByDriver(UUID)` consulta as rotas atribuídas ao motorista para restringir a listagem de entregas no P3. |
| Pedidos | `PATCH /api/v1/orders/{id}` atualiza rascunhos. `GET /api/v1/orders/{id}/freight-quote` recupera a cotação salva. `GET /api/v1/orders/{id}/route` informa o vínculo com a rota a operadores e administradores. |
| Rotas | `GET /api/v1/routes` lista as rotas com paginação para operadores e administradores. `POST /api/v1/routes/{id}/complete` conclui a rota quando todas as entregas estão concluídas e libera a frota. |
| Entregas | `GET /api/v1/deliveries/{id}` consulta os detalhes da entrega. `GET /api/v1/deliveries/{id}/events` consulta o histórico com a autorização da entrega. |
| Fixtures | Os testes de contrato do P1 leem `workspaces/pessoa-1/contract-tests/fixtures/` e os testes Java do P3 leem `workspaces/pessoa-3/backend/src/test/resources/contracts/v1/fixtures/`. A centralização depende de combinar o caminho canônico e migrar os consumidores. |

A organização do P2, o desempate da frota e os históricos Flyway estão descritos no [guia de integração do P2](../workspaces/pessoa-2/INTEGRATION.md).
