begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(56);

-- ---------------------------------------------------------------------------
-- 1. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('c5111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5i.owner@kairali.test', 'x', now(), now(), now()),
  ('c5222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5i.accountant@kairali.test', 'x', now(), now(), now()),
  ('c5333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5i.sales@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W5I Owner', 'Owner'),
  ('W5I Accountant', 'Accountant'),
  ('W5I Sales', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('c5111111-1111-1111-1111-111111111111', (select id from public.employees where name = 'W5I Owner'), 'owner', true),
  ('c5222222-2222-2222-2222-222222222222', (select id from public.employees where name = 'W5I Accountant'), 'accountant', true),
  ('c5333333-3333-3333-3333-333333333333', (select id from public.employees where name = 'W5I Sales'), 'sales', true);

insert into public.routes (name) values ('W5I Route A'), ('W5I Route B');

-- ---------------------------------------------------------------------------
-- 2. RLS & Direct Write Revocations on import_batches (5)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.import_batches'::regclass), 'RLS enabled on import_batches');

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
select is((select count(*) from public.import_batches), 0::bigint, 'anon cannot read import_batches');

-- ---------------------------------------------------------------------------
-- 3. Role Enforcement: anon, sales, accountant refused with 42501 (15)
-- ---------------------------------------------------------------------------
select throws_ok($$select public.import_customers('[{"name":"X","type":"retailer"}]'::jsonb)$$, '42501', null, 'anon cannot call import_customers');
select throws_ok($$select public.import_products('[{"name":"X","price":10,"shelf_life_days":1}]'::jsonb)$$, '42501', null, 'anon cannot call import_products');
select throws_ok($$select public.import_suppliers('[{"name":"X"}]'::jsonb)$$, '42501', null, 'anon cannot call import_suppliers');
select throws_ok($$select public.import_employees('[{"name":"X"}]'::jsonb)$$, '42501', null, 'anon cannot call import_employees');
select throws_ok($$select public.import_raw_materials('[{"name":"X","unit":"kg"}]'::jsonb)$$, '42501', null, 'anon cannot call import_raw_materials');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c5333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"c5333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select is((select count(*) from public.import_batches), 0::bigint, 'sales cannot read import_batches');
select throws_ok($$select public.import_customers('[{"name":"X","type":"retailer"}]'::jsonb)$$, '42501', null, 'sales cannot call import_customers');
select throws_ok($$select public.import_products('[{"name":"X","price":10,"shelf_life_days":1}]'::jsonb)$$, '42501', null, 'sales cannot call import_products');
select throws_ok($$select public.import_suppliers('[{"name":"X"}]'::jsonb)$$, '42501', null, 'sales cannot call import_suppliers');
select throws_ok($$select public.import_employees('[{"name":"X"}]'::jsonb)$$, '42501', null, 'sales cannot call import_employees');
select throws_ok($$select public.import_raw_materials('[{"name":"X","unit":"kg"}]'::jsonb)$$, '42501', null, 'sales cannot call import_raw_materials');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c5222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"c5222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select is((select count(*) from public.import_batches), 0::bigint, 'accountant cannot read import_batches');
select throws_ok($$select public.import_customers('[{"name":"X","type":"retailer"}]'::jsonb)$$, '42501', null, 'accountant cannot call import_customers');
select throws_ok($$select public.import_products('[{"name":"X","price":10,"shelf_life_days":1}]'::jsonb)$$, '42501', null, 'accountant cannot call import_products');
select throws_ok($$select public.import_suppliers('[{"name":"X"}]'::jsonb)$$, '42501', null, 'accountant cannot call import_suppliers');
select throws_ok($$select public.import_employees('[{"name":"X"}]'::jsonb)$$, '42501', null, 'accountant cannot call import_employees');
select throws_ok($$select public.import_raw_materials('[{"name":"X","unit":"kg"}]'::jsonb)$$, '42501', null, 'accountant cannot call import_raw_materials');

-- Owner direct write revoked on import_batches
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c5111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"c5111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select throws_ok(
  $$insert into public.import_batches (sheet_name, mode) values ('customers', 'skip')$$,
  '42501',
  null,
  'owner cannot directly insert into import_batches'
);

-- ---------------------------------------------------------------------------
-- 4. import_customers tests (13)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.import_customers('[{"name":"W5I Bad Cust","type":"hotel","route_name":"Missing Route"}]'::jsonb)$$,
  null,
  null,
  'import_customers rejects unknown route_name'
);
select throws_ok(
  $$select public.import_customers('[{"name":"W5I Bad Type","type":"whale"}]'::jsonb)$$,
  null,
  null,
  'import_customers rejects invalid customer type'
);
select throws_ok(
  $$select public.import_customers('[{"name":"W5I Bad Mode","type":"hotel"}]'::jsonb, 'replace')$$,
  null,
  null,
  'import_customers rejects invalid mode'
);

select is(
  (
    public.import_customers(
      jsonb_build_array(
        jsonb_build_object(
          'name', 'W5I Cust 1',
          'type', 'hotel',
          'contact', '9990001111',
          'route_name', 'W5I Route A',
          'credit_limit', 1500.00,
          'opening_bal', 250.00
        ),
        jsonb_build_object(
          'name', 'W5I Cust 2',
          'type', 'retailer',
          'contact', '9990002222',
          'route_id', (select id from public.routes where name = 'W5I Route B'),
          'opening_bal', 0.00
        )
      ),
      'skip',
      '11111111-aaaa-1111-aaaa-111111111111'::uuid
    ) ->> 'inserted'
  )::integer,
  2,
  'import_customers inserts 2 valid customers'
);

select is(
  (select opening_bal from public.customers where name = 'W5I Cust 1'),
  250.00::numeric(12,2),
  'import_customers sets non-zero opening_bal'
);
select is(
  (
    select changes ->> 'reason'
    from public.activity_log
    where entity = 'customers'
      and entity_id = (select id::text from public.customers where name = 'W5I Cust 1')
    order by id desc
    limit 1
  ),
  'one-time Excel import',
  'import_customers logs opening_bal with reason one-time Excel import'
);
select is(
  (
    select count(*)
    from public.activity_log
    where entity = 'import_batches'
      and action = 'IMPORT'
      and changes ->> 'sheet_name' = 'customers'
      and (changes ->> 'inserted')::integer = 2
      and not (changes::text like '%W5I Cust%')
  ),
  1::bigint,
  'import_customers writes one summary activity_log row with counts only'
);

-- Idempotent replay with same client_request_id
select is(
  (
    public.import_customers(
      '[{"name":"W5I Should Not Insert","type":"hotel"}]'::jsonb,
      'skip',
      '11111111-aaaa-1111-aaaa-111111111111'::uuid
    ) ->> 'inserted'
  )::integer,
  2,
  'import_customers replays cached result for duplicate client_request_id'
);
select is(
  (select count(*) from public.customers where name = 'W5I Should Not Insert'),
  0::bigint,
  'idempotent replay does not insert new rows'
);

-- Skip mode: matches lower(name) + coalesce(contact, '')
select is(
  (
    public.import_customers(
      '[
        {"name":"w5i cust 1","type":"hotel","contact":"9990001111","credit_limit":9999},
        {"name":"W5I Cust 1","type":"hotel","contact":"9990009999"}
      ]'::jsonb,
      'skip'
    ) ->> 'skipped'
  )::integer,
  1,
  'import_customers skip mode skips matching natural key and inserts different contact'
);
select is(
  (select count(*) from public.customers where lower(name) = 'w5i cust 1'),
  2::bigint,
  'import_customers natural key distinguishes same name with different contact'
);

-- Update mode
select is(
  (
    public.import_customers(
      '[{"name":"w5i cust 1","type":"distributor","contact":"9990001111","credit_limit":3500.00,"delivery_address":"Updated Addr"}]'::jsonb,
      'update'
    ) ->> 'updated'
  )::integer,
  1,
  'import_customers update mode updates existing customer'
);
select is(
  (select credit_limit from public.customers where lower(name) = 'w5i cust 1' and contact = '9990001111'),
  3500.00::numeric(12,2),
  'import_customers update mode persists updated credit_limit'
);

-- ---------------------------------------------------------------------------
-- 5. import_products tests (6)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.import_products('[{"name":"W5I Bad Prod","price":-5,"shelf_life_days":1}]'::jsonb)$$,
  null,
  null,
  'import_products rejects negative price'
);
select throws_ok(
  $$select public.import_products('[{"name":"W5I Bad Life","price":5,"shelf_life_days":0}]'::jsonb)$$,
  null,
  null,
  'import_products rejects shelf_life_days <= 0'
);

select is(
  (
    public.import_products(
      '[{"name":"W5I Bread","price":30.00,"recyclable":false,"shelf_life_days":3},{"name":"W5I Bun","price":15.00,"shelf_life_days":2}]'::jsonb,
      'skip'
    ) ->> 'inserted'
  )::integer,
  2,
  'import_products inserts 2 products'
);
select is(
  (public.import_products('[{"name":"w5i bread","price":99.00,"shelf_life_days":5}]'::jsonb, 'skip') ->> 'skipped')::integer,
  1,
  'import_products skip mode skips lower(name) match'
);
select is(
  (public.import_products('[{"name":"w5i bread","price":35.00,"shelf_life_days":4}]'::jsonb, 'update') ->> 'updated')::integer,
  1,
  'import_products update mode updates existing product'
);
select is(
  (select price from public.products where lower(name) = 'w5i bread'),
  35.00::numeric(12,2),
  'import_products update mode persists new price'
);

-- ---------------------------------------------------------------------------
-- 6. import_suppliers tests (4)
-- ---------------------------------------------------------------------------
select is(
  (
    public.import_suppliers(
      '[{"name":"W5I Supp 1","phone":"9800011111","gst_no":"32AAAA1111A1Z1"},{"name":"W5I Supp 2","phone":"9800022222"}]'::jsonb,
      'skip'
    ) ->> 'inserted'
  )::integer,
  2,
  'import_suppliers inserts 2 suppliers'
);
select is(
  (public.import_suppliers('[{"name":"w5i supp 1","phone":"11111"}]'::jsonb, 'skip') ->> 'skipped')::integer,
  1,
  'import_suppliers skip mode skips lower(name) match'
);
select is(
  (public.import_suppliers('[{"name":"w5i supp 1","phone":"9800099999"}]'::jsonb, 'update') ->> 'updated')::integer,
  1,
  'import_suppliers update mode updates supplier'
);
select is(
  (select phone from public.suppliers where lower(name) = 'w5i supp 1'),
  '9800099999',
  'import_suppliers update mode persists updated phone'
);

-- ---------------------------------------------------------------------------
-- 7. import_employees tests (6)
-- ---------------------------------------------------------------------------
select is(
  (
    public.import_employees(
      '[{"name":"W5I Emp 1","job_title":"Baker","phone":"9111111111"},{"name":"W5I Emp 2","job_title":"Helper"}]'::jsonb,
      'skip'
    ) ->> 'inserted'
  )::integer,
  2,
  'import_employees inserts 2 employee records'
);
select is(
  (
    select count(*)
    from public.profiles p
    join public.employees e on e.id = p.employee_id
    where e.name in ('W5I Emp 1', 'W5I Emp 2')
  ),
  0::bigint,
  'import_employees creates NO profiles or logins'
);
select is(
  (
    public.import_employees(
      '[{"name":"w5i emp 1","phone":"9111111111","job_title":"Ignored"},{"name":"W5I Emp 1","phone":"9222222222","job_title":"Driver"}]'::jsonb,
      'skip'
    ) ->> 'skipped'
  )::integer,
  1,
  'import_employees natural key matches lower(name)+coalesce(phone)'
);
select is(
  (
    public.import_employees(
      '[{"name":"w5i emp 1","phone":"9111111111","job_title":"Senior Baker"}]'::jsonb,
      'update'
    ) ->> 'updated'
  )::integer,
  1,
  'import_employees update mode updates existing employee'
);
select is(
  (select job_title from public.employees where lower(name) = 'w5i emp 1' and phone = '9111111111'),
  'Senior Baker',
  'import_employees update mode persists updated job_title'
);
select is(
  (
    select count(*)
    from public.activity_log
    where entity = 'import_batches'
      and changes ->> 'sheet_name' = 'employees'
      and changes::text like '%W5I Emp%'
  ),
  0::bigint,
  'import_employees activity_log summary contains no personal data'
);

-- ---------------------------------------------------------------------------
-- 8. import_raw_materials & import_batches tests (6)
-- ---------------------------------------------------------------------------
select is(
  (
    public.import_raw_materials(
      '[{"name":"W5I Flour","unit":"kg","reorder_level":50,"opening_stock":75.500},{"name":"W5I Salt","unit":"kg","reorder_level":10,"opening_stock":0}]'::jsonb,
      'skip'
    ) ->> 'inserted'
  )::integer,
  2,
  'import_raw_materials inserts 2 raw materials'
);
select is(
  (
    select stock_qty
    from public.v_raw_material_stock
    where lower(name) = 'w5i flour'
  ),
  75.500::numeric(12,3),
  'import_raw_materials opening_stock > 0 reflects in v_raw_material_stock'
);
select is(
  (
    select reason
    from public.raw_material_movements
    where material_id = (select id from public.raw_materials where name = 'W5I Flour')
      and type = 'adjustment'
    limit 1
  ),
  'opening stock',
  'import_raw_materials inserts adjustment movement with reason opening stock'
);
select is(
  (
    select count(*)
    from public.raw_material_movements
    where material_id = (select id from public.raw_materials where name = 'W5I Salt')
  ),
  0::bigint,
  'import_raw_materials with opening_stock = 0 writes no movement'
);
select is(
  (
    public.import_raw_materials(
      '[{"name":"w5i flour","unit":"kg","reorder_level":80,"opening_stock":999}]'::jsonb,
      'update'
    ) ->> 'updated'
  )::integer,
  1,
  'import_raw_materials update mode updates reorder_level without duplicating opening stock'
);
select is(
  (
    select stock_qty
    from public.v_raw_material_stock
    where lower(name) = 'w5i flour'
  ),
  75.500::numeric(12,3),
  'import_raw_materials update mode does not re-add opening_stock'
);

-- Verify owner can read import_batches (1)
select ok(
  (select count(*) from public.import_batches) >= 5,
  'owner can read import_batches summary table'
);

select * from finish();
rollback;
