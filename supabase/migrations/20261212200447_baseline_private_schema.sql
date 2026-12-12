-- Schemat `private` rezerwuje przestrzeń na przyszłe funkcje wewnętrzne,
-- które nie są wystawiane przez PostgREST. Lista schematów API w
-- supabase/config.toml pozostaje bez zmian (tylko public i graphql_public).

create schema if not exists private;

comment on schema private is 'Funkcje i obiekty wewnętrzne niewystawiane przez PostgREST.';
