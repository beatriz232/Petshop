-- =====================================================================
--  PET SHOP — 05: BANHO E TOSA
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 04_tempo_real_lembrete.sql.
--  Cria 2 tabelas novas e atualiza a view do saldo dos clientes
--  (mesmas colunas de antes; agora soma também banho e tosa "A prazo").
--  Não apaga nem altera nenhuma tabela existente. Pode rodar de novo.
-- =====================================================================

-- Confere se os arquivos anteriores já foram rodados (senão, para aqui
-- sem mudar nada e diz qual falta).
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
  if to_regclass('public.relatorios_baixados') is null then
    raise exception 'FALTA RODAR ANTES: sql/04_tempo_real_lembrete.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- PREÇOS PADRÃO (tela "Configurar preços")
-- chave: 'Banho|Pequeno', 'Tosa|Grande', ... e 'taxa_busca'
-- ---------------------------------------------------------------------
create table if not exists precos_banho_tosa (
  id          uuid primary key default gen_random_uuid(),
  chave       text not null unique check (length(trim(chave)) > 0),
  valor       numeric(12,2) not null default 0 check (valor >= 0),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- AGENDAMENTOS
-- ---------------------------------------------------------------------
create table if not exists agendamentos (
  id               uuid primary key default gen_random_uuid(),
  data             date not null,
  horario          time not null,
  cliente_id       uuid not null references clientes(id),
  animal_id        uuid not null references animais(id),
  servicos         text[] not null
                   check (cardinality(servicos) > 0 and servicos <@
                          array['Banho', 'Tosa', 'Banho e Tosa', 'Tosa higiênica', 'Hidratação', 'Outro']::text[]),
  servico_outro    text,                                   -- descrição quando marcar "Outro"
  valor            numeric(12,2) not null default 0 check (valor >= 0),   -- valor dos serviços
  busca_entrega    boolean not null default false,
  taxa_busca       numeric(12,2) not null default 0 check (taxa_busca >= 0),
  total            numeric(12,2) generated always as (valor + taxa_busca) stored,
  observacoes      text,
  status           text not null default 'Agendado'
                   check (status in ('Agendado', 'Em atendimento', 'Pronto', 'Entregue', 'Cancelado')),
  forma_pagamento  text check (forma_pagamento in ('Dinheiro', 'Pix', 'Cartão', 'A prazo')),
  data_pagamento   date,                                   -- quando foi pago / lançado a prazo
  created_at       timestamptz not null default now(),
  excluido_em      timestamptz,
  constraint agendamento_pagamento_com_data check ((forma_pagamento is null) = (data_pagamento is null)),
  constraint agendamento_taxa_so_com_busca  check (busca_entrega or taxa_busca = 0)
);

create index if not exists agendamentos_data_idx    on agendamentos(data, horario);
create index if not exists agendamentos_cliente_idx on agendamentos(cliente_id);
create index if not exists agendamentos_animal_idx  on agendamentos(animal_id);
create index if not exists agendamentos_nao_pagos_idx on agendamentos(status)
  where forma_pagamento is null and excluido_em is null;

-- ---------------------------------------------------------------------
-- SALDO DOS CLIENTES: agora soma vendas "A prazo" + banho e tosa
-- "A prazo" (que não esteja cancelado nem na lixeira).
-- Mesmas colunas, na mesma ordem: o sistema atual continua funcionando.
-- ---------------------------------------------------------------------
create or replace view saldo_clientes with (security_invoker = true) as
select
  c.id,
  c.nome,
  c.telefone,
  coalesce(v.total_prazo, 0) + coalesce(a.total_prazo, 0)                             as total_prazo,
  coalesce(p.total_pago, 0)                                                           as total_pago,
  coalesce(v.total_prazo, 0) + coalesce(a.total_prazo, 0) - coalesce(p.total_pago, 0) as saldo,
  p.ultimo_pagamento
from clientes c
left join (
  select cliente_id, sum(total) as total_prazo
  from vendas
  where forma_pagamento = 'A prazo' and excluido_em is null
  group by cliente_id
) v on v.cliente_id = c.id
left join (
  select cliente_id, sum(total) as total_prazo
  from agendamentos
  where forma_pagamento = 'A prazo' and excluido_em is null and status <> 'Cancelado'
  group by cliente_id
) a on a.cliente_id = c.id
left join (
  select cliente_id, sum(valor) as total_pago, max(data) as ultimo_pagamento
  from pagamentos
  where excluido_em is null
  group by cliente_id
) p on p.cliente_id = c.id;

-- ---------------------------------------------------------------------
-- SEGURANÇA (RLS) — só usuários logados, sem DELETE
-- ---------------------------------------------------------------------
alter table precos_banho_tosa enable row level security;
alter table agendamentos      enable row level security;

-- (só cria as regras se a tabela ainda não tiver nenhuma: depois do
-- 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa)
do $$
declare t text;
begin
  foreach t in array array['precos_banho_tosa', 'agendamentos'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy "ler (logados)" on %I for select to authenticated using (true)', t);
      execute format('create policy "inserir (logados)" on %I for insert to authenticated with check (true)', t);
      execute format('create policy "alterar (logados)" on %I for update to authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

revoke delete on precos_banho_tosa, agendamentos from anon, authenticated;

-- ---------------------------------------------------------------------
-- HISTÓRICO DE ALTERAÇÕES + ATUALIZAÇÃO AUTOMÁTICA nas tabelas novas
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['agendamentos', 'precos_banho_tosa'] loop
    execute format('drop trigger if exists historico_%s on %I', t, t);
    execute format('create trigger historico_%s after insert or update or delete on %I
                    for each row execute function registrar_historico()', t, t);

    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
