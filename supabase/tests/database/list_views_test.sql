begin;

select plan(5);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at)
values
  ('00000000-0000-0000-0000-000000000000', '44444444-4444-4444-4444-444444444444', 'authenticated', 'authenticated', 'views-a@example.com', '', now()),
  ('00000000-0000-0000-0000-000000000000', '55555555-5555-5555-5555-555555555555', 'authenticated', 'authenticated', 'views-b@example.com', '', now());

insert into public.clients (id, user_id, full_name, phone)
values
  ('aaaaaaaa-0000-0000-0000-000000000011', '44444444-4444-4444-4444-444444444444', 'Adam Widok', '+48 500 400 100'),
  ('aaaaaaaa-0000-0000-0000-000000000013', '44444444-4444-4444-4444-444444444444', 'Bez Auta', '+48 500 400 101'),
  ('bbbbbbbb-0000-0000-0000-000000000011', '55555555-5555-5555-5555-555555555555', 'Beata Widok', '+48 500 400 200');

insert into public.vehicles (id, user_id, client_id, make, model, registration_number)
values
  ('cccccccc-0000-0000-0000-000000000011', '44444444-4444-4444-4444-444444444444', 'aaaaaaaa-0000-0000-0000-000000000011', 'Toyota', 'Corolla', 'VW 1001'),
  ('cccccccc-0000-0000-0000-000000000012', '44444444-4444-4444-4444-444444444444', 'aaaaaaaa-0000-0000-0000-000000000011', 'Ford', 'Focus', 'VW 1002'),
  ('dddddddd-0000-0000-0000-000000000011', '55555555-5555-5555-5555-555555555555', 'bbbbbbbb-0000-0000-0000-000000000011', 'Opel', 'Astra', 'VW 1003');

insert into public.services (id, user_id, vehicle_id, service_date, description)
values ('eeeeeeee-0000-0000-0000-000000000011', '44444444-4444-4444-4444-444444444444', 'cccccccc-0000-0000-0000-000000000011', '2026-12-15', 'Łukasz wymiana Żółć');

set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}';

select results_eq(
  'select full_name || '':'' || vehicle_count from public.clients_with_counts order by full_name_sort',
  array['Adam Widok:2', 'Bez Auta:0'],
  'Widok liczy auta (także zero) i pokazuje wyłącznie klientów konta'
);

select results_eq(
  'select registration_number || '':'' || client_name from public.vehicles_with_owners order by registration_number_sort',
  array['VW 1001:Adam Widok', 'VW 1002:Adam Widok'],
  'Widok aut pokazuje wyłącznie auta konta z właścicielem'
);

select is(
  (select description_sort from public.services where id = 'eeeeeeee-0000-0000-0000-000000000011'),
  'lukasz wymiana zolc',
  'description_sort normalizuje polskie znaki'
);

select is(
  (select count(*)::int from public.vehicles_with_owners where client_name = 'Beata Widok'),
  0,
  'Widok aut nie ujawnia aut innego konta'
);

reset role;
set local role anon;

select throws_ok(
  'select count(*) from public.clients_with_counts',
  '42501',
  null,
  'Anon nie ma dostępu do widoku klientów'
);

reset role;

select finish();
rollback;
