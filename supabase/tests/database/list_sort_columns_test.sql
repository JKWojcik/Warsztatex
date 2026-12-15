begin;

select plan(4);

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at)
values ('00000000-0000-0000-0000-000000000000', '33333333-3333-3333-3333-333333333333', 'authenticated', 'authenticated', 'sort@example.com', '', now());

insert into public.clients (id, user_id, full_name, phone)
values ('eeeeeeee-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'Łukasz Żółć', '+48 500 300 100');

insert into public.vehicles (id, user_id, client_id, make, model, registration_number)
values ('ffffffff-0000-0000-0000-000000000001', '33333333-3333-3333-3333-333333333333', 'eeeeeeee-0000-0000-0000-000000000001', 'Łada', 'Żuk', 'KR 9A');

select is(
  (select full_name_sort from public.clients where id = 'eeeeeeee-0000-0000-0000-000000000001'),
  'lukasz zolc',
  'full_name_sort normalizuje wielkość liter i polskie znaki'
);

select is(
  (select make_sort from public.vehicles where id = 'ffffffff-0000-0000-0000-000000000001'),
  'lada',
  'make_sort normalizuje polskie znaki'
);

select is(
  (select model_sort from public.vehicles where id = 'ffffffff-0000-0000-0000-000000000001'),
  'zuk',
  'model_sort normalizuje polskie znaki'
);

select is(
  (select registration_number_sort from public.vehicles where id = 'ffffffff-0000-0000-0000-000000000001'),
  'kr 9a',
  'registration_number_sort normalizuje wielkość liter'
);

select finish();
rollback;
