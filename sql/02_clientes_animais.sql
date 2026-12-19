-- =====================================================================
--  PET SHOP — 02: endereço dos clientes + cadastro de animais
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Só ADICIONA coisas: não apaga nem recria nenhuma tabela.
--  Rode DEPOIS do 01_banco_inicial.sql.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- Confere se o arquivo anterior já foi rodado
do $$
begin
  if to_regclass('public.vendas') is null then
    raise exception 'FALTA RODAR ANTES: sql/01_banco_inicial.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- CLIENTES: novos campos de endereço (todos opcionais)
-- ---------------------------------------------------------------------
alter table clientes add column if not exists endereco          text;
alter table clientes add column if not exists bairro            text;
alter table clientes add column if not exists ponto_referencia  text;

-- ---------------------------------------------------------------------
-- ANIMAIS: um cliente pode ter vários
-- ---------------------------------------------------------------------
create table if not exists animais (
  id           uuid primary key default gen_random_uuid(),
  cliente_id   uuid not null references clientes(id),
  nome         text not null check (length(trim(nome)) > 0),
  porte        text not null check (porte in ('Pequeno', 'Médio', 'Grande', 'Gigante')),
  raca         text,
  observacoes  text,
  created_at   timestamptz not null default now(),
  excluido_em  timestamptz
);

create index if not exists animais_cliente_idx on animais(cliente_id);

-- ---------------------------------------------------------------------
-- SEGURANÇA (RLS) — igual às outras tabelas: só usuários logados,
-- sem DELETE (excluir = preencher excluido_em e ir para a Lixeira).
-- ---------------------------------------------------------------------
alter table animais enable row level security;

-- (só cria as regras se a tabela ainda não tiver nenhuma: depois do
-- 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa)
do $$
declare t text;
begin
  foreach t in array array['animais'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy "ler (logados)" on %I for select to authenticated using (true)', t);
      execute format('create policy "inserir (logados)" on %I for insert to authenticated with check (true)', t);
      execute format('create policy "alterar (logados)" on %I for update to authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

revoke delete on animais from anon, authenticated;
