begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(55);

-- ---------------------------------------------------------------------------
-- 1. Verify RLS is enabled on all 8 Week 1 tables
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.employees'::regclass), 'RLS enabled on employees');
select ok((select relrowsecurity from pg_class where oid = 'public.profiles'::regclass), 'RLS enabled on profiles');
select ok((select relrowsecurity from pg_class where oid = 'public.routes'::regclass), 'RLS enabled on routes');
select ok((select relrowsecurity from pg_class where oid = 'public.customers'::regclass), 'RLS enabled on customers');
select ok((select relrowsecurity from pg_class where oid = 'public.customer_prices'::regclass), 'RLS enabled on customer_prices');
select ok((select relrowsecurity from pg_class where oid = 'public.products'::regclass), 'RLS enabled on products');
select ok((select relrowsecurity from pg_class where oid = 'public.product_prices'::regclass), 'RLS enabled on product_prices');
select ok((select relrowsecurity from pg_class where oid = 'public.activity_log'::regclass), 'RLS enabled on activity_log');

-- ---------------------------------------------------------------------------
-- 2. Seed test fixtures as superuser/postgres inside transaction
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@kairali.test', 'x', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@kairali.test', 'x', now(), now(), now()),
  ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sales@kairali.test', 'x', now(), now(), now()),
  ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'inactive@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title, phone)
values
  ('Test Owner', 'Owner', '9000000001'),
  ('Test Accountant', 'Accountant', '9000000002'),
  ('Test Sales', 'Sales', '9000000003'),
  ('Inactive Staff', 'Sales', '9000000004');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('11111111-1111-1111-1111-111111111111', (select id from public.employees where name = 'Test Owner'), 'owner', true),
  ('22222222-2222-2222-2222-222222222222', (select id from public.employees where name = 'Test Accountant'), 'accountant', true),
  ('33333333-3333-3333-3333-333333333333', (select id from public.employees where name = 'Test Sales'), 'sales', true),
  ('44444444-4444-4444-4444-444444444444', (select id from public.employees where name = 'Inactive Staff'), 'owner', false);

insert into public.routes (name) values ('North Route');

insert into public.customers (name, type, route_id)
values ('Kairali Mart', 'retailer', (select id from public.routes where name = 'North Route'));

insert into public.products (name, price, recyclable, shelf_life_days)
values ('Test Chapathi', 5.00, true, 2);

insert into public.product_prices (product_id, price)
values ((select id from public.products where name = 'Test Chapathi'), 5.00);

insert into public.customer_prices (customer_id, product_id, price)
values (
  (select id from public.customers where name = 'Kairali Mart'),
  (select id from public.products where name = 'Test Chapathi'),
  4.50
);

insert into public.activity_log (user_id, action, entity, entity_id)
values ('11111111-1111-1111-1111-111111111111', 'seed', 'products', '1');

-- Verify updated_at trigger advances updated_at
update public.routes
set updated_at = created_at - interval '1 minute'
where name = 'North Route';

update public.routes
set name = 'North Route Updated'
where name = 'North Route';

select ok(
  (select updated_at > created_at - interval '1 second' from public.routes where name = 'North Route Updated'),
  'updated_at trigger keeps updated_at current'
);

-- ---------------------------------------------------------------------------
-- 3. Unauthenticated (anon) user can read nothing & write nothing
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select is(app.current_role(), null, 'anon has null current_role()');
select is((select count(*) from public.employees), 0::bigint, 'anon cannot read employees');
select is((select count(*) from public.profiles), 0::bigint, 'anon cannot read profiles');
select is((select count(*) from public.routes), 0::bigint, 'anon cannot read routes');
select is((select count(*) from public.customers), 0::bigint, 'anon cannot read customers');
select is((select count(*) from public.customer_prices), 0::bigint, 'anon cannot read customer_prices');
select is((select count(*) from public.products), 0::bigint, 'anon cannot read products');
select is((select count(*) from public.product_prices), 0::bigint, 'anon cannot read product_prices');
select is((select count(*) from public.activity_log), 0::bigint, 'anon cannot read activity_log');

select throws_ok(
  $$insert into public.routes (name) values ('Anon Route')$$,
  '42501',
  null,
  'anon cannot insert routes'
);

select throws_ok(
  $$insert into public.activity_log (action, entity, entity_id) values ('test', 'routes', '1')$$,
  '42501',
  null,
  'anon cannot insert activity_log'
);

reset role;

-- ---------------------------------------------------------------------------
-- 4. Inactive profile gets NULL role and cannot read anything
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '44444444-4444-4444-4444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

select is(app.current_role(), null, 'inactive profile returns null current_role()');

reset role;

-- ---------------------------------------------------------------------------
-- 5. Sales role tests
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '33333333-3333-3333-3333-333333333333', true);
-- Include spoofed JWT role claim to prove app.current_role() reads profiles, not JWT
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","user_role":"owner","app_role":"owner"}', true);

select is(app.current_role(), 'sales', 'app.current_role() reads sales from profiles, ignoring JWT claims');

-- Sales cannot read employees, profiles, or activity_log
select is((select count(*) from public.employees), 0::bigint, 'sales cannot read employees');
select is((select count(*) from public.profiles), 0::bigint, 'sales cannot read profiles');
select is((select count(*) from public.activity_log), 0::bigint, 'sales cannot read activity_log');

-- Sales can read routes, customers, products, product_prices, customer_prices
select is((select count(*) from public.routes), 1::bigint, 'sales can read routes');
select is((select count(*) from public.customers), 1::bigint, 'sales can read customers');
select is((select count(*) from public.products where name = 'Test Chapathi'), 1::bigint, 'sales can read products');
select is((select count(*) from public.product_prices), 1::bigint, 'sales can read product_prices');
select is((select count(*) from public.customer_prices), 1::bigint, 'sales can read customer_prices');

-- Sales can write routes, customers, and insert activity_log
select lives_ok(
  $$insert into public.routes (name) values ('South Route')$$,
  'sales can insert routes'
);
select lives_ok(
  $$insert into public.customers (name, type) values ('Hotel Malabar', 'hotel')$$,
  'sales can insert customers'
);
select lives_ok(
  $$insert into public.activity_log (action, entity, entity_id) values ('create', 'customers', '2')$$,
  'sales can insert activity_log'
);

-- Sales cannot write products, product_prices, customer_prices, employees, profiles
select throws_ok(
  $$insert into public.product_prices (product_id, price) values ((select id from public.products limit 1), 6.00)$$,
  '42501',
  null,
  'sales cannot write product_prices'
);
select throws_ok(
  $$insert into public.products (name, price, shelf_life_days) values ('Appam', 6.00, 1)$$,
  '42501',
  null,
  'sales cannot write products'
);
select throws_ok(
  $$insert into public.employees (name) values ('Unauthorized Emp')$$,
  '42501',
  null,
  'sales cannot write employees'
);

reset role;

-- ---------------------------------------------------------------------------
-- 6. Accountant role tests
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select is(app.current_role(), 'accountant', 'app.current_role() returns accountant');

-- Accountant cannot read employees, profiles, activity_log
select is((select count(*) from public.employees), 0::bigint, 'accountant cannot read employees');
select is((select count(*) from public.profiles), 0::bigint, 'accountant cannot read profiles');
select is((select count(*) from public.activity_log), 0::bigint, 'accountant cannot read activity_log');

-- Accountant can read routes, customers, products, product_prices, customer_prices
select is((select count(*) from public.product_prices), 1::bigint, 'accountant can read product_prices');

-- Accountant cannot write product_prices (INSERT fails, UPDATE affects 0 rows)
select throws_ok(
  $$insert into public.product_prices (product_id, price) values ((select id from public.products limit 1), 7.50)$$,
  '42501',
  null,
  'accountant cannot insert product_prices'
);

update public.product_prices set price = 99.00;
reset role;
select is(
  (select count(*) from public.product_prices where price = 99.00),
  0::bigint,
  'accountant cannot update product_prices'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$insert into public.customer_prices (customer_id, product_id, price) values ((select id from public.customers limit 1), (select id from public.products limit 1), 4.00)$$,
  '42501',
  null,
  'accountant cannot write customer_prices'
);
select throws_ok(
  $$insert into public.routes (name) values ('Blocked Route')$$,
  '42501',
  null,
  'accountant cannot write routes'
);

reset role;

-- ---------------------------------------------------------------------------
-- 7. Owner role tests
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select is(app.current_role(), 'owner', 'app.current_role() returns owner');

-- Owner can read employees, profiles, activity_log
select is((select count(*) from public.employees where name in ('Test Owner', 'Test Accountant', 'Test Sales', 'Inactive Staff')), 4::bigint, 'owner can read employees');
select is((select count(*) from public.profiles where user_id in ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333','44444444-4444-4444-4444-444444444444')), 4::bigint, 'owner can read profiles');
select is((select count(*) from public.activity_log where action in ('seed', 'create') and entity_id in ('1', '2')), 2::bigint, 'owner can read activity_log');

-- Owner can write employees, profiles, product_prices, and insert activity_log
select lives_ok(
  $$insert into public.employees (name, job_title) values ('New Staff', 'Dispatch')$$,
  'owner can insert employees'
);
select lives_ok(
  $$update public.profiles set active = true where role = 'sales'$$,
  'owner can update profiles'
);
select lives_ok(
  $$insert into public.product_prices (product_id, price) values ((select id from public.products limit 1), 5.50)$$,
  'owner can write product_prices'
);
select lives_ok(
  $$insert into public.activity_log (action, entity, entity_id) values ('price_change', 'product_prices', '2')$$,
  'owner can insert activity_log'
);

-- activity_log is insert-only: even owner cannot UPDATE or DELETE
select throws_ok(
  $$update public.activity_log set action = 'tampered'$$,
  '42501',
  null,
  'owner cannot update activity_log'
);
select throws_ok(
  $$delete from public.activity_log$$,
  '42501',
  null,
  'owner cannot delete activity_log'
);

reset role;

select * from finish();
rollback;
