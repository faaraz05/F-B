begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(77);

-- ---------------------------------------------------------------------------
-- 1. Schema & RLS checks (2)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.payments'::regclass), 'RLS enabled on payments');
select ok((select relrowsecurity from pg_class where oid = 'public.payment_allocations'::regclass), 'RLS enabled on payment_allocations');

-- ---------------------------------------------------------------------------
-- 2. Fixtures (users, customers, products, orders & deliveries)
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('e1111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4p.owner@kairali.test', 'x', now(), now(), now()),
  ('e2222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4p.accountant@kairali.test', 'x', now(), now(), now()),
  ('e3333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4p.sales1@kairali.test', 'x', now(), now(), now()),
  ('e4444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4p.sales2@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W4P Owner', 'Owner'),
  ('W4P Accountant', 'Accountant'),
  ('W4P Sales 1', 'Sales'),
  ('W4P Sales 2', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('e1111111-1111-1111-1111-111111111111', (select id from public.employees where name = 'W4P Owner'), 'owner', true),
  ('e2222222-2222-2222-2222-222222222222', (select id from public.employees where name = 'W4P Accountant'), 'accountant', true),
  ('e3333333-3333-3333-3333-333333333333', (select id from public.employees where name = 'W4P Sales 1'), 'sales', true),
  ('e4444444-4444-4444-4444-444444444444', (select id from public.employees where name = 'W4P Sales 2'), 'sales', true);

insert into public.routes (name) values ('W4P Route');

insert into public.customers (name, type, route_id, credit_limit, opening_bal)
values
  ('W4P Cust 1', 'retailer', (select id from public.routes where name = 'W4P Route'), 1000.00, 0.00),
  ('W4P Cust 2', 'hotel', (select id from public.routes where name = 'W4P Route'), 0.00, 0.00),
  ('W4P Cust 3', 'canteen', (select id from public.routes where name = 'W4P Route'), 500.00, 0.00),
  ('W4P Cust 4', 'distributor', (select id from public.routes where name = 'W4P Route'), 1000.00, 0.00),
  ('W4P Cust 5', 'retailer', (select id from public.routes where name = 'W4P Route'), 500.00, 0.00),
  ('W4P Ageing Cust', 'hotel', (select id from public.routes where name = 'W4P Route'), 0.00, 0.00);

insert into public.products (name, price, recyclable, shelf_life_days)
values ('W4P Chapathi', 6.00, true, 2);

-- ---------------------------------------------------------------------------
-- 3. Anon restrictions (14)
-- ---------------------------------------------------------------------------
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.payments), 0::bigint, 'anon cannot read payments');
select is((select count(*) from public.payment_allocations), 0::bigint, 'anon cannot read payment_allocations');
select throws_ok($$select count(*) from public.v_order_payment_status$$, '42501', null, 'anon cannot read v_order_payment_status');
select throws_ok($$select count(*) from public.v_customer_balance$$, '42501', null, 'anon cannot read v_customer_balance');
select throws_ok($$select count(*) from public.v_customer_balance_basic$$, '42501', null, 'anon cannot read v_customer_balance_basic');
select throws_ok($$select count(*) from public.v_customer_ledger$$, '42501', null, 'anon cannot read v_customer_ledger');
select throws_ok($$select count(*) from public.v_customer_ageing$$, '42501', null, 'anon cannot read v_customer_ageing');
select throws_ok($$select count(*) from public.v_credit_report$$, '42501', null, 'anon cannot read v_credit_report');

select throws_ok($$select public.check_credit(1, 0)$$, '42501', null, 'anon cannot call check_credit');
select throws_ok($$select public.record_payment(1, 100, 'cash')$$, '42501', null, 'anon cannot call record_payment');
select throws_ok($$select public.allocate_payment(1, '[]'::jsonb)$$, '42501', null, 'anon cannot call allocate_payment');
select throws_ok($$select public.receive_cash_handover(array[1]::bigint[])$$, '42501', null, 'anon cannot call receive_cash_handover');
select throws_ok($$select public.set_opening_balance(1, 100, 'Init')$$, '42501', null, 'anon cannot call set_opening_balance');
select throws_ok($$select * from public.customer_ageing_as_of(date '2026-12-06')$$, '42501', null, 'anon cannot call customer_ageing_as_of');

reset role;

-- ---------------------------------------------------------------------------
-- 4. Direct write revocations (3)
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e1111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"e1111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select throws_ok(
  $$insert into public.payments (customer_id, amount, mode) values ((select id from public.customers where name = 'W4P Cust 1'), 100, 'cash')$$,
  '42501',
  null,
  'owner cannot directly insert into payments'
);
select throws_ok(
  $$insert into public.payment_allocations (payment_id, order_id, amount) values (1, 1, 10)$$,
  '42501',
  null,
  'owner cannot directly insert into payment_allocations'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"e2222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$update public.payments set amount = 1 where id = 1$$,
  '42501',
  null,
  'accountant cannot directly update payments'
);

-- ---------------------------------------------------------------------------
-- 5. Setup orders & deliveries across the 5 sample customers + ageing customer
-- ---------------------------------------------------------------------------
-- Use owner to create and deliver orders cleanly
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e1111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"e1111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

-- Cust 1: order 100 pcs @ 6 = 600, deliver 80 + return 20 -> effective 480
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 1'),
  date '2026-12-01',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 100)),
  'C1 Order',
  'f1000000-0000-0000-0000-000000000001'::uuid
);
-- Cust 2: 3 orders (Cancelled 600, Pending 300, Delivered 400 -> qty 67? Use qty 50? 50*6=300, 67? No, 100*6=600, 50*6=300, deliver 400? 400 not multiple of 6 -> use 420 = 70*6 or 400? Wait: 6.00/pc -> 600, 300, 420)
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 2'),
  date '2026-12-01',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 100)),
  'C2 Cancelled',
  'f1000000-0000-0000-0000-000000000002'::uuid
);
select public.cancel_order(
  (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000002'::uuid),
  'Cancelled by customer'
);
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 2'),
  date '2026-12-05',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 50)),
  'C2 Pending',
  'f1000000-0000-0000-0000-000000000003'::uuid
);
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 2'),
  date '2026-12-02',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 70)),
  'C2 Delivered',
  'f1000000-0000-0000-0000-000000000004'::uuid
);
-- Cust 3: delivered 120 pcs = 720 (credit_limit = 500)
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 3'),
  date '2026-12-02',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 120)),
  'C3 Delivered',
  'f1000000-0000-0000-0000-000000000005'::uuid
);
-- Cust 4: delivered 60 pcs = 360 (opening_bal will be -200 -> net 160)
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 4'),
  date '2026-12-02',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 60)),
  'C4 Delivered',
  'f1000000-0000-0000-0000-000000000006'::uuid
);
-- Cust 5: delivered 40 pcs = 240
select public.create_order(
  (select id from public.customers where name = 'W4P Cust 5'),
  date '2026-12-02',
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 40)),
  'C5 Delivered',
  'f1000000-0000-0000-0000-000000000007'::uuid
);

-- Ageing Cust: 4 delivered orders on fixed dates (qty 100=600? Wait: 400, 300, 200, 100 -> set customer_price = 1.00 for W4P Ageing Cust so qty=amount!)
select public.set_customer_price(
  (select id from public.customers where name = 'W4P Ageing Cust'),
  (select id from public.products where name = 'W4P Chapathi'),
  1.00,
  true
);
select public.create_order((select id from public.customers where name = 'W4P Ageing Cust'), date '2026-10-20', null, jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 400)), 'Age 30+', 'f1000000-0000-0000-0000-000000000011'::uuid);
select public.create_order((select id from public.customers where name = 'W4P Ageing Cust'), date '2026-11-16', null, jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 300)), 'Age 16-30', 'f1000000-0000-0000-0000-000000000012'::uuid);
select public.create_order((select id from public.customers where name = 'W4P Ageing Cust'), date '2026-11-26', null, jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 200)), 'Age 8-15', 'f1000000-0000-0000-0000-000000000013'::uuid);
select public.create_order((select id from public.customers where name = 'W4P Ageing Cust'), date '2026-12-03', null, jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 100)), 'Age 0-7', 'f1000000-0000-0000-0000-000000000014'::uuid);

-- Deliver C1, C2 Delivered, C3, C4, C5, and Ageing orders
select public.create_delivery(
  (select id from public.routes where name = 'W4P Route'),
  'e3333333-3333-3333-3333-333333333333',
  date '2026-12-02',
  array(
    select oi.id
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.client_request_id in (
      'f1000000-0000-0000-0000-000000000001'::uuid,
      'f1000000-0000-0000-0000-000000000004'::uuid,
      'f1000000-0000-0000-0000-000000000005'::uuid,
      'f1000000-0000-0000-0000-000000000006'::uuid,
      'f1000000-0000-0000-0000-000000000007'::uuid,
      'f1000000-0000-0000-0000-000000000011'::uuid,
      'f1000000-0000-0000-0000-000000000012'::uuid,
      'f1000000-0000-0000-0000-000000000013'::uuid,
      'f1000000-0000-0000-0000-000000000014'::uuid
    )
  ),
  'f2000000-0000-0000-0000-000000000001'::uuid
);

select public.confirm_delivery(
  (select id from public.deliveries where client_request_id = 'f2000000-0000-0000-0000-000000000001'::uuid),
  (
    select jsonb_agg(
      jsonb_build_object(
        'order_item_id', oi.id,
        'delivered', case when o.client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid then 80 else oi.qty end,
        'returned', case when o.client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid then 20 else 0 end,
        'reason', case when o.client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid then 'Unsold return' else null end
      )
    )
    from public.delivery_items di
    join public.order_items oi on oi.id = di.order_item_id
    join public.orders o on o.id = oi.order_id
    where di.delivery_id = (select id from public.deliveries where client_request_id = 'f2000000-0000-0000-0000-000000000001'::uuid)
  ),
  'f2000000-0000-0000-0000-000000000002'::uuid
);

-- ---------------------------------------------------------------------------
-- 6. set_opening_balance tests (4)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"e3333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select throws_ok(
  $$select public.set_opening_balance((select id from public.customers where name = 'W4P Cust 1'), 500, 'Init')$$,
  '42501',
  null,
  'sales cannot call set_opening_balance'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"e2222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok(
  $$select public.set_opening_balance((select id from public.customers where name = 'W4P Cust 1'), 500, '   ')$$,
  null,
  null,
  'set_opening_balance rejects blank reason'
);
select lives_ok(
  $$select public.set_opening_balance((select id from public.customers where name = 'W4P Cust 1'), 500.00, 'Imported opening balance')$$,
  'accountant sets C1 opening_bal = 500.00'
);
select lives_ok(
  $$select public.set_opening_balance((select id from public.customers where name = 'W4P Cust 4'), -200.00, 'Advance deposit')$$,
  'accountant sets C4 opening_bal = -200.00'
);

-- ---------------------------------------------------------------------------
-- 7. Sales restrictions, cash-only record_payment, and RLS isolation (15)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"e3333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select is((select count(*) from public.v_customer_balance), 0::bigint, 'sales cannot read v_customer_balance');
select is((select count(*) from public.v_customer_ledger), 0::bigint, 'sales cannot read v_customer_ledger');
select is((select count(*) from public.v_customer_ageing), 0::bigint, 'sales cannot read v_customer_ageing');
select is((select count(*) from public.v_credit_report), 0::bigint, 'sales cannot read v_credit_report');

select throws_ok($$select * from public.customer_ageing_as_of(date '2026-12-06')$$, '42501', null, 'sales cannot call customer_ageing_as_of');
select throws_ok($$select public.allocate_payment(1, '[{"order_id":1,"amount":10}]'::jsonb)$$, '42501', null, 'sales cannot call allocate_payment');
select throws_ok($$select public.receive_cash_handover(array[1]::bigint[])$$, '42501', null, 'sales cannot call receive_cash_handover');

select ok((select count(*) from public.v_customer_balance_basic) >= 5, 'sales can read v_customer_balance_basic');
select ok((select count(*) from public.v_order_payment_status) >= 5, 'sales can read v_order_payment_status');
select is(
  (public.check_credit((select id from public.customers where name = 'W4P Cust 3'), 0) ->> 'would_exceed')::boolean,
  true,
  'sales can call check_credit and sees over-limit warning'
);

select throws_ok(
  $$select public.record_payment((select id from public.customers where name = 'W4P Cust 1'), 100, 'UPI')$$,
  '42501',
  null,
  'sales cannot record UPI payment'
);
select throws_ok(
  $$select public.record_payment((select id from public.customers where name = 'W4P Cust 1'), 100, 'bank')$$,
  '42501',
  null,
  'sales cannot record bank payment'
);

-- Sales 1 records 300 cash for Cust 1, allocated 200 to Cust 1 order (100 remains on account)
select lives_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4P Cust 1'),
      300.00,
      'cash',
      date '2026-12-03',
      'Field cash C1',
      jsonb_build_array(
        jsonb_build_object(
          'order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid),
          'amount', 200.00
        )
      ),
      'f3000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'sales 1 records cash payment with partial order allocation'
);
select is(
  (select handed_over from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000001'::uuid),
  false,
  'sales cash payment starts with handed_over = false'
);

-- Sales 2 sees 0 of Sales 1 payments & allocations
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e4444444-4444-4444-4444-444444444444', true);
select set_config('request.jwt.claims', '{"sub":"e4444444-4444-4444-4444-444444444444","role":"authenticated"}', true);

select is((select count(*) from public.payments), 0::bigint, 'sales 2 cannot see sales 1 payments');
select is((select count(*) from public.payment_allocations), 0::bigint, 'sales 2 cannot see sales 1 payment_allocations');

-- ---------------------------------------------------------------------------
-- 8. Allocations, order payment status, idempotency, handover (14)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"e2222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

-- Cust 1 order (effective_value 480, allocated 200) should be partial
select is(
  (select payment_status from public.v_order_payment_status where order_id = (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid)),
  'partial',
  'v_order_payment_status shows partial when 200 of 480 allocated'
);
select is(
  (select outstanding from public.v_order_payment_status where order_id = (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid)),
  280.00::numeric(12,2),
  'v_order_payment_status shows outstanding = 280.00'
);

-- Validation rejections
select throws_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4P Cust 1'),
      50.00,
      'UPI',
      date '2026-12-03',
      null,
      jsonb_build_array(jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid), 'amount', 60.00))
    )$$,
  null,
  null,
  'record_payment rejects allocations sum > payment amount'
);
select throws_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4P Cust 1'),
      500.00,
      'UPI',
      date '2026-12-03',
      null,
      jsonb_build_array(jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid), 'amount', 300.00))
    )$$,
  null,
  null,
  'record_payment rejects allocation > order outstanding'
);
select throws_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4P Cust 2'),
      100.00,
      'UPI',
      date '2026-12-03',
      null,
      jsonb_build_array(jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000002'::uuid), 'amount', 50.00))
    )$$,
  null,
  null,
  'record_payment rejects allocation to cancelled order'
);
select throws_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4P Cust 2'),
      100.00,
      'UPI',
      date '2026-12-03',
      null,
      jsonb_build_array(jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid), 'amount', 50.00))
    )$$,
  null,
  null,
  'record_payment rejects allocation to order of different customer'
);

-- Allocate remaining 100 from Sales 1 payment to Cust 1 order -> outstanding becomes 180
select lives_ok(
  $$select public.allocate_payment(
      (select id from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000001'::uuid),
      jsonb_build_array(
        jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000001'::uuid), 'amount', 100.00)
      )
    )$$,
  'allocate_payment allocates remaining 100.00 on-account to Cust 1 order'
);

-- Cust 5 pays 240.00 via UPI allocated in full to Cust 5 order -> order becomes paid
select public.record_payment(
  (select id from public.customers where name = 'W4P Cust 5'),
  240.00,
  'UPI',
  date '2026-12-03',
  'C5-UPI-1',
  jsonb_build_array(
    jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000007'::uuid), 'amount', 240.00)
  ),
  'f3000000-0000-0000-0000-000000000005'::uuid
);
select is(
  (select payment_status from public.v_order_payment_status where order_id = (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000007'::uuid)),
  'paid',
  'v_order_payment_status becomes paid when fully allocated'
);

-- Idempotency check on record_payment
select is(
  public.record_payment(
    (select id from public.customers where name = 'W4P Cust 5'),
    240.00,
    'UPI',
    date '2026-12-03',
    'C5-UPI-1',
    '[]'::jsonb,
    'f3000000-0000-0000-0000-000000000005'::uuid
  ),
  (select id from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000005'::uuid),
  'record_payment is idempotent on client_request_id'
);
select is(
  (select count(*) from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000005'::uuid),
  1::bigint,
  'idempotent retry creates no duplicate payment row'
);

-- Cash handover checks
select throws_ok(
  $$select public.receive_cash_handover(array[(select id from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000005'::uuid)])$$,
  null,
  null,
  'receive_cash_handover rejects non-cash payment'
);
select is(
  public.receive_cash_handover(array[(select id from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000001'::uuid)]),
  1,
  'receive_cash_handover marks 1 sales cash payment as handed_over'
);
select is(
  (select handed_over from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000001'::uuid),
  true,
  'handed_over is true after receive_cash_handover'
);
select is(
  public.receive_cash_handover(array[(select id from public.payments where client_request_id = 'f3000000-0000-0000-0000-000000000001'::uuid)]),
  0,
  'receive_cash_handover is idempotent on already-handed-over payment'
);

-- Sales 1 still sees ONLY their own payment (not Cust 5's payment)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"e3333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select is((select count(*) from public.payments), 1::bigint, 'sales 1 sees only own payment');

-- ---------------------------------------------------------------------------
-- 9. Remaining payments for 5 sample customers + ageing customer, then verify balances & ledger (14)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"e2222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

-- Cust 2 pays 150 (allocated to delivered order 420) + 100 (on account) = 250 -> balance = 420 - 250 = 170
select public.record_payment(
  (select id from public.customers where name = 'W4P Cust 2'),
  150.00,
  'bank',
  date '2026-12-03',
  'NEFT-C2-1',
  jsonb_build_array(jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000004'::uuid), 'amount', 150.00)),
  'f3000000-0000-0000-0000-000000000002'::uuid
);
select public.record_payment(
  (select id from public.customers where name = 'W4P Cust 2'),
  100.00,
  'cash',
  date '2026-12-04',
  'CASH-C2-2',
  '[]'::jsonb,
  'f3000000-0000-0000-0000-000000000003'::uuid
);

-- Cust 3 pays 120 -> balance = 720 - 120 = 600 (> credit_limit 500)
select public.record_payment(
  (select id from public.customers where name = 'W4P Cust 3'),
  120.00,
  'cash',
  date '2026-12-03',
  'CASH-C3-1',
  '[]'::jsonb,
  'f3000000-0000-0000-0000-000000000004'::uuid
);

-- Verify 5 sample customers against manual balance calculations
-- C1: 500 (opening) + 480 (80 delivered @ 6; 20 returned NOT subtracted twice) - 300 = 680.00
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4P Cust 1'),
  680.00::numeric(12,2),
  'Cust 1 balance matches manual calculation (500 + 480 - 300 = 680.00; return not subtracted twice)'
);
select is(
  (select balance from public.v_customer_balance_basic where customer_name = 'W4P Cust 1'),
  680.00::numeric(12,2),
  'v_customer_balance_basic matches v_customer_balance for Cust 1'
);

-- C2: 0 + 420 (Delivered; Cancelled 600 and Pending 300 excluded) - 250 = 170.00
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4P Cust 2'),
  170.00::numeric(12,2),
  'Cust 2 balance matches manual calculation (420 - 250 = 170.00)'
);

-- C3: 0 + 720 - 120 = 600.00 > 500.00 credit_limit
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4P Cust 3'),
  600.00::numeric(12,2),
  'Cust 3 balance matches manual calculation (720 - 120 = 600.00)'
);
select is(
  (select over_limit_by from public.v_credit_report where customer_name = 'W4P Cust 3'),
  100.00::numeric(12,2),
  'v_credit_report shows Cust 3 over_limit_by = 100.00'
);
select is(
  (select count(*) from public.v_credit_report where customer_name in ('W4P Cust 1', 'W4P Cust 2', 'W4P Cust 4', 'W4P Cust 5')),
  0::bigint,
  'v_credit_report excludes customers within limit or with limit=0'
);

-- C4: -200 (opening) + 360 - 0 = 160.00
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4P Cust 4'),
  160.00::numeric(12,2),
  'Cust 4 balance matches manual calculation (-200 + 360 = 160.00)'
);

-- C5: 0 + 240 - 240 = 0.00
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4P Cust 5'),
  0.00::numeric(12,2),
  'Cust 5 balance matches manual calculation (240 - 240 = 0.00)'
);

-- Verify v_customer_ledger running balance & cancelled exclusion
select is(
  (select running_balance from public.v_customer_ledger where customer_id = (select id from public.customers where name = 'W4P Cust 1') order by entry_date desc, sort_order desc, entry_id desc limit 1),
  680.00::numeric(12,2),
  'v_customer_ledger ending running_balance for Cust 1 = 680.00'
);
select is(
  (select running_balance from public.v_customer_ledger where customer_id = (select id from public.customers where name = 'W4P Cust 4') order by entry_date desc, sort_order desc, entry_id desc limit 1),
  160.00::numeric(12,2),
  'v_customer_ledger ending running_balance for Cust 4 = 160.00'
);
select is(
  (select running_balance from public.v_customer_ledger where customer_id = (select id from public.customers where name = 'W4P Cust 5') order by entry_date desc, sort_order desc, entry_id desc limit 1),
  0.00::numeric(12,2),
  'v_customer_ledger ending running_balance for Cust 5 = 0.00'
);
select is(
  (select count(*) from public.v_customer_ledger where customer_id = (select id from public.customers where name = 'W4P Cust 2') and entry_type = 'order' and entry_id = (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000002'::uuid)),
  0::bigint,
  'v_customer_ledger excludes cancelled orders'
);

-- check_credit warns without blocking create_order for over-limit Cust 3
select is(
  (public.check_credit((select id from public.customers where name = 'W4P Cust 3'), 60.00) ->> 'would_exceed')::boolean,
  true,
  'check_credit returns would_exceed=true for Cust 3'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e3333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"e3333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select lives_ok(
  $$select public.create_order(
      (select id from public.customers where name = 'W4P Cust 3'),
      date '2026-12-06',
      null,
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4P Chapathi'), 'qty', 10)),
      'Over limit order allowed',
      'f1000000-0000-0000-0000-000000000099'::uuid
    )$$,
  'credit limit warning never blocks create_order'
);

-- ---------------------------------------------------------------------------
-- 10. Fixed-date ageing buckets via customer_ageing_as_of('2026-12-06') (5)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e2222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"e2222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

-- Allocated 50 to Order C (2026-11-26, 10 days -> 8-15 bucket becomes 150)
select public.record_payment(
  (select id from public.customers where name = 'W4P Ageing Cust'),
  50.00,
  'UPI',
  date '2026-12-01',
  'AGE-ALLOC',
  jsonb_build_array(
    jsonb_build_object('order_id', (select id from public.orders where client_request_id = 'f1000000-0000-0000-0000-000000000013'::uuid), 'amount', 50.00)
  ),
  'f3000000-0000-0000-0000-000000000011'::uuid
);
-- Unallocated 500 -> FIFO clears 400 (2026-10-20, 47 days -> 30+ becomes 0) + 100 of 300 (2026-11-16, 20 days -> 16-30 becomes 200)
select public.record_payment(
  (select id from public.customers where name = 'W4P Ageing Cust'),
  500.00,
  'cash',
  date '2026-12-04',
  'AGE-FIFO',
  '[]'::jsonb,
  'f3000000-0000-0000-0000-000000000012'::uuid
);

select is(
  (select bucket_0_7 from public.customer_ageing_as_of(date '2026-12-06') where customer_name = 'W4P Ageing Cust'),
  100.00::numeric(12,2),
  'ageing bucket 0-7 = 100.00'
);
select is(
  (select bucket_8_15 from public.customer_ageing_as_of(date '2026-12-06') where customer_name = 'W4P Ageing Cust'),
  150.00::numeric(12,2),
  'ageing bucket 8-15 = 150.00 (200 - 50 allocated)'
);
select is(
  (select bucket_16_30 from public.customer_ageing_as_of(date '2026-12-06') where customer_name = 'W4P Ageing Cust'),
  200.00::numeric(12,2),
  'ageing bucket 16-30 = 200.00 (300 - 100 FIFO overflow)'
);
select is(
  (select bucket_30_plus from public.customer_ageing_as_of(date '2026-12-06') where customer_name = 'W4P Ageing Cust'),
  0.00::numeric(12,2),
  'ageing bucket 30+ = 0.00 (400 cleared by FIFO)'
);
select is(
  (select total_outstanding from public.customer_ageing_as_of(date '2026-12-06') where customer_name = 'W4P Ageing Cust'),
  450.00::numeric(12,2),
  'ageing total_outstanding = 450.00'
);

-- ---------------------------------------------------------------------------
-- 11. Activity log checks (4)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e1111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"e1111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select ok((select count(*) from public.activity_log where entity = 'payments' and action = 'INSERT') >= 7, 'activity_log recorded payment inserts');
select ok((select count(*) from public.activity_log where entity = 'payments' and action = 'UPDATE') >= 1, 'activity_log recorded payment handover update');
select ok((select count(*) from public.activity_log where entity = 'payment_allocations' and action = 'INSERT') >= 5, 'activity_log recorded payment_allocations inserts');
select ok((select count(*) from public.activity_log where entity = 'customers' and action = 'UPDATE' and changes ? 'reason') >= 2, 'activity_log recorded set_opening_balance with reason');

reset role;

select * from finish();
rollback;
