-- =====================================================================
--  PET SHOP — 06: ENTREGA DE PRODUTOS
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 05_banho_tosa.sql.
--  Cria a tabela "entregas" e uma função NOVA para registrar venda com
--  entrega. Não altera nenhuma tabela existente, e a função atual
--  registrar_venda continua igual. Pode rodar mais de uma vez.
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
  if to_regclass('public.relatorios_baixados') is null then
    raise exception 'FALTA RODAR ANTES: sql/04_tempo_real_lembrete.sql';
  end if;
  if to_regclass('public.agendamentos') is null then
    raise exception 'FALTA RODAR ANTES: sql/05_banho_tosa.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- ENTREGAS (uma por venda). Se a venda for para a Lixeira, a entrega
-- some junto; se a venda for restaurada, a entrega volta.
-- ---------------------------------------------------------------------
create table if not exists entregas (
  id                uuid primary key default gen_random_uuid(),
  venda_id          uuid not null unique references vendas(id),
  cliente_id        uuid not null references clientes(id),
  -- dados usados NESTA entrega (copiados do cadastro, podem ter sido editados)
  telefone          text,
  endereco          text not null check (length(trim(endereco)) > 0),
  bairro            text,
  ponto_referencia  text,
  taxa              numeric(12,2) not null default 0 check (taxa >= 0),  -- já somada no total da venda
  horario_desejado  text,
  observacoes       text,
  troco_para        numeric(12,2) check (troco_para is null or troco_para > 0),
  status            text not null default 'Pendente'
                    check (status in ('Pendente', 'Saiu para entrega', 'Entregue', 'Cancelada')),
  saiu_em           timestamptz,   -- hora de cada mudança de status
  entregue_em       timestamptz,
  cancelada_em      timestamptz,
  created_at        timestamptz not null default now()   -- hora do pedido (Pendente)
);

create index if not exists entregas_cliente_idx on entregas(cliente_id);
create index if not exists entregas_status_idx  on entregas(status);

-- Marca a hora de cada mudança de status (relógio do servidor)
create or replace function entregas_marcar_horario()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'Pendente' then
      new.saiu_em := null; new.entregue_em := null; new.cancelada_em := null;
    elsif new.status = 'Saiu para entrega' then
      new.saiu_em := now(); new.entregue_em := null; new.cancelada_em := null;
    elsif new.status = 'Entregue' then
      new.entregue_em := now(); new.cancelada_em := null;
    elsif new.status = 'Cancelada' then
      new.cancelada_em := now();
    end if;
  end if;
  return new;
end $$;

drop trigger if exists entregas_horario on entregas;
create trigger entregas_horario before update on entregas
  for each row execute function entregas_marcar_horario();

-- ---------------------------------------------------------------------
-- FUNÇÃO: registrar venda COM entrega (tudo ou nada)
-- Usa a registrar_venda que já existe para gravar venda e itens, depois
-- grava a entrega e soma a taxa no total da venda.
-- p_entrega: {"telefone","endereco","bairro","ponto_referencia","taxa",
--             "horario_desejado","observacoes","troco_para","atualizar_cadastro"}
-- ---------------------------------------------------------------------
create or replace function registrar_venda_com_entrega(
  p_id            uuid,
  p_data          date,
  p_forma         text,
  p_cliente_id    uuid,
  p_cliente_nome  text,
  p_itens         jsonb,
  p_entrega       jsonb
) returns uuid
language plpgsql
as $$
declare
  v_cliente  uuid;
  v_taxa     numeric;
  v_troco    numeric;
  v_txt      text;
begin
  -- já gravada antes (ex.: internet caiu na resposta)? não duplica
  if exists (select 1 from vendas where id = p_id) then
    return p_id;
  end if;

  if p_cliente_id is null and length(trim(coalesce(p_cliente_nome, ''))) = 0 then
    raise exception 'Entrega precisa de um cliente';
  end if;
  if length(trim(coalesce(p_entrega->>'endereco', ''))) = 0 then
    raise exception 'Entrega precisa do endereço';
  end if;

  v_taxa := round(coalesce(nullif(p_entrega->>'taxa', '')::numeric, 0), 2);
  if v_taxa < 0 then
    raise exception 'Taxa de entrega inválida';
  end if;
  v_troco := case when p_forma = 'Dinheiro'
                  then round(nullif(p_entrega->>'troco_para', '')::numeric, 2) end;

  perform registrar_venda(p_id, p_data, p_forma, p_cliente_id, p_cliente_nome, p_itens);

  select cliente_id into v_cliente from vendas where id = p_id;

  insert into entregas (venda_id, cliente_id, telefone, endereco, bairro, ponto_referencia,
                        taxa, horario_desejado, observacoes, troco_para)
  values (p_id, v_cliente,
          nullif(trim(p_entrega->>'telefone'), ''),
          trim(p_entrega->>'endereco'),
          nullif(trim(p_entrega->>'bairro'), ''),
          nullif(trim(p_entrega->>'ponto_referencia'), ''),
          v_taxa,
          nullif(trim(p_entrega->>'horario_desejado'), ''),
          nullif(trim(p_entrega->>'observacoes'), ''),
          v_troco);

  if v_taxa > 0 then
    update vendas set total = total + v_taxa where id = p_id;
  end if;

  -- "atualizar no cadastro": grava telefone/endereço no cliente
  if coalesce((p_entrega->>'atualizar_cadastro')::boolean, false) then
    update clientes set
      telefone         = coalesce(nullif(trim(p_entrega->>'telefone'), ''), telefone),
      endereco         = trim(p_entrega->>'endereco'),
      bairro           = coalesce(nullif(trim(p_entrega->>'bairro'), ''), bairro),
      ponto_referencia = coalesce(nullif(trim(p_entrega->>'ponto_referencia'), ''), ponto_referencia)
    where id = v_cliente;
  end if;

  return p_id;
end $$;

revoke execute on function registrar_venda_com_entrega(uuid, date, text, uuid, text, jsonb, jsonb) from public, anon;
grant  execute on function registrar_venda_com_entrega(uuid, date, text, uuid, text, jsonb, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- SEGURANÇA (RLS) — só usuários logados, sem DELETE
-- ---------------------------------------------------------------------
alter table entregas enable row level security;

-- (só cria as regras se a tabela ainda não tiver nenhuma: depois do
-- 07_usuarios_autorizados.sql, rodar este arquivo de novo não as afrouxa)
do $$
declare t text;
begin
  foreach t in array array['entregas'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy "ler (logados)" on %I for select to authenticated using (true)', t);
      execute format('create policy "inserir (logados)" on %I for insert to authenticated with check (true)', t);
      execute format('create policy "alterar (logados)" on %I for update to authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

revoke delete on entregas from anon, authenticated;

-- ---------------------------------------------------------------------
-- HISTÓRICO DE ALTERAÇÕES + ATUALIZAÇÃO AUTOMÁTICA
-- ---------------------------------------------------------------------
drop trigger if exists historico_entregas on entregas;
create trigger historico_entregas after insert or update or delete on entregas
  for each row execute function registrar_historico();

do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'entregas') then
    alter publication supabase_realtime add table public.entregas;
  end if;
end $$;
