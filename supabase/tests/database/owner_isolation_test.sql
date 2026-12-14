begin;

select plan(11);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'owner-a@example.com', '', now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'owner-b@example.com', '', now());

create table public.owner_isolation_probe (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note text not null,
  created_at timestamptz not null default now()
);

create index owner_isolation_probe_user_id_idx on public.owner_isolation_probe (user_id);

alter table public.owner_isolation_probe enable row level security;

create policy "owner_isolation_probe_select_own" on public.owner_isolation_probe
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "owner_isolation_probe_insert_own" on public.owner_isolation_probe
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "owner_isolation_probe_update_own" on public.owner_isolation_probe
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "owner_isolation_probe_delete_own" on public.owner_isolation_probe
  for delete to authenticated
  using ((select auth.uid()) = user_id);

insert into public.owner_isolation_probe (id, user_id, note)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'wiersz A1'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'wiersz A2'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'wiersz B1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select results_eq(
  'select user_id from public.owner_isolation_probe order by id',
  array['11111111-1111-1111-1111-111111111111'::uuid, '11111111-1111-1111-1111-111111111111'::uuid],
  'Konto A widzi wyłącznie swoje dwa wiersze'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select results_eq(
  'select user_id from public.owner_isolation_probe order by id',
  array['22222222-2222-2222-2222-222222222222'::uuid],
  'Konto B widzi wyłącznie swój wiersz'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with updated as (
  update public.owner_isolation_probe
  set note = 'próba A'
  where id = 'bbbbbbbb-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie aktualizuje wiersza B') from updated;

with deleted as (
  delete from public.owner_isolation_probe
  where id = 'bbbbbbbb-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie usuwa wiersza B') from deleted;

select throws_ok(
  $sql$insert into public.owner_isolation_probe (user_id, note)
       values ('22222222-2222-2222-2222-222222222222', 'wiersz A z cudzym właścicielem')$sql$,
  '42501'::char(5),
  null,
  'A nie wstawia wiersza z user_id B'
);

select throws_ok(
  $sql$update public.owner_isolation_probe
       set user_id = '22222222-2222-2222-2222-222222222222'
       where id = 'aaaaaaaa-0000-0000-0000-000000000001'$sql$,
  '42501'::char(5),
  null,
  'A nie zmienia user_id własnego wiersza na B'
);

with inserted as (
  insert into public.owner_isolation_probe (note)
  values ('wiersz A3 bez user_id')
  returning user_id
)
select is(user_id, '11111111-1111-1111-1111-111111111111'::uuid, 'Insert bez user_id przyjmuje tożsamość A')
from inserted;

with updated_own as (
  update public.owner_isolation_probe
  set note = 'wiersz A1 po aktualizacji'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 1, 'A aktualizuje własny wiersz') from updated_own;

with deleted_own as (
  delete from public.owner_isolation_probe
  where note = 'wiersz A3 bez user_id'
  returning 1 as touched
)
select is(count(*)::int, 1, 'A usuwa własny wiersz') from deleted_own;

set local role anon;
set local request.jwt.claims = '{}';

select is(
  (select count(*)::int from public.owner_isolation_probe),
  0,
  'Anon nie widzi żadnych wierszy'
);

reset role;

delete from auth.users where id = '11111111-1111-1111-1111-111111111111';

select results_eq(
  'select user_id from public.owner_isolation_probe',
  array['22222222-2222-2222-2222-222222222222'::uuid],
  'Usunięcie użytkownika A kaskaduje jego wiersze, a wiersz B zostaje'
);

select * from finish();

rollback;
