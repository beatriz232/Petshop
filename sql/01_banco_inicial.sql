-- =====================================================================
--  PET SHOP — 01: criação do banco de dados
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Depois rode, em ordem, 02_, 03_, 04_... (todos da pasta sql/).
--  Pode rodar mais de uma vez sem problema: numa nova execução ele NÃO
--  volta a view saldo_clientes para a versão antiga e NÃO afrouxa as
--  regras de acesso criadas pelos arquivos seguintes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- TABELAS
-- ---------------------------------------------------------------------

create table if not exists clientes (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  telefone    text,
  created_at  timestamptz not null default now()
);

create table if not exists vendas (
  id               uuid primary key default gen_random_uuid(),
  data             date not null default current_date,
  forma_pagamento  text not null
                   check (forma_pagamento in ('Dinheiro', 'Pix', 'Cartão', 'A prazo')),
  cliente_id       uuid references clientes(id),
  total            numeric(12,2) not null default 0,
  created_at       timestamptz not null default now(),
  excluido_em      timestamptz,
  constraint prazo_exige_cliente
    check (forma_pagamento <> 'A prazo' or cliente_id is not null)
);

create table if not exists itens_venda (
  id              uuid primary key default gen_random_uuid(),
  venda_id        uuid not null references vendas(id),
  produto         text not null check (length(trim(produto)) > 0),
  quantidade      numeric(12,3) not null check (quantidade > 0),
  unidade         text not null default 'un' check (unidade in ('un', 'kg')),
  preco_unitario  numeric(12,2) not null check (preco_unitario >= 0),
  subtotal        numeric(12,2) not null,
  created_at      timestamptz not null default now()
);

create table if not exists pagamentos (
  id               uuid primary key default gen_random_uuid(),
  cliente_id       uuid not null references clientes(id),
  data             date not null default current_date,
  valor            numeric(12,2) not null check (valor > 0),
  forma_pagamento  text not null check (forma_pagamento in ('Dinheiro', 'Pix', 'Cartão')),
  created_at       timestamptz not null default now(),
  excluido_em      timestamptz
);

create index if not exists vendas_data_idx        on vendas(data);
create index if not exists vendas_cliente_idx     on vendas(cliente_id);
create index if not exists itens_venda_venda_idx  on itens_venda(venda_id);
create index if not exists itens_venda_prod_idx   on itens_venda(lower(produto), created_at desc);
create index if not exists pagamentos_cliente_idx on pagamentos(cliente_id);
create index if not exists pagamentos_data_idx    on pagamentos(data);

-- ---------------------------------------------------------------------
-- VIEWS
-- ---------------------------------------------------------------------

-- Saldo devedor de cada cliente (ignora o que está na lixeira).
-- Só é criada numa instalação NOVA: a versão atual (que também soma banho
-- e tosa "A prazo") está no 05_banho_tosa.sql. Assim, rodar este arquivo
-- de novo não troca a view pela versão antiga.
do $$
begin
  if to_regclass('public.saldo_clientes') is null then
    execute $v$
      create view saldo_clientes with (security_invoker = true) as
      select
        c.id,
        c.nome,
        c.telefone,
        coalesce(v.total_prazo, 0)                             as total_prazo,
        coalesce(p.total_pago, 0)                              as total_pago,
        coalesce(v.total_prazo, 0) - coalesce(p.total_pago, 0) as saldo,
        p.ultimo_pagamento
      from clientes c
      left join (
        select cliente_id, sum(total) as total_prazo
        from vendas
        where forma_pagamento = 'A prazo' and excluido_em is null
        group by cliente_id
      ) v on v.cliente_id = c.id
      left join (
        select cliente_id, sum(valor) as total_pago, max(data) as ultimo_pagamento
        from pagamentos
        where excluido_em is null
        group by cliente_id
      ) p on p.cliente_id = c.id
    $v$;
  end if;
end $$;

-- Nomes de produtos já vendidos, com o último preço e a última unidade usados
create or replace view produtos_usados with (security_invoker = true) as
select distinct on (lower(trim(i.produto)))
  trim(i.produto)   as produto,
  i.preco_unitario  as ultimo_preco,
  i.unidade         as ultima_unidade,
  i.created_at
from itens_venda i
order by lower(trim(i.produto)), i.created_at desc;

-- ---------------------------------------------------------------------
-- FUNÇÃO: registrar venda (tudo ou nada)
-- Grava a venda e os itens numa única transação. Se o cliente informado
-- pelo nome não existir, ele é cadastrado automaticamente.
-- p_id é gerado no navegador: se a mesma venda for enviada duas vezes
-- (ex.: internet caiu na resposta), ela NÃO é duplicada.
-- p_itens: [{"produto":"Ração 1kg","quantidade":2,"unidade":"un","preco":25.9}, ...]
-- ---------------------------------------------------------------------

create or replace function registrar_venda(
  p_id            uuid,
  p_data          date,
  p_forma         text,
  p_cliente_id    uuid,
  p_cliente_nome  text,
  p_itens         jsonb
) returns uuid
language plpgsql
as $$
declare
  v_cliente  uuid := p_cliente_id;
  v_item     jsonb;
  v_qtd      numeric;
  v_preco    numeric;
  v_sub      numeric;
  v_total    numeric := 0;
begin
  -- já gravada antes? devolve a mesma
  if exists (select 1 from vendas where id = p_id) then
    return p_id;
  end if;

  if jsonb_array_length(coalesce(p_itens, '[]'::jsonb)) = 0 then
    raise exception 'A venda precisa de pelo menos um item';
  end if;

  if v_cliente is null and length(trim(coalesce(p_cliente_nome, ''))) > 0 then
    select id into v_cliente
      from clientes
     where lower(trim(nome)) = lower(trim(p_cliente_nome))
     order by created_at
     limit 1;
    if v_cliente is null then
      insert into clientes (nome) values (trim(p_cliente_nome)) returning id into v_cliente;
    end if;
  end if;

  insert into vendas (id, data, forma_pagamento, cliente_id)
  values (p_id, p_data, p_forma, v_cliente);

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_qtd   := (v_item->>'quantidade')::numeric;
    v_preco := round((v_item->>'preco')::numeric, 2);
    v_sub   := round(v_qtd * v_preco, 2);

    insert into itens_venda (venda_id, produto, quantidade, unidade, preco_unitario, subtotal)
    values (p_id, trim(v_item->>'produto'), v_qtd, coalesce(v_item->>'unidade', 'un'), v_preco, v_sub);

    v_total := v_total + v_sub;
  end loop;

  update vendas set total = v_total where id = p_id;
  return p_id;
end $$;

revoke execute on function registrar_venda(uuid, date, text, uuid, text, jsonb) from public, anon;
grant  execute on function registrar_venda(uuid, date, text, uuid, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- SEGURANÇA (RLS)
-- Só usuários logados leem e gravam. NÃO existe permissão de DELETE:
-- nada pode ser apagado de verdade. "Excluir" no sistema apenas
-- preenche o campo excluido_em (vai para a Lixeira).
-- As regras só são criadas se a tabela ainda não tiver nenhuma: depois
-- do 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa.
-- ---------------------------------------------------------------------

alter table clientes    enable row level security;
alter table vendas      enable row level security;
alter table itens_venda enable row level security;
alter table pagamentos  enable row level security;

do $$
declare t text;
begin
  foreach t in array array['clientes', 'vendas', 'itens_venda', 'pagamentos'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy "ler (logados)" on %I for select to authenticated using (true)', t);
      execute format('create policy "inserir (logados)" on %I for insert to authenticated with check (true)', t);
      -- itens de venda nunca mudam depois de gravados
      if t <> 'itens_venda' then
        execute format('create policy "alterar (logados)" on %I for update to authenticated using (true) with check (true)', t);
      end if;
    end if;
  end loop;
end $$;

-- Garantia extra contra DELETE, mesmo por engano
revoke delete on clientes, vendas, itens_venda, pagamentos from anon, authenticated;
