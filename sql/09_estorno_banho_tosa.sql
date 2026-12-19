-- =====================================================================
--  PET SHOP — 09: ESTORNO DO PAGAMENTO DE BANHO E TOSA
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 08_entrega_cancelada_sem_taxa.sql.
--
--  - Atendimento JÁ PAGO não pode ser cancelado direto: primeiro é preciso
--    estornar o pagamento.
--  - O estorno guarda o pagamento que foi desfeito (forma e data) em
--    estorno_forma / estorno_data / estornado_em: ele aparece na Lixeira
--    (dá para restaurar) e no Histórico.
--  Só ADICIONA colunas (opcionais) e um gatilho. Pode rodar mais de uma vez.
-- =====================================================================

-- Confere se os arquivos anteriores já foram rodados
do $$
begin
  if to_regclass('public.agendamentos') is null then
    raise exception 'FALTA RODAR ANTES: sql/05_banho_tosa.sql';
  end if;
  if to_regprocedure('public.recalcular_total_venda(uuid)') is null then
    raise exception 'FALTA RODAR ANTES: sql/08_entrega_cancelada_sem_taxa.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Pagamento estornado (preenchido só enquanto o estorno está "na Lixeira")
-- ---------------------------------------------------------------------
alter table agendamentos add column if not exists estorno_forma text;
alter table agendamentos add column if not exists estorno_data  date;
alter table agendamentos add column if not exists estornado_em  timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'agendamento_estorno_forma') then
    alter table agendamentos add constraint agendamento_estorno_forma
      check (estorno_forma is null or estorno_forma in ('Dinheiro', 'Pix', 'Cartão', 'A prazo'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'agendamento_estorno_completo') then
    alter table agendamentos add constraint agendamento_estorno_completo
      check ((estorno_forma is null) = (estornado_em is null) and (estorno_data is null) = (estornado_em is null));
  end if;
end $$;

create index if not exists agendamentos_estornados_idx on agendamentos(estornado_em)
  where estornado_em is not null;

-- ---------------------------------------------------------------------
-- Não deixa cancelar atendimento pago (nem registrar pagamento num
-- atendimento cancelado). Linhas antigas que já estão assim continuam
-- como estão: a regra vale para as próximas mudanças.
-- ---------------------------------------------------------------------
create or replace function agendamentos_bloquear_cancelar_pago()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'Cancelado' and new.forma_pagamento is not null
     and (tg_op = 'INSERT' or old.status is distinct from 'Cancelado' or old.forma_pagamento is null) then
    raise exception 'estorne_antes_de_cancelar'
      using hint = 'Estorne o pagamento antes de cancelar o atendimento.';
  end if;
  return new;
end $$;

revoke execute on function agendamentos_bloquear_cancelar_pago() from public, anon, authenticated;

drop trigger if exists agendamentos_cancelar_pago on agendamentos;
create trigger agendamentos_cancelar_pago before insert or update on agendamentos
  for each row execute function agendamentos_bloquear_cancelar_pago();
