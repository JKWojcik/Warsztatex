create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  phone text not null check (char_length(btrim(phone)) between 1 and 40),
  created_at timestamptz not null default now()
);

alter table public.clients
  add constraint clients_id_user_id_key unique (id, user_id);

create index clients_user_id_idx on public.clients (user_id);

alter table public.clients enable row level security;

create policy "clients_select_own" on public.clients
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "clients_insert_own" on public.clients
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "clients_update_own" on public.clients
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "clients_delete_own" on public.clients
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id uuid not null,
  make text not null check (char_length(btrim(make)) between 1 and 80),
  model text not null check (char_length(btrim(model)) between 1 and 80),
  registration_number text not null check (char_length(btrim(registration_number)) between 1 and 16),
  created_at timestamptz not null default now()
);

alter table public.vehicles
  add constraint vehicles_client_owner_fkey
  foreign key (client_id, user_id)
  references public.clients (id, user_id)
  on delete cascade;

create index vehicles_user_id_idx on public.vehicles (user_id);

create index vehicles_client_id_idx on public.vehicles (client_id);

create unique index vehicles_user_registration_key
  on public.vehicles (
    user_id,
    upper(regexp_replace(registration_number, '[[:space:]-]', '', 'g'))
  );

alter table public.vehicles enable row level security;

create policy "vehicles_select_own" on public.vehicles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "vehicles_insert_own" on public.vehicles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "vehicles_update_own" on public.vehicles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "vehicles_delete_own" on public.vehicles
  for delete to authenticated
  using ((select auth.uid()) = user_id);
