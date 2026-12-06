begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(75);

-- ---------------------------------------------------------------------------
-- 1. Schema & RLS checks
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.orders'::regclass), 'RLS enabled on orders');
select ok((select relrowsecurity from pg_class where oid = 'public.order_items'::regclass), 'RLS enabled on order_items');
select ok((select relrowsecurity from pg_class where oid = 'public.order_templates'::regclass), 'RLS enabled on order_templates');
select ok((select relrowsecurity from pg_class where oid = 'public.order_template_items'::regclass), 'RLS enabled on order_template_items');
select ok((select relrowsecurity from pg_class where oid = 'public.deliveries'::regclass), 'RLS enabled on deliveries');
select ok((select relrowsecurity from pg_class where oid = 'public.delivery_items'::regclass), 'RLS enabled on delivery_items');

-- ---------------------------------------------------------------------------
-- 2. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3.owner@kairali.test', 'x', now(), now(), now()),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3.accountant@kairali.test', 'x', now(), now(), now()),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3.sales1@kairali.test', 'x', now(), now(), now()),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w3.sales2@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W3 Owner', 'Owner'),
  ('W3 Accountant', 'Accountant'),
  ('W3 Sales 1', 'Sales'),
  ('W3 Sales 2', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc1', (select id from public.employees where name = 'W3 Owner'), 'owner', true),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc2', (select id from public.employees where name = 'W3 Accountant'), 'accountant', true),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc3', (select id from public.employees where name = 'W3 Sales 1'), 'sales', true),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', (select id from public.employees where name = 'W3 Sales 2'), 'sales', true);

insert into public.routes (name) values ('W3 Route A'), ('W3 Route B');

insert into public.customers (name, type, route_id)
values
  ('W3 Retail Store', 'retailer', (select id from public.routes where name = 'W3 Route A')),
  ('W3 Hotel Grand', 'hotel', (select id from public.routes where name = 'W3 Route B'));

insert into public.products (name, price, recyclable, shelf_life_days)
values
  ('W3 Chapathi', 6.00, true, 2),
  ('W3 Appam', 7.00, false, 1);

insert into public.customer_prices (customer_id, product_id, price, active)
values
  (
    (select id from public.customers where name = 'W3 Retail Store'),
    (select id from public.products where name = 'W3 Chapathi'),
    5.50,
    true
  ),
  (
    (select id from public.customers where name = 'W3 Retail Store'),
    (select id from public.products where name = 'W3 Appam'),
    4.00,
    false
  );

-- ---------------------------------------------------------------------------
-- 3. Anon restrictions
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.orders), 0::bigint, 'anon cannot read orders');
select is((select count(*) from public.deliveries), 0::bigint, 'anon cannot read deliveries');
select throws_ok($$select count(*) from public.v_order_value$$, '42501', null, 'anon cannot read v_order_value');
select throws_ok($$select count(*) from public.v_daily_order_summary$$, '42501', null, 'anon cannot read v_daily_order_summary');

select throws_ok(
  $$select public.create_order(1, current_date + 1, null, '[]'::jsonb)$$,
  '42501',
  null,
  'anon cannot call create_order'
);

reset role;

-- ---------------------------------------------------------------------------
-- 4. Sales 1 creates orders (price resolution, idempotency, D-02 edit/cancel)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc3', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc3","role":"authenticated"}', true);

-- Direct INSERT is revoked
select throws_ok(
  $$insert into public.orders (customer_id, delivery_date) values ((select id from public.customers where name = 'W3 Retail Store'), current_date + 1)$$,
  '42501',
  null,
  'sales cannot directly insert into orders'
);
select throws_ok(
  $$insert into public.deliveries (driver_id, delivered_on) values ('cccccccc-cccc-cccc-cccc-ccccccccccc3', current_date + 1)$$,
  '42501',
  null,
  'sales cannot directly insert into deliveries'
);

-- Create order 1: active customer_price 5.50 for Chapathi, standard 7.00 for Appam (inactive customer_price ignored)
select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W3 Retail Store'),
      current_date + 1,
      null,
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 100),
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Appam'), 'qty', 50)
      ),
      'Morning drop',
      'd1000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'sales can call create_order'
);

-- Repeated client_request_id is idempotent
select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W3 Retail Store'),
      current_date + 1,
      null,
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 100)
      ),
      'Retry tap',
      'd1000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'create_order with repeated client_request_id succeeds idempotently'
);

select is(
  (select count(*) from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
  1::bigint,
  'repeated client_request_id creates no duplicate order'
);

select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
  'New',
  'new order starts in status New'
);

select is(
  (select unit_price from public.order_items where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid) and product_id = (select id from public.products where name = 'W3 Chapathi')),
  5.50::numeric(12,2),
  'create_order uses active customer_prices'
);

select is(
  (select unit_price from public.order_items where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid) and product_id = (select id from public.products where name = 'W3 Appam')),
  7.00::numeric(12,2),
  'create_order falls back to products.price when customer_price is inactive'
);

select is(
  (select ordered_value from public.v_order_value where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid)),
  900.00::numeric(12,2),
  'v_order_value calculates ordered_value (100*5.50 + 50*7.00 = 900.00)'
);

-- Edit New order
select is(
  (select (public.edit_order(
      (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
      current_date + 1,
      (select id from public.routes where name = 'W3 Route A'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 120),
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Appam'), 'qty', 50)
      ),
      'Updated qty'
    ) ->> 'plan_warning')::boolean),
  false,
  'edit_order on New order returns plan_warning=false when no plan exists'
);

select is(
  (select ordered_value from public.v_order_value where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid)),
  1010.00::numeric(12,2),
  'edit_order updates line qty and v_order_value (120*5.50 + 50*7.00 = 1010.00)'
);

-- Create order 2 (to test multi-order delivery) and order 3 (to test cancel_order)
select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W3 Hotel Grand'),
      current_date + 1,
      (select id from public.routes where name = 'W3 Route A'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 40)
      ),
      'Hotel order',
      'd1000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'sales creates second order'
);

select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W3 Hotel Grand'),
      current_date + 1,
      (select id from public.routes where name = 'W3 Route A'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Appam'), 'qty', 25)
      ),
      'To cancel',
      'd1000000-0000-0000-0000-000000000003'::uuid
    )$$,
  'sales creates third order to cancel'
);

-- v_daily_order_summary aggregates across orders
select is(
  (select total_qty from public.v_daily_order_summary where delivery_date = current_date + 1 and route_name = 'W3 Route A' and product_name = 'W3 Chapathi'),
  160,
  'v_daily_order_summary sums Chapathi qty across orders (120 + 40 = 160)'
);

-- cancel_order rejects blank reason
select throws_ok(
  $$select public.cancel_order((select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000003'::uuid), '   ')$$,
  null,
  null,
  'cancel_order rejects blank reason'
);

-- cancel_order with reason succeeds
select lives_ok(
  $$select public.cancel_order((select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000003'::uuid), 'Customer closed')$$,
  'cancel_order succeeds with mandatory reason'
);

select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000003'::uuid),
  'Cancelled',
  'cancelled order has status Cancelled'
);

select is(
  (select effective_value from public.v_order_value where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000003'::uuid)),
  0.00::numeric(12,2),
  'cancelled order has effective_value = 0.00'
);

select is(
  (select total_qty from public.v_daily_order_summary where delivery_date = current_date + 1 and route_name = 'W3 Route A' and product_name = 'W3 Appam'),
  50,
  'v_daily_order_summary excludes cancelled order (only 50 Appam)'
);

-- Cancelled order cannot be edited or cancelled again
select throws_ok(
  $$select public.edit_order((select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000003'::uuid), current_date + 2, null, '[{"product_id":1,"qty":10}]'::jsonb)$$,
  null,
  null,
  'cancelled order cannot be edited'
);

-- Templates and repeat_order
select lives_ok(
  $$select public.save_order_template(
      'Weekly Retail',
      (select id from public.customers where name = 'W3 Retail Store'),
      (select id from public.routes where name = 'W3 Route A'),
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 30)),
      'Standing'
    )$$,
  'sales can save_order_template'
);

reset role;

-- Owner changes standard Appam price to 9.00 and Retail Store Chapathi price to 6.25
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc1', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc1","role":"authenticated"}', true);

select lives_ok($$select public.change_price((select id from public.products where name = 'W3 Appam'), 9.00)$$, 'owner changes W3 Appam price');
select lives_ok($$select public.set_customer_price((select id from public.customers where name = 'W3 Retail Store'), (select id from public.products where name = 'W3 Chapathi'), 6.25)$$, 'owner changes W3 Retail Store Chapathi price');

reset role;

-- Sales repeats from template and from order, verifying fresh prices and idempotency
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc3', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc3","role":"authenticated"}', true);

select lives_ok(
  $$select public.repeat_order(
      'template',
      (select id from public.order_templates where name = 'Weekly Retail'),
      current_date + 3,
      'd1000000-0000-0000-0000-000000000004'::uuid
    )$$,
  'sales can repeat_order from template'
);

select is(
  (select unit_price from public.order_items where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000004'::uuid)),
  6.25::numeric(12,2),
  'repeat_order from template resolves fresh customer price (6.25)'
);

select lives_ok(
  $$select public.repeat_order(
      'order',
      (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
      current_date + 4,
      'd1000000-0000-0000-0000-000000000005'::uuid
    )$$,
  'sales can repeat_order from order'
);

select is(
  (select unit_price from public.order_items where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000005'::uuid) and product_id = (select id from public.products where name = 'W3 Appam')),
  9.00::numeric(12,2),
  'repeat_order from order resolves fresh standard price (9.00)'
);

-- ---------------------------------------------------------------------------
-- 5. Accountant role restrictions on orders/create_delivery, allowed on confirm_delivery
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc2', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc2","role":"authenticated"}', true);

select is((select count(*) from public.orders), 5::bigint, 'accountant can read all orders');
select throws_ok(
  $$select public.create_order((select id from public.customers limit 1), current_date + 1, null, '[{"product_id":1,"qty":1}]'::jsonb)$$,
  '42501',
  null,
  'accountant cannot call create_order'
);
select throws_ok(
  $$select public.create_delivery(null, 'cccccccc-cccc-cccc-cccc-ccccccccccc3', current_date + 1, array[1]::bigint[])$$,
  '42501',
  null,
  'accountant cannot call create_delivery'
);

-- ---------------------------------------------------------------------------
-- 6. Multi-order Delivery Creation & Confirmation (Sales 1 vs Sales 2 RLS)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc3', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc3","role":"authenticated"}', true);

-- Delivery 1 assigned to Sales 1 covering Order 1 Chapathi + Order 2 Chapathi (spans 2 orders; Order 1 Appam left for Delivery 2!)
select lives_ok(
  $$select public.create_delivery(
      (select id from public.routes where name = 'W3 Route A'),
      'cccccccc-cccc-cccc-cccc-ccccccccccc3'::uuid,
      current_date + 1,
      array[
        (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Chapathi')),
        (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000002'::uuid and oi.product_id = (select id from public.products where name = 'W3 Chapathi'))
      ],
      'd2000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'create_delivery spanning multiple orders succeeds'
);

-- Repeated client_request_id on create_delivery is idempotent
select lives_ok(
  $$select public.create_delivery(
      (select id from public.routes where name = 'W3 Route A'),
      'cccccccc-cccc-cccc-cccc-ccccccccccc3'::uuid,
      current_date + 1,
      array[1]::bigint[],
      'd2000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'create_delivery repeated client_request_id is idempotent'
);

select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
  'Pending',
  'spanned order 1 moves New -> Pending'
);

select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000002'::uuid),
  'Pending',
  'spanned order 2 moves New -> Pending'
);

-- Pending order BEFORE any confirmation is still editable
select lives_ok(
  $$select public.edit_order(
      (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
      current_date + 1,
      (select id from public.routes where name = 'W3 Route A'),
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Chapathi'), 'qty', 100),
        jsonb_build_object('product_id', (select id from public.products where name = 'W3 Appam'), 'qty', 50)
      ),
      'Adjusted before confirm'
    )$$,
  'Pending order is editable before any delivery_item is confirmed'
);

-- Delivery 2 assigned to Sales 2 covering Order 1 Appam (50)
select lives_ok(
  $$select public.create_delivery(
      (select id from public.routes where name = 'W3 Route A'),
      'cccccccc-cccc-cccc-cccc-ccccccccccc4'::uuid,
      current_date + 1,
      array[
        (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Appam'))
      ],
      'd2000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'create_delivery for Sales 2 succeeds'
);

-- Sales 1 sees only their own delivery (1), not Sales 2 delivery
select is((select count(*) from public.deliveries), 1::bigint, 'sales 1 only sees own deliveries');
select is((select count(*) from public.delivery_items), 2::bigint, 'sales 1 only sees own delivery_items');

-- Sales 1 CANNOT confirm Sales 2 delivery (capture delivery 2 id before checking as Sales 1)
reset role;
select set_config(
  'test.delivery2_id',
  (select id::text from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000002'::uuid),
  true
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc3', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc3","role":"authenticated"}', true);

select throws_ok(
  $$select public.confirm_delivery(
      current_setting('test.delivery2_id')::bigint,
      '[{"order_item_id":1,"delivered":10,"returned":0}]'::jsonb
    )$$,
  '42501',
  null,
  'sales 1 cannot confirm sales 2 delivery'
);

-- Over-delivery without over_delivered=true is REJECTED
select throws_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000001'::uuid),
      jsonb_build_array(
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Chapathi')),
          'delivered', 110,
          'returned', 0
        )
      )
    )$$,
  null,
  null,
  'confirm_delivery rejects over-delivery without over_delivered flag'
);

-- Confirm Delivery 1: Order 1 Chapathi over-delivered (110 vs 100) with flag; Order 2 Chapathi delivered=35, returned=5
select lives_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000001'::uuid),
      jsonb_build_array(
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Chapathi')),
          'delivered', 110,
          'returned', 0,
          'over_delivered', true
        ),
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000002'::uuid and oi.product_id = (select id from public.products where name = 'W3 Chapathi')),
          'delivered', 35,
          'returned', 5,
          'reason', 'Unsold at shop'
        )
      ),
      'd3000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'confirm_delivery succeeds with over_delivered=true and partial order confirmation'
);

-- Order 2 (all 1 item confirmed) is now Delivered; Order 1 (Appam still unconfirmed) stays Pending!
select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000002'::uuid),
  'Delivered',
  'order 2 becomes Delivered when all its items are confirmed'
);
select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
  'Pending',
  'order 1 stays Pending while its Appam item is still unconfirmed'
);
select is(
  (select status from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000001'::uuid),
  'Completed',
  'delivery 1 becomes Completed'
);
select is(
  (select qty from public.order_items where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid) and product_id = (select id from public.products where name = 'W3 Chapathi')),
  110,
  'over-delivery raises order_items.qty from 100 to 110'
);

-- Order 1 cannot be edited or cancelled once one line is confirmed!
select throws_ok(
  $$select public.edit_order(
      (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
      current_date + 1,
      null,
      '[{"product_id":1,"qty":110}]'::jsonb
    )$$,
  null,
  null,
  'Pending order cannot be edited once a delivery_item is confirmed'
);
select throws_ok(
  $$select public.cancel_order(
      (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
      'Too late'
    )$$,
  null,
  null,
  'Pending order cannot be cancelled once a delivery_item is confirmed'
);

-- Repeated confirm_delivery is idempotent
select lives_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000001'::uuid),
      '[]'::jsonb,
      'd3000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'confirm_delivery repeat with same client_request_id is idempotent'
);

-- Sales 2 confirms Delivery 2 (Appam non-recyclable return without reason fails, with reason succeeds)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc4', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc4","role":"authenticated"}', true);

select throws_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000002'::uuid),
      jsonb_build_array(
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Appam')),
          'delivered', 40,
          'returned', 10,
          'reason', '   '
        )
      )
    )$$,
  null,
  null,
  'non-recyclable return without reason is rejected'
);

select lives_ok(
  $$select public.confirm_delivery(
      (select id from public.deliveries where client_request_id = 'd2000000-0000-0000-0000-000000000002'::uuid),
      jsonb_build_array(
        jsonb_build_object(
          'order_item_id',
          (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid and oi.product_id = (select id from public.products where name = 'W3 Appam')),
          'delivered', 40,
          'returned', 10,
          'reason', 'Crushed box'
        )
      ),
      'd3000000-0000-0000-0000-000000000002'::uuid
    )$$,
  'sales 2 confirms delivery 2 with non-recyclable return reason'
);

select is(
  (select status from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid),
  'Delivered',
  'order 1 becomes Delivered once final item is confirmed'
);

-- Delivered order cannot be edited or cancelled
select throws_ok(
  $$select public.edit_order((select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid), current_date + 2, null, '[{"product_id":1,"qty":1}]'::jsonb)$$,
  null,
  null,
  'Delivered order cannot be edited'
);
select throws_ok(
  $$select public.cancel_order((select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid), 'Nope')$$,
  null,
  null,
  'Delivered order cannot be cancelled'
);

-- ---------------------------------------------------------------------------
-- 7. Accountant & Owner verify stock movements, effective_value, and activity_log
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc2', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc2","role":"authenticated"}', true);

select is((select count(*) from public.deliveries), 2::bigint, 'accountant sees all deliveries');
select is(
  (select effective_value from public.v_order_value where order_id = (select id from public.orders where client_request_id = 'd1000000-0000-0000-0000-000000000001'::uuid)),
  885.00::numeric(12,2),
  'v_order_value bills delivered qtys (110*5.50 + 40*7.00 = 605 + 280 = 885.00)'
);
select is(
  (select sum(qty)::integer from public.finished_goods_movements where product_id = (select id from public.products where name = 'W3 Chapathi') and type = 'delivery'),
  -145,
  'finished_goods_movements recorded -145 delivery for Chapathi (110 + 35)'
);
select is(
  (select sum(qty)::integer from public.finished_goods_movements where product_id = (select id from public.products where name = 'W3 Appam') and type = 'delivery'),
  -40,
  'finished_goods_movements recorded -40 delivery for Appam'
);
select is(
  (select sum(qty)::integer from public.finished_goods_movements where product_id = (select id from public.products where name = 'W3 Appam') and type = 'wastage'),
  -10,
  'finished_goods_movements recorded -10 wastage for returned non-recyclable Appam'
);
select is(
  (select count(*) from public.finished_goods_movements where product_id = (select id from public.products where name = 'W3 Chapathi') and type = 'recycle'),
  1::bigint,
  'finished_goods_movements recorded recycle movement for returned Chapathi'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-cccc-cccc-ccccccccccc1', true);
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-cccc-cccc-ccccccccccc1","role":"authenticated"}', true);

select ok((select count(*) from public.activity_log where entity = 'orders' and action = 'INSERT') >= 5, 'activity_log recorded order inserts');
select ok((select count(*) from public.activity_log where entity = 'orders' and action = 'UPDATE') >= 3, 'activity_log recorded order updates/status changes');
select ok((select count(*) from public.activity_log where entity = 'order_items' and action = 'UPDATE') >= 1, 'activity_log recorded order_items over-delivery raise');
select ok((select count(*) from public.activity_log where entity = 'deliveries' and action = 'INSERT') >= 2, 'activity_log recorded delivery inserts');
select ok((select count(*) from public.activity_log where entity = 'delivery_items' and action = 'UPDATE') >= 3, 'activity_log recorded delivery_items confirmations');

reset role;

select * from finish();
rollback;
