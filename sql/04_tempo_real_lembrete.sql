-- =====================================================================
--  PET SHOP — 04: ATUALIZAÇÃO AUTOMÁTICA (Realtime) + LEMBRETE DE RELATÓRIO
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 03_historico_erros.sql.
--  Não altera nenhuma tabela existente. Pode rodar mais de uma vez.
-- =====================================================================

-- Confere se os arquivos anteriores já foram rodados
do $$
begin
  if to_regclass('public.vendas') is null then
    raise exception 'FALTA RODAR ANTES: sql/01_banco_inicial.sql';
  end if;
  if to_regclass('public.animais') is null then
    raise exception 'FALTA RODAR ANTES: sql/02_clientes_animais.sql';
  end if;
  if to_regprocedure('public.registrar_historico()') is null then
    raise exception 'FALTA RODAR ANTES: sql/03_historico_erros.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1) REALTIME: avisa as telas abertas quando algo muda nestas tabelas.
--    (O Realtime respeita a segurança: só usuários logados recebem.)
--    agendamentos e entregas ainda não existem: são incluídas pelo 05_
--    e pelo 06_ (ou rodando este arquivo de novo depois).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach t in array array['vendas', 'itens_venda', 'pagamentos', 'clientes', 'animais', 'agendamentos', 'entregas'] loop
    if to_regclass('public.' || t) is not null
       and not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 2) LEMBRETE: registra, por usuário, que o relatório do mês já foi
--    baixado (ou que ele clicou "Já baixei"). Vale em todos os aparelhos.
-- ---------------------------------------------------------------------
create table if not exists relatorios_baixados (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null default auth.uid(),
  mes         text not null check (mes ~ '^\d{4}-\d{2}$'),   -- ex.: 2026-12
  como        text not null check (como in ('baixou', 'ja_baixei')),
  created_at  timestamptz not null default now(),
  unique (usuario_id, mes)
);

alter table relatorios_baixados enable row level security;

-- cada usuário logado só vê e só grava os próprios lembretes
-- (só cria as regras se a tabela ainda não tiver nenhuma: depois do
-- 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'relatorios_baixados') then
    create policy "ler (próprio usuário)"     on relatorios_baixados for select to authenticated using (usuario_id = auth.uid());
    create policy "inserir (próprio usuário)" on relatorios_baixados for insert to authenticated with check (usuario_id = auth.uid());
  end if;
end $$;

revoke update, delete on relatorios_baixados from anon, authenticated;
