create schema if not exists extensions;
create extension if not exists unaccent with schema extensions;

do $$
begin
  if exists (
    select 1
    from pg_extension
    where extname = 'unaccent'
      and extnamespace <> 'extensions'::regnamespace
      and extrelocatable
  ) then
    execute 'alter extension unaccent set schema extensions';
  end if;
end
$$;

create or replace function private.immutable_unaccent(value text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, value);
$$;

grant execute on function private.immutable_unaccent(text) to authenticated;

alter table public.clients
  add column full_name_sort text generated always as (lower(btrim(private.immutable_unaccent(full_name)))) stored;

alter table public.vehicles
  add column make_sort text generated always as (lower(btrim(private.immutable_unaccent(make)))) stored,
  add column model_sort text generated always as (lower(btrim(private.immutable_unaccent(model)))) stored,
  add column registration_number_sort text generated always as (lower(btrim(private.immutable_unaccent(registration_number)))) stored;

create index clients_full_name_sort_idx on public.clients (user_id, full_name_sort, id);
create index vehicles_make_sort_idx on public.vehicles (user_id, make_sort, model_sort, registration_number_sort, id);
create index vehicles_registration_sort_idx on public.vehicles (user_id, registration_number_sort, id);
