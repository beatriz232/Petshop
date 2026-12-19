-- =====================================================================
--  PET SHOP — 10: ÍNDICE DA DATA DE PAGAMENTO
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 09_desfazer_estorno_banho_tosa.sql.
--
--  Cria um índice em agendamentos(data_pagamento), usado pelos
--  Relatórios e pela aba Mês para achar os banhos e tosas pagos no
--  período. Só deixa a busca mais rápida; não muda nenhum dado.
--
--  Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- Confere se os arquivos anteriores já foram rodados
do $$
begin
  if to_regclass('public.agendamentos') is null then
    raise exception 'FALTA RODAR ANTES: sql/05_banho_tosa.sql';
  end if;
end $$;

create index if not exists agendamentos_data_pagamento_idx
  on agendamentos(data_pagamento)
  where data_pagamento is not null;
