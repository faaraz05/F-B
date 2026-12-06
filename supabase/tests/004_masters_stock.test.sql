begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(48);

-- ---------------------------------------------------------------------------
-- 1. Schema & RLS checks
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.recipes'::regclass), 'RLS enabled on recipes');
select ok((select relrowsecurity from pg_class where oid = 'public.recipe_items'::regclass), 'RLS enabled on recipe_items');
select ok((select relrowsecurity from pg_class where oid = 'public.raw_materials'::regclass), 'RLS enabled on raw_materials');
select ok((select relrowsecurity from pg_class where oid = 'public.suppliers'::regclass), 'RLS enabled on suppliers');
select ok((select relrowsecurity from pg_class where oid = 'public.purchases'::regclass), 'RLS enabled on purchases');
select ok((select relrowsecurity from pg_class where oid = 'public.purchase_items'::regclass), 'RLS enabled on purchase_items');
select ok((select relrowsecurity from pg_class where oid = 'public.raw_material_movements'::regclass), 'RLS enabled on raw_material_movements');
select ok((select relrowsecurity from pg_class where oid = 'public.finished_goods_movements'::regclass), 'RLS enabled on finished_goods_movements');

select is(
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'raw_materials' and column_name = 'stock'),
  0::bigint,
  'no stock column exists on raw_materials'
);

-- ---------------------------------------------------------------------------
-- 2. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w2.owner@kairali.test', 'x', now(), now(), now()),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w2.accountant@kairali.test', 'x', now(), now(), now()),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w2.sales@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W2 Owner', 'Owner'),
  ('W2 Accountant', 'Accountant'),
  ('W2 Sales', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', (select id from public.employees where name = 'W2 Owner'), 'owner', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', (select id from public.employees where name = 'W2 Accountant'), 'accountant', true),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', (select id from public.employees where name = 'W2 Sales'), 'sales', true);

insert into public.products (name, price, recyclable, shelf_life_days)
values ('W2 Chapathi', 5.00, true, 2);

insert into public.customers (name, type)
values ('W2 Customer', 'retailer');

insert into public.raw_materials (name, unit, reorder_level)
values ('W2 Wheat Flour', 'kg', 50.000);

insert into public.suppliers (name, phone)
values ('W2 Flour Mill', '9800000001');

insert into public.recipes (product_id, notes)
values ((select id from public.products where name = 'W2 Chapathi'), 'Standard');

insert into public.recipe_items (recipe_id, material_id, qty_per_100_pieces)
values (
  (select id from public.recipes where product_id = (select id from public.products where name = 'W2 Chapathi')),
  (select id from public.raw_materials where name = 'W2 Wheat Flour'),
  3.500
);

-- ---------------------------------------------------------------------------
-- 3. Sales role restrictions
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3', true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb3","role":"authenticated"}', true);

select is((select count(*) from public.raw_materials), 0::bigint, 'sales cannot read raw_materials');
select is((select count(*) from public.suppliers), 0::bigint, 'sales cannot read suppliers');
select is((select count(*) from public.purchases), 0::bigint, 'sales cannot read purchases');
select is((select count(*) from public.raw_material_movements), 0::bigint, 'sales cannot read raw_material_movements');
select is((select count(*) from public.v_raw_material_stock), 0::bigint, 'sales cannot read v_raw_material_stock');
select is((select count(*) from public.recipes), 0::bigint, 'sales cannot read recipes');
select is((select count(*) from public.recipe_items), 0::bigint, 'sales cannot read recipe_items');

select throws_ok(
  $$select public.create_purchase((select id from public.suppliers limit 1), 'B1', current_date, '[]'::jsonb)$$,
  '42501',
  null,
  'sales cannot call create_purchase'
);

reset role;

-- ---------------------------------------------------------------------------
-- 4. Accountant role: can create purchases/adjust stock, cannot change prices
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2","role":"authenticated"}', true);

-- Direct INSERT on purchases & raw_material_movements is revoked
select throws_ok(
  $$insert into public.purchases (supplier_id, bill_no, purchase_date) values ((select id from public.suppliers limit 1), 'DIRECT-1', current_date)$$,
  '42501',
  null,
  'accountant cannot directly insert into purchases'
);
select throws_ok(
  $$insert into public.raw_material_movements (material_id, qty, type, source_table, reason) values ((select id from public.raw_materials limit 1), 10, 'adjustment', 'manual', 'bypass')$$,
  '42501',
  null,
  'accountant cannot directly insert into raw_material_movements'
);

-- Accountant can read and edit recipe_items
select is((select count(*) from public.recipes), 1::bigint, 'accountant can read recipes');
select lives_ok(
  $$update public.recipe_items set qty_per_100_pieces = 3.600 where recipe_id = (select id from public.recipes limit 1)$$,
  'accountant can edit recipe_items'
);

-- Accountant cannot change product or customer prices via RPC
select throws_ok(
  $$select public.change_price((select id from public.products where name = 'W2 Chapathi'), 9.00)$$,
  '42501',
  null,
  'accountant cannot call change_price'
);
select throws_ok(
  $$select public.set_customer_price((select id from public.customers where name = 'W2 Customer'), (select id from public.products where name = 'W2 Chapathi'), 8.00)$$,
  '42501',
  null,
  'accountant cannot call set_customer_price'
);

-- set_opening_stock creates adjustment movement with reason 'opening stock'
select lives_ok(
  $$select public.set_opening_stock((select id from public.raw_materials where name = 'W2 Wheat Flour'), 25.000, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid)$$,
  'accountant can set_opening_stock'
);
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W2 Wheat Flour'),
  25.000::numeric(12,3),
  'v_raw_material_stock reflects opening stock'
);

-- adjust_stock without reason fails
select throws_ok(
  $$select public.adjust_stock('raw_material', (select id from public.raw_materials where name = 'W2 Wheat Flour'), -2.000, '   ')$$,
  null,
  null,
  'adjust_stock without a reason fails'
);

-- adjust_stock with reason succeeds
select lives_ok(
  $$select public.adjust_stock('raw_material', (select id from public.raw_materials where name = 'W2 Wheat Flour'), -5.000, 'spillage', 'aaaaaaaa-0000-0000-0000-000000000002'::uuid)$$,
  'adjust_stock with reason succeeds'
);
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W2 Wheat Flour'),
  20.000::numeric(12,3),
  'v_raw_material_stock decreases after negative adjustment'
);

-- create_purchase increases v_raw_material_stock and repeated client_request_id does not duplicate
select lives_ok(
  $$select public.create_purchase(
      (select id from public.suppliers where name = 'W2 Flour Mill'),
      'INV-100',
      current_date - 1,
      jsonb_build_array(jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W2 Wheat Flour'), 'qty', 50.000, 'rate', 42.50)),
      'First delivery',
      'aaaaaaaa-0000-0000-0000-000000000003'::uuid
    )$$,
  'create_purchase succeeds'
);
select lives_ok(
  $$select public.create_purchase(
      (select id from public.suppliers where name = 'W2 Flour Mill'),
      'INV-100',
      current_date - 1,
      jsonb_build_array(jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W2 Wheat Flour'), 'qty', 50.000, 'rate', 42.50)),
      'Duplicate tap',
      'aaaaaaaa-0000-0000-0000-000000000003'::uuid
    )$$,
  'repeated client_request_id succeeds idempotently'
);
select is(
  (select count(*) from public.purchases where bill_no = 'INV-100'),
  1::bigint,
  'repeated client_request_id creates no duplicate purchase'
);
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W2 Wheat Flour'),
  70.000::numeric(12,3),
  'create_purchase increases v_raw_material_stock without duplicating'
);

-- Newer purchase updates latest_rate()
select lives_ok(
  $$select public.create_purchase(
      (select id from public.suppliers where name = 'W2 Flour Mill'),
      'INV-101',
      current_date,
      jsonb_build_array(jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W2 Wheat Flour'), 'qty', 10.000, 'rate', 46.75))
    )$$,
  'second create_purchase succeeds'
);
select is(
  public.latest_rate((select id from public.raw_materials where name = 'W2 Wheat Flour')),
  46.75::numeric(12,2),
  'latest_rate returns the newest purchase_items rate'
);

-- Movement rows cannot be updated or deleted by accountant
select throws_ok(
  $$update public.raw_material_movements set qty = 999$$,
  '42501',
  null,
  'accountant cannot update raw_material_movements'
);
select throws_ok(
  $$delete from public.raw_material_movements$$,
  '42501',
  null,
  'accountant cannot delete raw_material_movements'
);

reset role;

-- ---------------------------------------------------------------------------
-- 5. Owner role: price RPCs, activity_log, and movement immutability
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', true);
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1","role":"authenticated"}', true);

-- Direct INSERT on purchases is revoked even for owner
select throws_ok(
  $$insert into public.purchases (supplier_id, bill_no, purchase_date) values ((select id from public.suppliers limit 1), 'DIRECT-OWN', current_date)$$,
  '42501',
  null,
  'owner cannot directly insert into purchases'
);

select lives_ok(
  $$select public.change_price((select id from public.products where name = 'W2 Chapathi'), 6.00)$$,
  'owner can call change_price'
);
select is(
  (select price from public.products where name = 'W2 Chapathi'),
  6.00::numeric(12,2),
  'change_price updates products.price'
);

select lives_ok(
  $$select public.set_customer_price((select id from public.customers where name = 'W2 Customer'), (select id from public.products where name = 'W2 Chapathi'), 5.25)$$,
  'owner can call set_customer_price'
);

-- Verify activity_log captured purchases, product_prices, customer_prices, and adjustments
select ok(
  (select count(*) from public.activity_log where entity = 'purchases' and action = 'INSERT') >= 2,
  'activity_log recorded purchases'
);
select ok(
  (select count(*) from public.activity_log where entity = 'product_prices' and action = 'INSERT') >= 1,
  'activity_log recorded product_prices'
);
select ok(
  (select count(*) from public.activity_log where entity = 'customer_prices' and action = 'INSERT') >= 1,
  'activity_log recorded customer_prices'
);
select ok(
  (select count(*) from public.activity_log where entity = 'raw_material_movements' and action = 'INSERT') >= 2,
  'activity_log recorded stock adjustments'
);

-- Owner also cannot update or delete movements (revoke + trigger)
select throws_ok(
  $$update public.raw_material_movements set qty = 1$$,
  '42501',
  null,
  'owner cannot update raw_material_movements'
);
select throws_ok(
  $$delete from public.finished_goods_movements$$,
  '42501',
  null,
  'owner cannot delete finished_goods_movements'
);

reset role;

-- Superuser/table-owner cannot bypass movement immutability either (trigger guard)
select throws_ok(
  $$update public.raw_material_movements set qty = 123$$,
  null,
  'raw_material_movements is an immutable ledger; UPDATE is not allowed',
  'immutability trigger blocks even postgres UPDATE on raw_material_movements'
);
select throws_ok(
  $$delete from public.raw_material_movements$$,
  null,
  'raw_material_movements is an immutable ledger; DELETE is not allowed',
  'immutability trigger blocks even postgres DELETE on raw_material_movements'
);

select * from finish();
rollback;
