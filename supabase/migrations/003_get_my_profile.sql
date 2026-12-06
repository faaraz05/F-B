-- Returns the authenticated caller's own profile and employee name.
-- Keeps direct SELECT on public.profiles and public.employees owner-only.

create or replace function public.get_my_profile()
returns table (
  user_id uuid,
  employee_id bigint,
  employee_name text,
  role text,
  active boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.user_id,
    p.employee_id,
    e.name as employee_name,
    p.role,
    p.active
  from public.profiles p
  left join public.employees e on e.id = p.employee_id
  where p.user_id = auth.uid()
  limit 1;
$$;

revoke all on function public.get_my_profile() from public, anon;
grant execute on function public.get_my_profile() to authenticated;
