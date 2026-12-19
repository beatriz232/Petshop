-- =====================================================================
--  PET SHOP — 09: DESFAZ O ESTORNO DE BANHO E TOSA
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--
--  O estorno antes de cancelar foi retirado do sistema: o atendimento
--  volta a poder ser cancelado direto, como antes.
--  - Se a versão anterior deste arquivo (09_estorno_banho_tosa.sql) foi
--    rodada, isto tira o bloqueio de cancelamento e as colunas de estorno.
--  - Se ela NUNCA foi rodada, isto não muda nada.
--  Por segurança, as colunas só são removidas se nenhum estorno tiver sido
--  feito; senão elas ficam (não atrapalham) e aparece um aviso.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- 1) Tira o bloqueio de cancelar atendimento pago
drop trigger if exists agendamentos_cancelar_pago on agendamentos;
drop function if exists agendamentos_bloquear_cancelar_pago();

-- 2) Tira as colunas de estorno (só se nunca foram usadas)
do $$
declare n integer;
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'agendamentos' and column_name = 'estornado_em') then
    execute 'select count(*) from agendamentos where estornado_em is not null' into n;
    if n = 0 then
      alter table agendamentos drop constraint if exists agendamento_estorno_completo;
      alter table agendamentos drop constraint if exists agendamento_estorno_forma;
      drop index if exists agendamentos_estornados_idx;
      alter table agendamentos drop column if exists estorno_forma;
      alter table agendamentos drop column if exists estorno_data;
      alter table agendamentos drop column if exists estornado_em;
    else
      raise notice 'Existem % atendimento(s) com pagamento estornado: as colunas de estorno foram mantidas para não perder esses dados.', n;
    end if;
  end if;
end $$;
