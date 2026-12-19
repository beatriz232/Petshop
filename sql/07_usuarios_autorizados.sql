-- =====================================================================
--  PET SHOP — 07: SÓ USUÁRIOS AUTORIZADOS
--  Como usar: Supabase > SQL Editor > New query > cole TUDO > Run.
--  Rode DEPOIS do 06_entregas.sql.
--
--  Cria a lista usuarios_autorizados e troca as regras de acesso de TODAS
--  as tabelas: antes bastava estar logado; agora o e-mail da pessoa logada
--  também precisa estar na lista. Quem não estiver na lista entra no login,
--  mas não vê nem grava nada.
--
--  Na PRIMEIRA vez que este arquivo roda, a lista é preenchida com todos os
--  usuários que existem hoje em Authentication > Users. Rodar de novo não
--  mexe na lista (não devolve quem você tirou).
--
--  Para LIBERAR um usuário novo (depois de criá-lo em Authentication > Users):
--    insert into usuarios_autorizados (email) values ('pessoa@exemplo.com');
--  Para TIRAR o acesso:
--    delete from usuarios_autorizados where email = 'pessoa@exemplo.com';
--  Para VER a lista:
--    select * from usuarios_autorizados order by email;
--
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
  if to_regprocedure('public.registrar_historico()') is null then
    raise exception 'FALTA RODAR ANTES: sql/03_historico_erros.sql';
  end if;
  if to_regclass('public.relatorios_baixados') is null then
    raise exception 'FALTA RODAR ANTES: sql/04_tempo_real_lembrete.sql';
  end if;
  if to_regclass('public.agendamentos') is null then
    raise exception 'FALTA RODAR ANTES: sql/05_banho_tosa.sql';
  end if;
  if to_regclass('public.entregas') is null then
    raise exception 'FALTA RODAR ANTES: sql/06_entregas.sql';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- LISTA DE E-MAILS AUTORIZADOS
-- Criada e preenchida só na primeira vez (com os usuários de hoje).
-- ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.usuarios_autorizados') is null then
    create table usuarios_autorizados (
      email       text primary key check (email = lower(trim(email)) and email <> ''),
      created_at  timestamptz not null default now()
    );

    insert into usuarios_autorizados (email)
    select distinct lower(trim(email))
      from auth.users
     where email is not null and trim(email) <> ''
    on conflict do nothing;
  end if;
end $$;

-- Ninguém lê nem altera a lista pelo site: só pelo SQL Editor.
alter table usuarios_autorizados enable row level security;
revoke all on usuarios_autorizados from anon, authenticated;

-- ---------------------------------------------------------------------
-- O usuário logado está na lista?
-- (security definer: consulta a lista mesmo sem acesso direto a ela)
-- ---------------------------------------------------------------------
create or replace function usuario_autorizado()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from usuarios_autorizados
     where email = lower(trim(coalesce(auth.jwt() ->> 'email', '')))
  );
$$;

revoke execute on function usuario_autorizado() from public, anon;
grant  execute on function usuario_autorizado() to authenticated;

-- ---------------------------------------------------------------------
-- NOVAS REGRAS DE ACESSO
-- Apaga as regras antigas ("using (true)") e cria as novas.
-- Continua NÃO existindo permissão de DELETE.
-- ---------------------------------------------------------------------
do $$
declare
  t   text;
  pol record;
  ok  constant text := '(select public.usuario_autorizado())';
begin
  foreach t in array array[
    'clientes', 'vendas', 'itens_venda', 'pagamentos', 'animais',
    'precos_banho_tosa', 'agendamentos', 'entregas',
    'historico', 'erros', 'relatorios_baixados'
  ] loop
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on %I', pol.policyname, t);
    end loop;
  end loop;

  -- Tabelas do dia a dia: ler, criar e alterar
  foreach t in array array[
    'clientes', 'vendas', 'pagamentos', 'animais',
    'precos_banho_tosa', 'agendamentos', 'entregas'
  ] loop
    execute format('create policy "ler (autorizados)" on %I for select to authenticated using (%s)', t, ok);
    execute format('create policy "inserir (autorizados)" on %I for insert to authenticated with check (%s)', t, ok);
    execute format('create policy "alterar (autorizados)" on %I for update to authenticated using (%s) with check (%s)', t, ok, ok);
  end loop;

  -- Itens de venda: ler e criar (nunca mudam depois de gravados)
  execute format('create policy "ler (autorizados)" on itens_venda for select to authenticated using (%s)', ok);
  execute format('create policy "inserir (autorizados)" on itens_venda for insert to authenticated with check (%s)', ok);

  -- Histórico: só ler (quem grava é o gatilho do banco)
  execute format('create policy "ler (autorizados)" on historico for select to authenticated using (%s)', ok);

  -- Erros: ler; gravar só em nome de si mesmo
  execute format('create policy "ler (autorizados)" on erros for select to authenticated using (%s)', ok);
  execute format('create policy "inserir (autorizados)" on erros for insert to authenticated with check (usuario_id = auth.uid() and %s)', ok);

  -- Lembrete do relatório: cada um só vê e grava os próprios
  execute format('create policy "ler (próprio usuário autorizado)" on relatorios_baixados for select to authenticated using (usuario_id = auth.uid() and %s)', ok);
  execute format('create policy "inserir (próprio usuário autorizado)" on relatorios_baixados for insert to authenticated with check (usuario_id = auth.uid() and %s)', ok);
end $$;

-- Garantia extra contra DELETE (igual aos arquivos anteriores)
revoke delete on clientes, vendas, itens_venda, pagamentos, animais,
                 precos_banho_tosa, agendamentos, entregas from anon, authenticated;
revoke insert, update, delete on historico from anon, authenticated;
revoke update, delete on erros, relatorios_baixados from anon, authenticated;

-- Confira: deve listar os e-mails que têm acesso
select email as "e-mails autorizados" from usuarios_autorizados order by email;
