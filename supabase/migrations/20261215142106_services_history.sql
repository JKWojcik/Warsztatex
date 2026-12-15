alter table public.vehicles
  add constraint vehicles_id_user_id_key unique (id, user_id);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  vehicle_id uuid not null,
  service_date date not null,
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  created_at timestamptz not null default now()
);

alter table public.services
  add constraint services_vehicle_owner_fkey
  foreign key (vehicle_id, user_id)
  references public.vehicles (id, user_id)
  on delete cascade;

create index services_user_id_idx on public.services (user_id);

create index services_vehicle_id_idx on public.services (vehicle_id);

alter table public.services enable row level security;

create policy "services_select_own" on public.services
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "services_insert_own" on public.services
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "services_update_own" on public.services
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "services_delete_own" on public.services
  for delete to authenticated
  using ((select auth.uid()) = user_id);
