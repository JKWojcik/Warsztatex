begin;

select plan(2);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and (
        not c.relrowsecurity
        or not exists (
          select 1
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = c.relname
        )
      )
  ),
  0,
  'Każda tabela w schemacie public ma włączony RLS i co najmniej jedną politykę'
);

create table public.rls_guard_probe (id int);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and (
        not c.relrowsecurity
        or not exists (
          select 1
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = c.relname
        )
      )
  ),
  1,
  'Zapytanie guardu wskazuje dokładnie tabelę rls_guard_probe'
);

select * from finish();

rollback;
