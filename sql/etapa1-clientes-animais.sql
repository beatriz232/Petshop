-- =====================================================================
--  PET SHOP — ETAPA 1: endereço dos clientes + cadastro de animais
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Só ADICIONA coisas: não apaga nem recria nenhuma tabela.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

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

drop policy if exists "ler (logados)"     on animais;
drop policy if exists "inserir (logados)" on animais;
drop policy if exists "alterar (logados)" on animais;
create policy "ler (logados)"     on animais for select to authenticated using (true);
create policy "inserir (logados)" on animais for insert to authenticated with check (true);
create policy "alterar (logados)" on animais for update to authenticated using (true) with check (true);

revoke delete on animais from anon, authenticated;
