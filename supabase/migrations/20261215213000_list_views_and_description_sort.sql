create or replace view public.clients_with_counts
with (security_invoker = true)
as
select
  c.id,
  c.user_id,
  c.full_name,
  c.phone,
  c.created_at,
  c.full_name_sort,
  count(v.id)::int as vehicle_count
from public.clients c
left join public.vehicles v
  on v.client_id = c.id and v.user_id = c.user_id
group by c.id;

create or replace view public.vehicles_with_owners
with (security_invoker = true)
as
select
  v.id,
  v.user_id,
  v.client_id,
  v.make,
  v.model,
  v.registration_number,
  v.created_at,
  v.make_sort,
  v.model_sort,
  v.registration_number_sort,
  c.full_name as client_name,
  c.full_name_sort as client_name_sort
from public.vehicles v
join public.clients c
  on c.id = v.client_id and c.user_id = v.user_id;

alter table public.services
  add column description_sort text generated always as (lower(btrim(private.immutable_unaccent(description)))) stored;

create index services_description_sort_idx on public.services (user_id, description_sort, id);

grant select on public.clients_with_counts to authenticated;
grant select on public.vehicles_with_owners to authenticated;

revoke all on public.clients_with_counts from anon;
revoke all on public.vehicles_with_owners from anon;
