begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(75);

-- ---------------------------------------------------------------------------
-- 1. Schema & RLS checks
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.production_plans'::regclass), 'RLS enabled on production_plans');
select ok((select relrowsecurity from pg_class where oid = 'public.production_plan_items'::regclass), 'RLS enabled on production_plan_items');
select ok((select relrowsecurity from pg_class where oid = 'public.production_batches'::regclass), 'RLS enabled on production_batches');
select ok((select relrowsecurity from pg_class where oid = 'public.batch_materials'::regclass), 'RLS enabled on batch_materials');
select ok((select relrowsecurity from pg_class where oid = 'public.recycle_entries'::regclass), 'RLS enabled on recycle_entries');
select ok((select relrowsecurity from pg_class where oid = 'public.recycled_stock_movements'::regclass), 'RLS enabled on recycled_stock_movements');

-- ---------------------------------------------------------------------------
-- 2. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('dddddddd-dddd-dddd-dddd-ddddddddddd1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3p.owner@kairali.test', 'x', now(), now(), now()),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3p.accountant@kairali.test', 'x', now(), now(), now()),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3p.sales@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W3P Owner', 'Owner'),
  ('W3P Accountant', 'Accountant'),
  ('W3P Sales', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('dddddddd-dddd-dddd-dddd-ddddddddddd1', (select id from public.employees where name = 'W3P Owner'), 'owner', true),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd2', (select id from public.employees where name = 'W3P Accountant'), 'accountant', true),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd3', (select id from public.employees where name = 'W3P Sales'), 'sales', true);

insert into public.routes (name) values ('W3P Route');
insert into public.customers (name, type, route_id)
values ('W3P Store', 'retailer', (select id from public.routes where name = 'W3P Route'));

insert into public.products (name, price, recyclable, shelf_life_days)
values
  ('W3P Chapathi', 6.00, true, 2),
  ('W3P Appam', 7.00, false, 1);

insert into public.raw_materials (name, unit, reorder_level)
values
  ('W3P Flour', 'kg', 10.000),
  ('W3P Oil', 'L', 5.000),
  ('W3P Salt', 'kg', 2.000);

insert into public.suppliers (name) values ('W3P Mill');

insert into public.recipes (product_id)
values
  ((select id from public.products where name = 'W3P Chapathi')),
  ((select id from public.products where name = 'W3P Appam'));

insert into public.recipe_items (recipe_id, material_id, qty_per_100_pieces)
values
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W3P Chapathi')),
    (select id from public.raw_materials where name = 'W3P Flour'),
    3.500
  ),
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W3P Chapathi')),
    (select id from public.raw_materials where name = 'W3P Oil'),
    0.250
  ),
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W3P Chapathi')),
    (select id from public.raw_materials where name = 'W3P Salt'),
    0.050
  ),
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W3P Appam')),
    (select id from public.raw_materials where name = 'W3P Flour'),
    2.000
  ),
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W3P Appam')),
    (select id from public.raw_materials where name = 'W3P Salt'),
    0.050
  );

-- ---------------------------------------------------------------------------
-- 3. Sales & Anon restrictions
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.production_plans), 0::bigint, 'anon cannot read production_plans');
select throws_ok($$select count(*) from public.v_recycled_stock$$, '42501', null, 'anon cannot read v_recycled_stock');
select throws_ok($$select count(*) from public.v_product_cost$$, '42501', null, 'anon cannot read v_product_cost');
select throws_ok($$select count(*) from public.v_wastage_report$$, '42501', null, 'anon cannot read v_wastage_report');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd3', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd3","role":"authenticated"}', true);

-- Sales creates an order for 2026-12-06 (200 Chapathi, 100 Appam)
select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W3P Store'),
      date '2026-12-06',
      (select id from public.routes where name = 'W3P Route'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3P Chapathi'), 'qty', 200),
        jsonb_build_object('product_id', (select id from public.products where name = 'W3P Appam'), 'qty', 100)
      ),
      'Plan test order',
      'e1000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'sales creates order for production planning'
);

select is((select count(*) from public.production_plans), 0::bigint, 'sales cannot read production_plans');
select is((select count(*) from public.production_batches), 0::bigint, 'sales cannot read production_batches');
select is((select count(*) from public.recycle_entries), 0::bigint, 'sales cannot read recycle_entries');
select is((select count(*) from public.recycled_stock_movements), 0::bigint, 'sales cannot read recycled_stock_movements');
select is((select count(*) from public.v_recycled_stock), 0::bigint, 'sales cannot read v_recycled_stock');
select is((select count(*) from public.v_product_cost), 0::bigint, 'sales cannot read v_product_cost');
select is((select count(*) from public.v_wastage_report), 0::bigint, 'sales cannot read v_wastage_report');

select throws_ok($$select public.create_production_plan(date '2026-12-06')$$, '42501', null, 'sales cannot call create_production_plan');
select throws_ok($$select public.record_batch(1, date '2026-12-06', 100)$$, '42501', null, 'sales cannot call record_batch');
select throws_ok($$select public.recycle_stock(1, 10)$$, '42501', null, 'sales cannot call recycle_stock');

-- ---------------------------------------------------------------------------
-- 4. Accountant: purchase raw materials, create production plan, run 3 hand-calculated batches
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd2', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true);

-- Direct INSERT revoked
select throws_ok(
  $$insert into public.production_plans (plan_date) values (date '2026-12-06')$$,
  '42501',
  null,
  'accountant cannot directly insert production_plans'
);
select throws_ok(
  $$insert into public.recycled_stock_movements (product_id, qty, source_table) values ((select id from public.products where name = 'W3P Chapathi'), 10, 'manual')$$,
  '42501',
  null,
  'accountant cannot directly insert recycled_stock_movements'
);

-- Purchase: 100 kg Flour @ 40.00, 20 L Oil @ 120.00, 10 kg Salt @ 20.00
select lives_ok(
  $$select public.create_purchase(
      (select id from public.suppliers where name = 'W3P Mill'),
      'W3P-PUR-1',
      date '2026-12-05',
      jsonb_build_array(
        jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W3P Flour'), 'qty', 100.000, 'rate', 40.00),
        jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W3P Oil'), 'qty', 20.000, 'rate', 120.00),
        jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W3P Salt'), 'qty', 10.000, 'rate', 20.00)
      ),
      'Opening batch stock',
      'e1000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'accountant purchases raw materials'
);

-- Verify v_product_cost
select is(
  (select cost_per_100_pieces from public.v_product_cost where product_name = 'W3P Chapathi'),
  171.00::numeric(12,2),
  'v_product_cost Chapathi per 100 = 171.00'
);
select is(
  (select cost_per_piece from public.v_product_cost where product_name = 'W3P Chapathi'),
  1.7100::numeric(12,4),
  'v_product_cost Chapathi per piece = 1.7100'
);
select is(
  (select cost_per_100_pieces from public.v_product_cost where product_name = 'W3P Appam'),
  81.00::numeric(12,2),
  'v_product_cost Appam per 100 = 81.00'
);

-- Production plan pulls ordered_qty from v_daily_order_summary and moves New order to Pending
select lives_ok(
  $$select public.create_production_plan(date '2026-12-06')$$,
  'accountant creates production plan'
);
select is(
  (select ordered_qty from public.production_plan_items where product_id = (select id from public.products where name = 'W3P Chapathi') and plan_id = (select id from public.production_plans where plan_date = date '2026-12-06')),
  200,
  'production plan pulls ordered_qty=200 for Chapathi'
);
select is(
  (select status from public.orders where client_request_id = 'e1000000-0000-0000-0000-000000000001'::uuid),
  'Pending',
  'create_production_plan moves New orders for plan_date to Pending'
);
select lives_ok(
  $$select public.update_production_plan_item(
      (select id from public.production_plans where plan_date = date '2026-12-06'),
      (select id from public.products where name = 'W3P Chapathi'),
      250
    )$$,
  'accountant updates planned_qty on production plan item'
);
select is(
  (select planned_qty from public.production_plan_items where product_id = (select id from public.products where name = 'W3P Chapathi') and plan_id = (select id from public.production_plans where plan_date = date '2026-12-06')),
  250,
  'planned_qty updated to 250'
);

-- Verify edit_order now sets plan_warning = true when production plan exists
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd3', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd3","role":"authenticated"}', true);

select is(
  (select (public.edit_order(
      (select id from public.orders where client_request_id = 'e1000000-0000-0000-0000-000000000001'::uuid),
      date '2026-12-06',
      (select id from public.routes where name = 'W3P Route'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3P Chapathi'), 'qty', 220),
        jsonb_build_object('product_id', (select id from public.products where name = 'W3P Appam'), 'qty', 100)
      ),
      'Edited after plan'
    ) ->> 'plan_warning')::boolean),
  true,
  'edit_order returns plan_warning=true when production_plans exists for delivery_date'
);

-- Switch back to accountant for 3 hand-calculated batches
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd2', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true);

-- Batch 1: Chapathi 200 pcs, no wastage, no overrides
select is(
  (select (public.record_batch(
      (select id from public.products where name = 'W3P Chapathi'),
      date '2026-12-06',
      200,
      0,
      null,
      '[]'::jsonb,
      0,
      false,
      null,
      'e2000000-0000-0000-0000-000000000001'::uuid
    ) ->> 'expiry_date')::date),
  date '2026-12-08',
  'Batch 1 computes expiry_date = production_date + shelf_life_days (2026-12-08)'
);

-- Repeated client_request_id on record_batch is idempotent
select lives_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Chapathi'),
      date '2026-12-06',
      200,
      0,
      null,
      '[]'::jsonb,
      0,
      false,
      null,
      'e2000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'record_batch repeated client_request_id is idempotent'
);
select is(
  (select count(*) from public.production_batches where client_request_id = 'e2000000-0000-0000-0000-000000000001'::uuid),
  1::bigint,
  'record_batch repeated client_request_id creates no duplicate batch'
);

-- Batch 2: Chapathi 150 pcs, wastage 10, Flour overridden from 5.250 to 5.500
select lives_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Chapathi'),
      date '2026-12-06',
      150,
      10,
      'Overcooked',
      jsonb_build_array(jsonb_build_object('material_id', (select id from public.raw_materials where name = 'W3P Flour'), 'qty_used', 5.500)),
      0,
      false,
      null,
      'e2000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'Batch 2 with override and wastage succeeds'
);
select is(
  (select is_overridden from public.batch_materials where batch_id = (select id from public.production_batches where client_request_id = 'e2000000-0000-0000-0000-000000000002'::uuid) and material_id = (select id from public.raw_materials where name = 'W3P Flour')),
  true,
  'Batch 2 marks overridden material is_overridden=true'
);

-- Batch 3: Appam 100 pcs, wastage 5
select lives_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Appam'),
      date '2026-12-06',
      100,
      5,
      'Torn',
      '[]'::jsonb,
      0,
      false,
      null,
      'e2000000-0000-0000-0000-000000000003'::uuid
    )$$,
  'Batch 3 Appam succeeds'
);

-- Verify hand-calculated raw material & finished goods stock after 3 batches!
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W3P Flour'),
  85.500::numeric(12,3),
  'Flour stock matches 3-batch hand calculation (100 - 7.000 - 5.500 - 2.000 = 85.500)'
);
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W3P Oil'),
  19.125::numeric(12,3),
  'Oil stock matches 3-batch hand calculation (20 - 0.500 - 0.375 = 19.125)'
);
select is(
  (select stock_qty from public.v_raw_material_stock where name = 'W3P Salt'),
  9.775::numeric(12,3),
  'Salt stock matches 3-batch hand calculation (10 - 0.100 - 0.075 - 0.050 = 9.775)'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W3P Chapathi'),
  340,
  'Chapathi FG stock matches 3 batches (200 + 150 - 10 = 340)'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W3P Appam'),
  95,
  'Appam FG stock matches Batch 3 (100 - 5 = 95)'
);

-- Negative raw material stock refusal & override rules
select throws_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Appam'),
      date '2026-12-06',
      5000,
      0,
      null,
      '[]'::jsonb,
      0,
      false,
      null
    )$$,
  null,
  null,
  'record_batch refuses negative raw material stock when allow_negative=false'
);
select throws_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Appam'),
      date '2026-12-06',
      5000,
      0,
      null,
      '[]'::jsonb,
      0,
      true,
      '   '
    )$$,
  null,
  null,
  'record_batch refuses negative raw material stock when allow_negative=true but reason is blank'
);
select lives_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Appam'),
      date '2026-12-07',
      5000,
      0,
      null,
      '[]'::jsonb,
      0,
      true,
      'Purchase invoice pending entry',
      'e2000000-0000-0000-0000-000000000004'::uuid
    )$$,
  'record_batch allows negative raw material stock when allow_negative=true and reason provided'
);
select ok(
  (select stock_qty from public.v_raw_material_stock where name = 'W3P Flour') < 0,
  'Flour stock went negative after explicit override'
);

-- Replenish Flour so later batches work
select lives_ok(
  $$select public.adjust_stock('raw_material', (select id from public.raw_materials where name = 'W3P Flour'), 100.000, 'Replenish for tests')$$,
  'replenish Flour stock'
);

-- ---------------------------------------------------------------------------
-- 5. Recycling rules (20..30% validation, non-recyclable rejection, closing stock, delivery return, consumption)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.recycle_stock((select id from public.products where name = 'W3P Chapathi'), 20, 19)$$,
  null,
  null,
  'recycle_stock rejects loss_pct = 19'
);
select throws_ok(
  $$select public.recycle_stock((select id from public.products where name = 'W3P Chapathi'), 20, 31)$$,
  null,
  null,
  'recycle_stock rejects loss_pct = 31'
);
select throws_ok(
  $$select public.recycle_stock((select id from public.products where name = 'W3P Appam'), 10, 25)$$,
  null,
  null,
  'recycle_stock rejects non-recyclable product'
);

-- Closing stock recycle of 20 Chapathi at 25% loss on 2026-12-06
select lives_ok(
  $$select public.recycle_stock(
      (select id from public.products where name = 'W3P Chapathi'),
      20,
      25,
      date '2026-12-06',
      'closing_stock',
      null,
      'e3000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'recycle_stock closing_stock succeeds'
);
select lives_ok(
  $$select public.recycle_stock(
      (select id from public.products where name = 'W3P Chapathi'),
      20,
      25,
      date '2026-12-06',
      'closing_stock',
      null,
      'e3000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'recycle_stock repeated client_request_id is idempotent'
);
select is(
  (select count(*) from public.recycle_entries where client_request_id = 'e3000000-0000-0000-0000-000000000001'::uuid),
  1::bigint,
  'recycle_stock repeated client_request_id creates no duplicate entry'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W3P Chapathi'),
  320,
  'closing_stock recycle deducts 20 from Chapathi FG stock (340 - 20 = 320)'
);
select is(
  (select stock_qty from public.v_recycled_stock where name = 'W3P Chapathi'),
  15.000::numeric(12,3),
  'v_recycled_stock shows 15.000 usable qty after 25% loss on 20'
);
select is(
  (select loss_value from public.recycle_entries where client_request_id = 'e3000000-0000-0000-0000-000000000001'::uuid),
  8.55::numeric(12,2),
  'recycle_entries calculates loss_value = 5 * 1.71 = 8.55'
);
select ok(
  (select day_closed_at is not null from public.production_plans where plan_date = date '2026-12-06'),
  'closing_stock recycle marks production_plans.day_closed_at'
);

-- Sales driver confirms delivery with returned Chapathi (recyclable) -> triggers recycle_entries + recycled_stock_movements!
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd3', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd3","role":"authenticated"}', true);

select lives_ok(
  $$select public.create_delivery(
      (select id from public.routes where name = 'W3P Route'),
      'dddddddd-dddd-dddd-dddd-ddddddddddd3'::uuid,
      date '2026-12-06',
      array[(select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'e1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3P Chapathi'))],
      'e4000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'sales creates delivery for Chapathi return test'
);

select lives_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'e4000000-0000-0000-0000-000000000001'::uuid),
      jsonb_build_array(
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'e1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3P Chapathi')),
          'delivered', 200,
          'returned', 20,
          'reason', 'Returned from shop'
        )
      ),
      'e4000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'sales driver confirms delivery with 20 returned Chapathi'
);

-- Accountant verifies recycled stock increased by 15.000 (total 30.000), then consumes 10.000 in a batch
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd2', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true);

select is(
  (select stock_qty from public.v_recycled_stock where name = 'W3P Chapathi'),
  30.000::numeric(12,3),
  'recyclable delivery return adds 15.000 to v_recycled_stock (15 + 15 = 30.000)'
);

-- Cannot consume recycled stock on non-recyclable product or exceed available
select throws_ok(
  $$select public.record_batch((select id from public.products where name = 'W3P Appam'), date '2026-12-06', 100, 0, null, '[]'::jsonb, 5.000)$$,
  null,
  null,
  'record_batch rejects recycled_used on non-recyclable product'
);
select throws_ok(
  $$select public.record_batch((select id from public.products where name = 'W3P Chapathi'), date '2026-12-06', 100, 0, null, '[]'::jsonb, 99.000)$$,
  null,
  null,
  'record_batch rejects recycled_used exceeding available recycled stock'
);

-- Consume 10.000 recycled stock in Chapathi batch
select lives_ok(
  $$select public.record_batch(
      (select id from public.products where name = 'W3P Chapathi'),
      date '2026-12-07',
      100,
      0,
      null,
      '[]'::jsonb,
      10.000,
      false,
      null,
      'e2000000-0000-0000-0000-000000000005'::uuid
    )$$,
  'record_batch consumes 10.000 recycled stock'
);
select is(
  (select stock_qty from public.v_recycled_stock where name = 'W3P Chapathi'),
  20.000::numeric(12,3),
  'v_recycled_stock decreases after batch consumption (30 - 10 = 20.000)'
);

-- Verify v_wastage_report for 2026-12-06 W3P Chapathi
select is(
  (select wastage_qty from public.v_wastage_report where report_date = date '2026-12-06' and product_id = (select id from public.products where name = 'W3P Chapathi')),
  10.000::numeric(12,3),
  'v_wastage_report wastage_qty = 10.000'
);
select is(
  (select recycle_loss_qty from public.v_wastage_report where report_date = date '2026-12-06' and product_id = (select id from public.products where name = 'W3P Chapathi')),
  10.000::numeric(12,3),
  'v_wastage_report recycle_loss_qty = 10.000 (5 + 5)'
);
select is(
  (select total_loss_value from public.v_wastage_report where report_date = date '2026-12-06' and product_id = (select id from public.products where name = 'W3P Chapathi')),
  34.20::numeric(12,2),
  'v_wastage_report total_loss_value = 34.20 (17.10 + 17.10)'
);

-- Owner verifies activity_log recorded batch insert and override, and immutability of recycled_stock_movements
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-dddd-dddd-ddddddddddd1', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true);

select ok((select count(*) from public.activity_log where entity = 'production_batches' and action = 'INSERT') >= 4, 'activity_log recorded production_batches');
select ok((select count(*) from public.activity_log where entity = 'batch_materials' and action = 'OVERRIDE') >= 1, 'activity_log recorded batch_materials override');

select throws_ok($$update public.recycled_stock_movements set qty = 1$$, '42501', null, 'owner cannot update recycled_stock_movements');
select throws_ok($$delete from public.recycled_stock_movements$$, '42501', null, 'owner cannot delete recycled_stock_movements');

reset role;

-- Superuser immutability trigger check on recycled_stock_movements
select throws_ok(
  $$update public.recycled_stock_movements set qty = 99$$,
  null,
  'recycled_stock_movements is an immutable ledger; UPDATE is not allowed',
  'immutability trigger blocks postgres UPDATE on recycled_stock_movements'
);
select throws_ok(
  $$delete from public.recycled_stock_movements$$,
  null,
  'recycled_stock_movements is an immutable ledger; DELETE is not allowed',
  'immutability trigger blocks postgres DELETE on recycled_stock_movements'
);

select * from finish();
rollback;
