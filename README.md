# HexLog — Sistema de Logística

Projeto acadêmico da disciplina de Arquitetura de Sistemas. O HexLog é um monólito modular em Java 21 com Spring Boot e três interfaces em Vue 3. Ele cobre o ciclo de uma entrega: pedido, cotação de frete, rota, atribuição de frota, entrega, rastreamento público, e-mails e documentos em PDF.

## Módulos

| Pessoa | Workspace | Responsabilidade | Interface |
| --- | --- | --- | --- |
| P1 | [`workspaces/pessoa-1`](workspaces/pessoa-1/README.md) | Identidade (JWT), pedidos, frete e rotas | `/pedidos/` |
| P2 | [`workspaces/pessoa-2`](workspaces/pessoa-2/README.md) | Lojas, origens, fornecedores, transportadoras, motoristas, veículos e atribuição de frota | `/frota/` |
| P3 | [`workspaces/pessoa-3`](workspaces/pessoa-3/README.md) | Entregas, rastreamento, notificações por e-mail e documentos | `/entregas/` |

Os módulos conversam apenas pelas portas Java de [`contracts.v1`](workspaces/pessoa-1/docs/CONTRACTS_V1.md), sem HTTP interno nem acesso ao banco de outro módulo. Cada workspace também roda isolado, com adaptadores fake nos perfis `dev` e `test`, como foi desenvolvido nas sprints.

## Aplicação integrada

A pasta [`integration/`](integration/README.md) junta os três módulos em um único JAR, com adaptadores reais para todas as portas. Também reúne o gateway Nginx, que serve as três interfaces e a API em `/api/v1`, o PostgreSQL 16 e o Mailpit, que recebe os e-mails.

Resumo para subir com dados de demonstração (detalhes e requisitos no README da integração):

```sh
bash integration/build.sh
cp integration/.env.example integration/.env   # preencha senha do banco, segredo JWT, OSRM e tarifa
cd integration && docker compose up -d --build --wait
```

Depois, abra http://127.0.0.1:18000/. O rastreamento público funciona sem login.

Para usar o banco do Supabase ou publicar numa VM da Oracle Cloud, veja [Usar o banco do Supabase](integration/README.md#usar-o-banco-do-supabase) e [DEPLOY_ORACLE_CLOUD.md](integration/DEPLOY_ORACLE_CLOUD.md).

## Validação

- `bash integration/verify.sh` sobe uma composição descartável e roda a jornada completa. A jornada passa por pedido, frete, rota, frota, entrega, rastreamento, e-mail e PDF. Depois o script testa os três módulos no Chromium e restaura o banco conferindo os checksums do Flyway.
- O workflow [`backend-ci.yml`](.github/workflows/backend-ci.yml) roda em todo PR para `develop` e `main`. Ele executa as suítes de backend, frontend e contrato de cada workspace e, por fim, o `verify.sh`.

## Limitações conhecidas e decisões em aberto

O sistema é acadêmico e não tem configuração de produção: o e-mail vai para o Mailpit, o gateway usa HTTP sem TLS (inclusive no deploy de demonstração na Oracle Cloud) e os testes usam um OSRM simulado. As decisões abaixo ficaram em aberto no projeto e estão tratadas de forma conservadora:

- **Cancelamento tardio de pedidos:** a regra não foi definida. Nenhum fluxo cancela rotas, e liberar a frota com o motivo `ROUTE_CANCELLED` devolve `PRECONDITION_FAILED`.
- **Tarifa de frete:** não há valor oficial. A tarifa por km é configurada por ambiente (`FREIGHT_TARIFF_PER_KM`).
- **Geocodificação:** não foi escolhido um provedor. As coordenadas da origem vêm do cadastro, e as do destino são informadas no pedido; sem elas, o pedido não pode ser confirmado.
- **Desempate na escolha do motorista:** a decisão é provisória (reservas ativas e depois UUID). Usar entregas pendentes como critério depende de decisão do grupo.
- **Versão do Spring Boot:** 3.5.7 em todos os backends, sem aprovação formal entre as equipes.
- **Adições ao contrato v1:** `GET /api/v1/routes/by-orders` e o campo `currentRouteId` de motoristas e veículos estão documentados no `CONTRACTS_V1.md` e aguardam aprovação formal.
- **Pedido pelo perfil Loja:** o formulário ainda pede os códigos da loja e da origem, porque o módulo de frota não permite à loja listar origens.
- **Supabase:** a aplicação integrada pode usar um projeto do Supabase no lugar do PostgreSQL local (`integration/compose.supabase.yml`). Os testes automáticos e o CI continuam com o PostgreSQL local.
