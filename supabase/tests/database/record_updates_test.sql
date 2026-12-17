begin;

select plan(22);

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
  ('eeeeeeee-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000002', '2026-11-20', 'Wymiana opon'),
  ('ffffffff-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'dddddddd-0000-0000-0000-000000000001', '2026-12-05', 'Wymiana płynu chłodniczego');

set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with updated as (
  update public.clients
  set full_name = 'Łukasz Żółć', phone = '+48 600 100 100'
  where id = 'aaaaaaaa-0000-0000-0000-000000000001'
  returning full_name
)
select is(
  bool_and(full_name = 'Łukasz Żółć') and count(*) = 1,
  true,
  'A aktualizuje własnego klienta i zapisuje nową nazwę'
)
from updated;

select is(
  (select full_name_sort from public.clients where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'lukasz zolc',
  'full_name_sort jest przeliczany po zmianie nazwy'
);

select is(
  (select phone from public.clients where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '+48 600 100 100',
  'A zapisuje nowy telefon klienta'
);

select is(
  (select user_id from public.clients where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '11111111-1111-1111-1111-111111111111'::uuid,
  'user_id klienta A pozostaje bez zmian po aktualizacji'
);

with updated as (
  update public.clients
  set full_name = 'Przejęte konto'
  where id = 'bbbbbbbb-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie aktualizuje klienta B') from updated;

set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}';

select is(
  (select full_name from public.clients where id = 'bbbbbbbb-0000-0000-0000-000000000001'),
  'Beata Wiśniewska',
  'Nazwa klienta B pozostaje bez zmian'
);

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';

with updated as (
  update public.vehicles
  set make = 'Łada'
  where id = 'cccccccc-0000-0000-0000-000000000001'
  returning make_sort
)
select is(
  bool_and(make_sort = 'lada') and count(*) = 1,
  true,
  'A aktualizuje własne auto, a make_sort jest przeliczony'
)
from updated;

with updated as (
  update public.vehicles
  set model = 'Przejęty'
  where id = 'dddddddd-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie aktualizuje auta B') from updated;

select throws_ok(
  $sql$update public.vehicles
       set client_id = 'bbbbbbbb-0000-0000-0000-000000000001'
       where id = 'cccccccc-0000-0000-0000-000000000001'$sql$,
  '23503'::char(5),
  null,
  'A nie przepisuje własnego auta do klienta B'
);

with updated as (
  update public.vehicles
  set client_id = 'aaaaaaaa-0000-0000-0000-000000000001',
      make = 'Audi',
      model = 'A4',
      registration_number = 'PO 9999Z'
  where id = 'cccccccc-0000-0000-0000-000000000002'
  returning client_id, make, model, registration_number, user_id
)
select is(
  bool_and(
    client_id = 'aaaaaaaa-0000-0000-0000-000000000001'
    and make = 'Audi'
    and model = 'A4'
    and registration_number = 'PO 9999Z'
    and user_id = '11111111-1111-1111-1111-111111111111'
  ) and count(*) = 1,
  true,
  'A przenosi własne auto do innego klienta i zapisuje wszystkie pola'
)
from updated;

select is(
  (select vehicle_id = 'cccccccc-0000-0000-0000-000000000002'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and service_date = date '2026-11-20'
          and description = 'Wymiana opon'
   from public.services
   where id = 'eeeeeeee-0000-0000-0000-000000000002'),
  true,
  'Zmiana właściciela auta zachowuje usługę przy aucie'
);

select is(
  (select client_id = 'aaaaaaaa-0000-0000-0000-000000000001' and client_name = 'Łukasz Żółć'
   from public.vehicles_with_owners
   where id = 'cccccccc-0000-0000-0000-000000000002'),
  true,
  'Widok aut pokazuje nowego właściciela po zmianie client_id'
);

select results_eq(
  'select full_name || '':'' || vehicle_count from public.clients_with_counts order by full_name_sort',
  array['Adam Nowak:0', 'Łukasz Żółć:2'],
  'Widok klientów przelicza liczniki po zmianie właściciela auta'
);

with updated as (
  update public.services
  set service_date = '2026-12-12', description = 'Wymiana klocków hamulcowych'
  where id = 'eeeeeeee-0000-0000-0000-000000000001'
  returning service_date, description
)
select is(
  bool_and(service_date = date '2026-12-12' and description = 'Wymiana klocków hamulcowych') and count(*) = 1,
  true,
  'A aktualizuje własną usługę i zapisuje nowy opis'
)
from updated;

select is(
  (select vehicle_id = 'cccccccc-0000-0000-0000-000000000001'
          and user_id = '11111111-1111-1111-1111-111111111111'
   from public.services
   where id = 'eeeeeeee-0000-0000-0000-000000000001'),
  true,
  'Edycja usługi A nie zmienia vehicle_id ani user_id'
);

select is(
  (select vehicle_id = 'cccccccc-0000-0000-0000-000000000002'
          and user_id = '11111111-1111-1111-1111-111111111111'
          and service_date = date '2026-11-20'
          and description = 'Wymiana opon'
   from public.services
   where id = 'eeeeeeee-0000-0000-0000-000000000002'),
  true,
  'Druga usługa A pozostaje bez zmian po edycji pierwszej'
);

select throws_ok(
  $sql$update public.services
       set description = ''
       where id = 'eeeeeeee-0000-0000-0000-000000000001'$sql$,
  '23514'::char(5),
  null,
  'A nie zapisuje usługi z pustym opisem'
);

select is(
  (select description = 'Wymiana klocków hamulcowych'
          and service_date = date '2026-12-12'
   from public.services
   where id = 'eeeeeeee-0000-0000-0000-000000000001'),
  true,
  'Odrzucony UPDATE usługi nie zmienia opisu ani daty'
);

with updated as (
  update public.services
  set description = 'Przejęta usługa'
  where id = 'ffffffff-0000-0000-0000-000000000001'
  returning 1 as touched
)
select is(count(*)::int, 0, 'A nie aktualizuje usługi B') from updated;

select throws_ok(
  $sql$update public.clients
       set user_id = '22222222-2222-2222-2222-222222222222'
       where id = 'aaaaaaaa-0000-0000-0000-000000000001'$sql$,
  '42501'::char(5),
  null,
  'A nie zmienia user_id własnego klienta na B'
);

set local role anon;
set local request.jwt.claims = '{}';

with updated as (
  update public.clients
  set full_name = 'Anonim'
  returning 1 as touched
)
select is(count(*)::int, 0, 'Anon nie aktualizuje żadnego wiersza') from updated;

reset role;

delete from auth.users where id = '22222222-2222-2222-2222-222222222222';

select results_eq(
  'select id from public.clients union all select id from public.vehicles union all select id from public.services order by 1',
  array[
    'aaaaaaaa-0000-0000-0000-000000000001'::uuid,
    'aaaaaaaa-0000-0000-0000-000000000002'::uuid,
    'cccccccc-0000-0000-0000-000000000001'::uuid,
    'cccccccc-0000-0000-0000-000000000002'::uuid,
    'eeeeeeee-0000-0000-0000-000000000001'::uuid,
    'eeeeeeee-0000-0000-0000-000000000002'::uuid
  ],
  'Usunięcie użytkownika B kaskaduje jego dane, a dane A zostają'
);

select * from finish();

rollback;
