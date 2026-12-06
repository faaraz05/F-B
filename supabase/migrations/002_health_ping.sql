-- Week 1 / Health check RPC
-- Security definer ping function returning current database timestamp with no table access.

create or replace function public.health_ping()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select now();
$$;

revoke all on function public.health_ping() from public;
grant execute on function public.health_ping() to anon, authenticated;
