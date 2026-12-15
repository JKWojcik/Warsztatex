begin;

select plan(11);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-1111-1111-111111111111', 'authenticated', 'authenticated', 'owner-a@example.com', '', now()),
  ('00000000-0000-0000-0000-000000000000', '22222222-2222-2222-2222-222222222222', 'authenticated', 'authenticated', 'owner-b@example.com', '', now());

insert into public.clients (id, user_id, full_name, phone)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Anna Kowalska', '+48 500 100 100'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Beata Wiśniewska', '+48 500 200 100');

insert into public.vehicles (id, user_id, client_id, make, model, registration_number)
values
  ('cccccccc-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'Toyota', 'Corolla', 'WX 1234A'),
  ('cccccccc-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001', 'Ford', 'Focus', 'KR 5678B'),
  ('dddddddd-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000001', 'Opel', 'Astra', 'GD 7777C');

insert into public.services (id, user_id, vehicle_id, service_date, description)
values
  ('eeeeeeee-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001', '2026-12-01', 'Wymiana oleju i filtra'),
  ('eeeeeeee-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000001', '2026-12-10', 'Przegląd hamulców'),
  ('eeeeeeee-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000002', '2026-11-20', 'Wymiana opon'),
  ('ffffffff-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000001', '2026-12-05', 'Wymiana płynu chłodniczego');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select results_eq(
  'select id from public.services order by id',
  array[
    'eeeeeeee-0000-0000-0000-000000000001'::uuid,
    'eeeeeeee-0000-0000-0000-000000000002'::uuid,
    'eeeeeeee-0000-0000-0000-000000000003'::uuid
  ],
  'Konto A widzi wyłącznie swoje usługi'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select results_eq(
  'select id from public.services order by id',
  array['ffffffff-0000-0000-0000-000000000001'::uuid],
  'Konto B widzi wyłącznie swoją usługę'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

select throws_ok(
  $sql$insert into public.services (vehicle_id, service_date, description)
       values ('dddddddd-0000-0000-0000-000000000001', '2026-12-12', 'Wymiana płynu hamulcowego')$sql$,
  '23503'::char(5),
  null,
  'A nie dodaje usługi do auta B'
);

select throws_ok(
  $sql$insert into public.services (user_id, vehicle_id, service_date, description)
       values ('22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000001', '2026-12-12', 'Przegląd zawieszenia')$sql$,
  '42501'::char(5),
  null,
  'A nie wstawia usługi z user_id B'
);

with inserted as (
  insert into public.services (id, vehicle_id, service_date, description)
  values ('eeeeeeee-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002', '2026-12-14', 'Wymiana żarówki')
  returning user_id
)
select is(user_id, '11111111-1111-1111-1111-111111111111'::uuid, 'Insert usługi bez user_id przyjmuje tożsamość A')
from inserted;

select throws_ok(
  $sql$insert into public.services (vehicle_id, service_date, description)
       values ('cccccccc-0000-0000-0000-000000000001', '2026-12-13', '   ')$sql$,
  '23514'::char(5),
  null,
  'Opis złożony z samych spacji jest odrzucany'
);

select throws_ok(
  $sql$insert into public.services (vehicle_id, service_date, description)
       values ('cccccccc-0000-0000-0000-000000000001', '2026-12-13', repeat('a', 2001))$sql$,
  '23514'::char(5),
  null,
  'Opis dłuższy niż 2000 znaków jest odrzucany'
);

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

with inserted as (
  insert into public.services (id, vehicle_id, service_date, description)
  values ('ffffffff-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', '2026-12-10', 'Przegląd hamulców')
  returning 1 as touched
)
select is(count(*)::int, 1, 'Ten sam opis i data u innego konta są dozwolone') from inserted;

reset role;

delete from public.vehicles where id = 'cccccccc-0000-0000-0000-000000000001';

select results_eq(
  'select id from public.services order by id',
  array[
    'eeeeeeee-0000-0000-0000-000000000003'::uuid,
    'eeeeeeee-0000-0000-0000-000000000004'::uuid,
    'ffffffff-0000-0000-0000-000000000001'::uuid,
    'ffffffff-0000-0000-0000-000000000002'::uuid
  ],
  'Usunięcie auta A1 kaskaduje jego usługi, a usługi auta A2 i B zostają'
);

delete from auth.users where id = '22222222-2222-2222-2222-222222222222';

select results_eq(
  'select id from public.services order by id',
  array[
    'eeeeeeee-0000-0000-0000-000000000003'::uuid,
    'eeeeeeee-0000-0000-0000-000000000004'::uuid
  ],
  'Usunięcie użytkownika B kaskaduje jego usługi'
);

set local role anon;
set local request.jwt.claims = '{}';

select is(
  (select count(*)::int from public.services),
  0,
  'Anon nie widzi żadnych usług'
);

reset role;

select * from finish();

rollback;
