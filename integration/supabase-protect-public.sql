\set ON_ERROR_STOP on
-- Prefira desativar a Data API no painel (Integrations > Data API > Enable Data API):
-- o HexLog não a usa. Se ela ficar ligada, rode este script uma vez no Supabase,
-- logo depois da primeira subida do backend (que cria as tabelas).
--
-- O Supabase publica o schema public pela Data API (PostgREST) e dá aos papéis
-- anon e authenticated acesso às tabelas criadas nele. O HexLog não usa a Data API;
-- a única tabela dele em public é o histórico do Flyway do P1, que ficaria legível
-- e editável com a chave pública do projeto. Os demais schemas (identity, orders,
-- pessoa2, deliveries...) não são publicados.
--
-- O dono da tabela (postgres) não é afetado: o Flyway continua lendo e gravando.

REVOKE ALL ON TABLE public.flyway_schema_history FROM anon, authenticated;
ALTER TABLE public.flyway_schema_history ENABLE ROW LEVEL SECURITY;

-- Impede que tabelas criadas no futuro em public herdem o acesso da Data API.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
