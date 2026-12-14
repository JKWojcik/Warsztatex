begin;

select plan(8);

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

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not exists (
        select 1
        from pg_attribute a
        join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = c.oid
          and a.attname = 'user_id'
          and a.attnotnull
          and pg_get_expr(d.adbin, d.adrelid) in ('auth.uid()', '(auth.uid())')
      )
  ),
  0,
  'Każda tabela w public ma user_id not null z default auth.uid()'
);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not exists (
        select 1
        from pg_constraint con
        join pg_class rt on rt.oid = con.confrelid
        join pg_namespace rn on rn.oid = rt.relnamespace
        join pg_attribute a on a.attrelid = c.oid and a.attname = 'user_id'
        where con.contype = 'f'
          and con.conrelid = c.oid
          and con.confdeltype = 'c'
          and array_length(con.conkey, 1) = 1
          and con.conkey[1] = a.attnum
          and rn.nspname = 'auth'
          and rt.relname = 'users'
      )
  ),
  0,
  'Każda tabela w public ma FK user_id do auth.users z on delete cascade'
);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not exists (
        select 1
        from pg_index i
        join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
        where i.indrelid = c.oid
          and i.indisvalid
          and i.indnkeyatts = 1
          and i.indpred is null
          and a.attname = 'user_id'
      )
  ),
  0,
  'Każda tabela w public ma indeks na user_id'
);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and (
        (
          select count(*)
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = c.relname
        ) <> 4
        or (
          select count(distinct p.cmd)
          from pg_policies p
          where p.schemaname = 'public'
            and p.tablename = c.relname
            and p.cmd in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
            and p.roles = array['authenticated']::name[]
            and (
              (p.cmd = 'SELECT' and p.qual is not null)
              or (p.cmd = 'INSERT' and p.with_check is not null)
              or (p.cmd = 'UPDATE' and p.qual is not null and p.with_check is not null)
              or (p.cmd = 'DELETE' and p.qual is not null)
            )
            and position('auth.uid()' in coalesce(p.qual, '') || coalesce(p.with_check, '')) > 0
            and position('user_id' in coalesce(p.qual, '') || coalesce(p.with_check, '')) > 0
        ) < 4
      )
  ),
  0,
  'Każda tabela w public ma cztery polityki to authenticated z using/with check'
);

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('v', 'm')
      and not ('security_invoker=true' = any(coalesce(c.reloptions, '{}'::text[])))
  ),
  0,
  'Każdy widok lub matview w public używa security_invoker'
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

create view public.rls_guard_view as select 1 as id;

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('v', 'm')
      and not ('security_invoker=true' = any(coalesce(c.reloptions, '{}'::text[])))
  ),
  1,
  'Zapytanie guardu wskazuje dokładnie widok rls_guard_view'
);

select * from finish();

rollback;
