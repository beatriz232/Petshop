-- =====================================================================
--  PET SHOP — ATUALIZAÇÃO AUTOMÁTICA (Realtime) + LEMBRETE DE RELATÓRIO
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do suporte-historico-erros.sql.
--  Não altera nenhuma tabela existente. Pode rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) REALTIME: avisa as telas abertas quando algo muda nestas tabelas.
--    (O Realtime respeita a segurança: só usuários logados recebem.)
--    agendamentos e entregas ainda não existem: são incluídas pelos SQLs
--    das etapas 2 e 3 (ou rodando este arquivo de novo depois).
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
drop policy if exists "ler (próprio usuário)"     on relatorios_baixados;
drop policy if exists "inserir (próprio usuário)" on relatorios_baixados;
create policy "ler (próprio usuário)"     on relatorios_baixados for select to authenticated using (usuario_id = auth.uid());
create policy "inserir (próprio usuário)" on relatorios_baixados for insert to authenticated with check (usuario_id = auth.uid());

revoke update, delete on relatorios_baixados from anon, authenticated;
