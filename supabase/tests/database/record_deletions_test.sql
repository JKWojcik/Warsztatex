begin;

select plan(15);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'owner-a@example.com', '', now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'owner-b@example.com', '', now());

insert into public.clients (id, user_id, full_name, phone)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Anna Kowalska', '+48 500 100 100'),
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Adam Nowak', '+48 500 100 200'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Beata Wiśniewska', '+48 500 200 100');

insert into public.vehicles (id, user_id, client_id, make, model, registration_number)
values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'Toyota', 'Corolla', 'WX 1234A'),
  ('cccccccc-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000002', 'Ford', 'Focus', 'KR 5678B'),
  ('dddddddd-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'Opel', 'Astra', 'GD 7777C');

insert into public.services (id, user_id, vehicle_id, service_date, description)
values
  ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001', '2026-12-01', 'Wymiana oleju i filtra'),
  ('eeeeeeee-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001', '2026-12-10', 'Przegląd hamulców'),
  ('eeeeeeee-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000002', '2026-11-20', 'Wymiana opon'),
  ('ffffffff-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000001', '2026-12-05', 'Wymiana płynu chłodniczego');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with deleted as (
  delete from public.services
  where id = 'eeeeeeee-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 1, 'A usuwa własną usługę') from deleted;

select is(
  (select count(*)::int from public.services where id = 'eeeeeeee-0000-0000-0000-000000000001'),
  0,
  'Usunięta usługa A nie istnieje'
);

select is(
  (select count(*)::int from public.services where id = 'eeeeeeee-0000-0000-0000-000000000002'),
  1,
  'Druga usługa na tym samym aucie zostaje'
);

with deleted as (
  delete from public.services
  where id = 'ffffffff-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie usuwa usługi B') from deleted;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select count(*)::int from public.services where id = 'ffffffff-0000-0000-0000-000000000001'),
  1,
  'Usługa B pozostaje nietknięta'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with deleted as (
  delete from public.vehicles
  where id = 'cccccccc-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 1, 'A usuwa własne auto') from deleted;

select is(
  (select count(*)::int from public.services where id = 'eeeeeeee-0000-0000-0000-000000000002'),
  0,
  'Usunięcie auta kaskaduje pozostałą usługę A'
);

select is(
  (select count(*)::int from public.vehicles where id = 'cccccccc-0000-0000-0000-000000000002'),
  1,
  'Drugie auto A zostaje'
);

select is(
  (select count(*)::int from public.services where id = 'eeeeeeee-0000-0000-0000-000000000003'),
  1,
  'Usługa drugiego auta A zostaje'
);

with deleted as (
  delete from public.vehicles
  where id = 'dddddddd-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie usuwa auta B') from deleted;

with deleted as (
  delete from public.clients
  where id = 'aaaaaaaa-0000-0000-0000-000000000002'
  returning 1 as touched
)
select is(count(*)::int, 1, 'A usuwa własnego klienta') from deleted;

select is(
  (select count(*)::int from public.vehicles where id = 'cccccccc-0000-0000-0000-000000000002')
    + (select count(*)::int from public.services where id = 'eeeeeeee-0000-0000-0000-000000000003'),
  0,
  'Usunięcie klienta kaskaduje jego auto i usługę'
);

with deleted as (
  delete from public.clients
  where id = 'bbbbbbbb-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie usuwa klienta B') from deleted;

set local role anon;
set local request.jwt.claims = '{}';

with deleted_clients as (
  delete from public.clients returning 1 as touched
), deleted_vehicles as (
  delete from public.vehicles returning 1 as touched
), deleted_services as (
  delete from public.services returning 1 as touched
)
select is(
  (select count(*)::int from deleted_clients)
    + (select count(*)::int from deleted_vehicles)
    + (select count(*)::int from deleted_services),
  0,
  'Anon nie usuwa żadnego wiersza'
);

reset role;

select is(
  (select count(*)::int from public.clients where id = 'bbbbbbbb-0000-0000-0000-000000000001')
    + (select count(*)::int from public.vehicles where id = 'dddddddd-0000-0000-0000-000000000001')
    + (select count(*)::int from public.services where id = 'ffffffff-0000-0000-0000-000000000001'),
  3,
  'Dane konta B nadal istnieją po próbach usuwania'
);

select * from finish();

rollback;
