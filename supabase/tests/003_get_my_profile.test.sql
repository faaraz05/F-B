begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(7);

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rpc.sales@kairali.test', 'x', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rpc.inactive@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('RPC Sales User', 'Sales'),
  ('RPC Inactive User', 'Accountant');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', (select id from public.employees where name = 'RPC Sales User'), 'sales', true),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', (select id from public.employees where name = 'RPC Inactive User'), 'accountant', false);

-- 1. anon cannot execute get_my_profile()
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$select * from public.get_my_profile()$$,
  '42501',
  null,
  'anon cannot call get_my_profile()'
);

reset role;

-- 2. sales receives only their own profile & employee_name, while direct SELECT remains blocked
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true);

select is((select count(*) from public.get_my_profile()), 1::bigint, 'sales gets 1 row from get_my_profile()');
select is((select role from public.get_my_profile()), 'sales', 'get_my_profile() returns sales role');
select is((select employee_name from public.get_my_profile()), 'RPC Sales User', 'get_my_profile() returns linked employee_name');
select is((select count(*) from public.profiles), 0::bigint, 'sales still cannot read public.profiles directly');
select is((select count(*) from public.employees), 0::bigint, 'sales still cannot read public.employees directly');

reset role;

-- 3. inactive user receives active = false so frontend can block them
set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', true);
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2","role":"authenticated"}', true);

select is((select active from public.get_my_profile()), false, 'inactive profile returns active = false');

reset role;

select * from finish();
rollback;
