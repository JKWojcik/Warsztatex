begin;

select plan(12);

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

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select results_eq(
  'select id from public.clients order by id',
  array['aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'aaaaaaaa-0000-0000-0000-000000000002'::uuid],
  'Konto A widzi wyłącznie swoich klientów'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select results_eq(
  'select id from public.clients order by id',
  array['bbbbbbbb-0000-0000-0000-000000000001'::uuid],
  'Konto B widzi wyłącznie swojego klienta'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select results_eq(
  'select id from public.vehicles order by id',
  array['cccccccc-0000-0000-0000-000000000001'::uuid, 'cccccccc-0000-0000-0000-000000000002'::uuid],
  'Konto A widzi wyłącznie swoje auta'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select results_eq(
  'select id from public.vehicles order by id',
  array['dddddddd-0000-0000-0000-000000000001'::uuid],
  'Konto B widzi wyłącznie swoje auto'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  $sql$insert into public.vehicles (client_id, make, model, registration_number)
       values ('bbbbbbbb-0000-0000-0000-000000000001', 'Skoda', 'Fabia', 'PO 1111A')$sql$,
  '23503'::char(5),
  null,
  'A nie przypisuje auta do klienta B'
);

select throws_ok(
  $sql$insert into public.vehicles (user_id, client_id, make, model, registration_number)
       values ('22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'Skoda', 'Fabia', 'PO 2222B')$sql$,
  '42501'::char(5),
  null,
  'A nie wstawia auta z user_id B'
);

select throws_ok(
  $sql$insert into public.vehicles (client_id, make, model, registration_number)
       values ('aaaaaaaa-0000-0000-0000-000000000002', 'Toyota', 'Yaris', 'wx-1234a')$sql$,
  '23505'::char(5),
  null,
  'Duplikat numeru rejestracyjnego w innym formacie jest odrzucany'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

with inserted as (
  insert into public.vehicles (id, client_id, make, model, registration_number)
  values ('dddddddd-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000001', 'Renault', 'Clio', 'WX 1234A')
  returning 1 as touched
)
select is(count(*)::int, 1, 'Ten sam numer rejestracyjny u innego konta jest dozwolony') from inserted;

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with inserted as (
  insert into public.vehicles (id, client_id, make, model, registration_number)
  values ('cccccccc-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000002', 'Fiat', 'Panda', 'PO 9999X')
  returning user_id
)
select is(user_id, '11111111-1111-1111-1111-111111111111'::uuid, 'Insert auta bez user_id przyjmuje tożsamość A')
from inserted;

delete from public.clients where id = 'aaaaaaaa-0000-0000-0000-000000000001';

reset role;

select results_eq(
  'select id from public.vehicles order by id',
  array[
    'cccccccc-0000-0000-0000-000000000002'::uuid,
    'cccccccc-0000-0000-0000-000000000003'::uuid,
    'dddddddd-0000-0000-0000-000000000001'::uuid,
    'dddddddd-0000-0000-0000-000000000002'::uuid
  ],
  'Usunięcie klienta A1 kaskaduje jego auta, a auto A2 i B zostaje'
);

delete from auth.users where id = '22222222-2222-2222-2222-222222222222';

select results_eq(
  'select id from public.clients union all select id from public.vehicles order by 1',
  array[
    'aaaaaaaa-0000-0000-0000-000000000002'::uuid,
    'cccccccc-0000-0000-0000-000000000002'::uuid,
    'cccccccc-0000-0000-0000-000000000003'::uuid
  ],
  'Usunięcie użytkownika B kaskaduje jego klienta i auto'
);

set local role anon;
set local request.jwt.claims = '{}';

select is(
  (select count(*)::int from public.clients) + (select count(*)::int from public.vehicles),
  0,
  'Anon nie widzi żadnych klientów ani aut'
);

reset role;

select * from finish();

rollback;
