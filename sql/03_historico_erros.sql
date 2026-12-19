-- =====================================================================
--  PET SHOP — 03: histórico de alterações + registro de erros
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 02_clientes_animais.sql.
--  Não altera nenhuma coluna das tabelas existentes: só cria duas
--  tabelas novas e "liga" um gatilho (trigger) nas tabelas atuais.
--  Pode rodar mais de uma vez sem problema.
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
end $$;

-- ---------------------------------------------------------------------
-- HISTÓRICO: uma linha por criação / edição / exclusão / restauração
-- Gravado SÓ pelo banco (trigger). Ninguém consegue escrever ou apagar
-- nesta tabela pelo sistema: só ler.
-- ---------------------------------------------------------------------
create table if not exists historico (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),         -- data e hora
  usuario_id     uuid,                                       -- quem fez (null = painel do Supabase)
  usuario_email  text,
  tabela         text not null,                              -- vendas, pagamentos, clientes...
  registro_id    uuid,                                       -- id da linha alterada
  acao           text not null
                 check (acao in ('criação', 'edição', 'exclusão', 'restauração', 'apagado')),
  cliente_id     uuid references clientes(id),               -- para filtrar por cliente
  antes          jsonb,                                      -- linha antes da mudança
  depois         jsonb,                                      -- linha depois da mudança
  transacao      bigint not null default txid_current()      -- uso interno
);

create index if not exists historico_data_idx     on historico(created_at desc);
create index if not exists historico_cliente_idx  on historico(cliente_id, created_at desc);
create index if not exists historico_registro_idx on historico(tabela, registro_id);

-- ---------------------------------------------------------------------
-- Função do gatilho (genérica, serve para qualquer tabela)
-- ---------------------------------------------------------------------
create or replace function registrar_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes    jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_depois   jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_linha    jsonb := coalesce(v_depois, v_antes);
  v_id       uuid  := (v_linha->>'id')::uuid;
  v_cliente  uuid;
  v_acao     text;
begin
  -- cliente ligado ao registro
  if tg_table_name = 'clientes' then
    v_cliente := case when tg_op = 'DELETE' then null else v_id end;
  else
    v_cliente := nullif(v_linha->>'cliente_id', '')::uuid;
  end if;

  if tg_op = 'INSERT' then
    v_acao := 'criação';
  elsif tg_op = 'DELETE' then
    v_acao := 'apagado';
  else
    -- nada mudou de fato? não registra
    if v_antes = v_depois then
      return null;
    end if;

    -- ajuste feito na MESMA operação que criou o registro
    -- (ex.: a venda grava o total depois dos itens): junta na criação
    update historico h
       set depois = case when h.depois ? 'itens'
                         then v_depois || jsonb_build_object('itens', h.depois->'itens')
                         else v_depois end
     where h.tabela = tg_table_name
       and h.registro_id = v_id
       and h.acao = 'criação'
       and h.transacao = txid_current();
    if found then
      return null;
    end if;

    if (v_antes->>'excluido_em') is null and (v_depois->>'excluido_em') is not null then
      v_acao := 'exclusão';
    elsif (v_antes->>'excluido_em') is not null and (v_depois->>'excluido_em') is null then
      v_acao := 'restauração';
    else
      v_acao := 'edição';
    end if;
  end if;

  insert into historico (usuario_id, usuario_email, tabela, registro_id, acao, cliente_id, antes, depois)
  values (auth.uid(), auth.jwt() ->> 'email', tg_table_name, v_id, v_acao, v_cliente, v_antes, v_depois);

  return null;
end $$;

-- Itens da venda: entram junto na linha de "criação" da venda
create or replace function registrar_historico_item()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update historico
     set depois = jsonb_set(
           depois, '{itens}',
           coalesce(depois->'itens', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
             'produto', new.produto, 'quantidade', new.quantidade, 'unidade', new.unidade,
             'preco_unitario', new.preco_unitario, 'subtotal', new.subtotal)))
   where tabela = 'vendas'
     and registro_id = new.venda_id
     and acao = 'criação'
     and transacao = txid_current();
  return null;
end $$;

revoke execute on function registrar_historico()      from public, anon, authenticated;
revoke execute on function registrar_historico_item() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Liga o gatilho nas tabelas. agendamentos e entregas ainda não existem
-- (são criadas no 05_ e no 06_): ficam de fora agora e são ligadas
-- por aqueles arquivos (ou rodando este arquivo de novo).
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clientes', 'vendas', 'pagamentos', 'animais', 'agendamentos', 'entregas'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists historico_%s on %I', t, t);
      execute format('create trigger historico_%s after insert or update or delete on %I
                      for each row execute function registrar_historico()', t, t);
    end if;
  end loop;
end $$;

drop trigger if exists historico_itens_venda on itens_venda;
create trigger historico_itens_venda after insert on itens_venda
  for each row execute function registrar_historico_item();

-- ---------------------------------------------------------------------
-- ERROS: gravados pelo próprio sistema quando algo falha
-- ---------------------------------------------------------------------
create table if not exists erros (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),  -- quando chegou ao banco
  ocorrido_em    timestamptz not null default now(),  -- quando aconteceu (pode ser antes, se estava sem internet)
  usuario_id     uuid default auth.uid(),
  usuario_email  text,
  tela           text,                                -- ex.: Vendas, A receber
  acao           text,                                -- ex.: salvar venda
  mensagem       text,                                -- mensagem técnica
  detalhes       jsonb                                -- código do erro, navegador etc.
);

create index if not exists erros_data_idx on erros(ocorrido_em desc);

-- ---------------------------------------------------------------------
-- SEGURANÇA (RLS)
-- historico: logados só LEEM (quem grava é o gatilho).
-- erros: logados leem e INSEREM (só em nome de si mesmos). Nada se apaga.
-- ---------------------------------------------------------------------
alter table historico enable row level security;
alter table erros     enable row level security;

-- (só cria as regras se a tabela ainda não tiver nenhuma: depois do
-- 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'historico') then
    create policy "ler (logados)" on historico for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'erros') then
    create policy "ler (logados)"     on erros for select to authenticated using (true);
    create policy "inserir (logados)" on erros for insert to authenticated with check (usuario_id = auth.uid());
  end if;
end $$;

revoke insert, update, delete on historico from anon, authenticated;
revoke update, delete         on erros     from anon, authenticated;
