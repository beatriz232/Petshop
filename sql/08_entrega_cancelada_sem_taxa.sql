-- =====================================================================
--  PET SHOP — 08: ENTREGA CANCELADA NÃO COBRA A TAXA
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 07_usuarios_autorizados.sql.
--
--  Regra: quando uma entrega é Cancelada, a taxa de entrega sai do total
--  da venda (e, se a venda for "A prazo", do saldo do cliente). Se a
--  entrega deixar de ser Cancelada, a taxa volta.
--  O total da venda é sempre recalculado do zero (soma dos itens + taxa,
--  se a entrega não estiver cancelada), então rodar de novo não desconta
--  duas vezes. Cada ajuste fica no Histórico como "edição" da venda.
--
--  Também corrige, uma vez, as entregas que JÁ estão canceladas hoje.
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- Confere se os arquivos anteriores já foram rodados
do $$
begin
  if to_regclass('public.entregas') is null then
    raise exception 'FALTA RODAR ANTES: sql/06_entregas.sql';
  end if;
  if to_regprocedure('public.usuario_autorizado()') is null then
    raise exception 'FALTA RODAR ANTES: sql/07_usuarios_autorizados.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Recalcula o total de uma venda: itens + taxa (se a entrega não estiver
-- cancelada). Só grava se o valor mudou.
-- ---------------------------------------------------------------------
create or replace function recalcular_total_venda(p_venda uuid)
returns void
language sql
as $$
  update vendas v
     set total = n.total
    from (
      select coalesce((select sum(i.subtotal) from itens_venda i where i.venda_id = p_venda), 0)
           + coalesce((select e.taxa from entregas e where e.venda_id = p_venda and e.status <> 'Cancelada'), 0)
             as total
    ) n
   where v.id = p_venda
     and v.total is distinct from n.total;
$$;

-- o gatilho roda com o usuário logado, então ele precisa poder executá-la
-- (só recalcula o valor certo; e passa pelas regras de acesso normais)
revoke execute on function recalcular_total_venda(uuid) from public, anon;
grant  execute on function recalcular_total_venda(uuid) to authenticated;

-- Gatilho: mudou o status (ou a taxa) da entrega → recalcula a venda
create or replace function entregas_ajustar_total_venda()
returns trigger
language plpgsql
as $$
begin
  if new.status is distinct from old.status or new.taxa is distinct from old.taxa then
    perform recalcular_total_venda(new.venda_id);
  end if;
  return null;
end $$;

revoke execute on function entregas_ajustar_total_venda() from public, anon, authenticated;

drop trigger if exists entregas_total_venda on entregas;
create trigger entregas_total_venda after update on entregas
  for each row execute function entregas_ajustar_total_venda();

-- ---------------------------------------------------------------------
-- Correção única: vendas cuja entrega já está cancelada
-- (na 2ª vez não encontra nada para mudar)
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select venda_id from entregas where status = 'Cancelada' loop
    perform recalcular_total_venda(r.venda_id);
  end loop;
end $$;
