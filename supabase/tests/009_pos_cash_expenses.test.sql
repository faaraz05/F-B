begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(87);

-- ---------------------------------------------------------------------------
-- 1. Schema, RLS & Seed checks (8)
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.pos_sales'::regclass), 'RLS enabled on pos_sales');
select ok((select relrowsecurity from pg_class where oid = 'public.pos_sale_items'::regclass), 'RLS enabled on pos_sale_items');
select ok((select relrowsecurity from pg_class where oid = 'public.pos_payments'::regclass), 'RLS enabled on pos_payments');
select ok((select relrowsecurity from pg_class where oid = 'public.cash_closings'::regclass), 'RLS enabled on cash_closings');
select ok((select relrowsecurity from pg_class where oid = 'public.expense_categories'::regclass), 'RLS enabled on expense_categories');
select ok((select relrowsecurity from pg_class where oid = 'public.expenses'::regclass), 'RLS enabled on expenses');
select is(
  (select count(*) from public.expense_categories where name in ('Wages', 'Gas', 'Transport', 'Rent')),
  4::bigint,
  'seeded expense categories exist'
);
select ok(to_regclass('public.pos_bill_no_seq') is not null, 'pos_bill_no_seq exists');

-- ---------------------------------------------------------------------------
-- 2. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('a4111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4pos.owner@kairali.test', 'x', now(), now(), now()),
  ('a4222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4pos.accountant@kairali.test', 'x', now(), now(), now()),
  ('a4333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w4pos.sales@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W4POS Owner', 'Owner'),
  ('W4POS Accountant', 'Accountant'),
  ('W4POS Sales', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('a4111111-1111-1111-1111-111111111111', (select id from public.employees where name = 'W4POS Owner'), 'owner', true),
  ('a4222222-2222-2222-2222-222222222222', (select id from public.employees where name = 'W4POS Accountant'), 'accountant', true),
  ('a4333333-3333-3333-3333-333333333333', (select id from public.employees where name = 'W4POS Sales'), 'sales', true);

insert into public.routes (name) values ('W4POS Route');

insert into public.customers (name, type, route_id, credit_limit, opening_bal)
values
  ('W4POS Credit Cust', 'hotel', (select id from public.routes where name = 'W4POS Route'), 500.00, 0.00);

insert into public.products (name, price, recyclable, shelf_life_days)
values
  ('W4POS Chapathi', 10.00, true, 2),
  ('W4POS Appam', 15.00, false, 1);

insert into public.customer_prices (customer_id, product_id, price, active)
values (
  (select id from public.customers where name = 'W4POS Credit Cust'),
  (select id from public.products where name = 'W4POS Chapathi'),
  8.00,
  true
);

-- Seed opening finished goods stock via owner adjust_stock
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a4111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select public.adjust_stock('finished_goods', (select id from public.products where name = 'W4POS Chapathi'), 1000, 'Opening FG stock');
select public.adjust_stock('finished_goods', (select id from public.products where name = 'W4POS Appam'), 500, 'Opening FG stock');

-- Also create one delivered order for v_sales_summary_by_channel comparison
select public.create_order(
  (select id from public.customers where name = 'W4POS Credit Cust'),
  (now() at time zone 'Asia/Kolkata')::date,
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10)),
  'Channel test order',
  'a9000000-0000-0000-0000-000000000001'::uuid
);
select public.create_delivery(
  (select id from public.routes where name = 'W4POS Route'),
  'a4333333-3333-3333-3333-333333333333',
  (now() at time zone 'Asia/Kolkata')::date,
  array(select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'a9000000-0000-0000-0000-000000000001'::uuid),
  'a9000000-0000-0000-0000-000000000002'::uuid
);
select public.confirm_delivery(
  (select id from public.deliveries where client_request_id = 'a9000000-0000-0000-0000-000000000002'::uuid),
  jsonb_build_array(
    jsonb_build_object(
      'order_item_id',
      (select oi.id from public.order_items oi join public.orders o on o.id = oi.order_id where o.client_request_id = 'a9000000-0000-0000-0000-000000000001'::uuid),
      'delivered', 10,
      'returned', 0
    )
  ),
  'a9000000-0000-0000-0000-000000000003'::uuid
);

-- ---------------------------------------------------------------------------
-- 3. Anon restrictions (13)
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select is((select count(*) from public.pos_sales), 0::bigint, 'anon cannot read pos_sales');
select is((select count(*) from public.pos_sale_items), 0::bigint, 'anon cannot read pos_sale_items');
select is((select count(*) from public.pos_payments), 0::bigint, 'anon cannot read pos_payments');
select is((select count(*) from public.cash_closings), 0::bigint, 'anon cannot read cash_closings');
select is((select count(*) from public.expense_categories), 0::bigint, 'anon cannot read expense_categories');
select is((select count(*) from public.expenses), 0::bigint, 'anon cannot read expenses');

select throws_ok($$select count(*) from public.v_day_cash_summary$$, '42501', null, 'anon cannot read v_day_cash_summary');
select throws_ok($$select count(*) from public.v_sales_summary_by_channel$$, '42501', null, 'anon cannot read v_sales_summary_by_channel');

select throws_ok($$select public.create_pos_sale(null, '[]'::jsonb, '[]'::jsonb)$$, '42501', null, 'anon cannot call create_pos_sale');
select throws_ok($$select public.void_pos_sale(1, 'Reason')$$, '42501', null, 'anon cannot call void_pos_sale');
select throws_ok($$select public.close_cash(current_date, 0, 0)$$, '42501', null, 'anon cannot call close_cash');
select throws_ok($$select public.record_expense(1, 100)$$, '42501', null, 'anon cannot call record_expense');
select throws_ok($$select * from public.v_day_cash_summary_for_date(current_date)$$, '42501', null, 'anon cannot call v_day_cash_summary_for_date');

-- ---------------------------------------------------------------------------
-- 4. Sales zero-access restrictions (13)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"a4333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select is((select count(*) from public.pos_sales), 0::bigint, 'sales cannot read pos_sales');
select is((select count(*) from public.pos_sale_items), 0::bigint, 'sales cannot read pos_sale_items');
select is((select count(*) from public.pos_payments), 0::bigint, 'sales cannot read pos_payments');
select is((select count(*) from public.cash_closings), 0::bigint, 'sales cannot read cash_closings');
select is((select count(*) from public.expense_categories), 0::bigint, 'sales cannot read expense_categories');
select is((select count(*) from public.expenses), 0::bigint, 'sales cannot read expenses');
select is((select count(*) from public.v_day_cash_summary), 0::bigint, 'sales cannot read v_day_cash_summary');
select is((select count(*) from public.v_sales_summary_by_channel), 0::bigint, 'sales cannot read v_sales_summary_by_channel');

select throws_ok($$select public.create_pos_sale(null, '[]'::jsonb, '[]'::jsonb)$$, '42501', null, 'sales cannot call create_pos_sale');
select throws_ok($$select public.void_pos_sale(1, 'Reason')$$, '42501', null, 'sales cannot call void_pos_sale');
select throws_ok($$select public.close_cash(current_date, 0, 0)$$, '42501', null, 'sales cannot call close_cash');
select throws_ok($$select public.record_expense(1, 100)$$, '42501', null, 'sales cannot call record_expense');
select throws_ok($$select * from public.v_day_cash_summary_for_date(current_date)$$, '42501', null, 'sales cannot call v_day_cash_summary_for_date');

-- ---------------------------------------------------------------------------
-- 5. Direct write revocations & expense_categories R/W (6)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"a4222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select throws_ok($$insert into public.pos_sales (bill_no, total, pay_status) values ('X', 10, 'paid')$$, '42501', null, 'accountant cannot directly insert pos_sales');
select throws_ok($$insert into public.pos_sale_items (sale_id, product_id, qty, unit_price, line_total) values (1, 1, 1, 10, 10)$$, '42501', null, 'accountant cannot directly insert pos_sale_items');
select throws_ok($$insert into public.pos_payments (sale_id, mode, amount) values (1, 'cash', 10)$$, '42501', null, 'accountant cannot directly insert pos_payments');
select throws_ok($$insert into public.cash_closings (closing_date, opening_float, expected_cash, actual_cash, diff) values (current_date, 0, 0, 0, 0)$$, '42501', null, 'accountant cannot directly insert cash_closings');
select throws_ok($$insert into public.expenses (category_id, amount) values (1, 10)$$, '42501', null, 'accountant cannot directly insert expenses');

select lives_ok(
  $$insert into public.expense_categories (name, active) values ('Packaging', true);
    update public.expense_categories set active = false where name = 'Packaging';$$,
  'accountant can R/W expense_categories'
);

-- ---------------------------------------------------------------------------
-- 6. POS Sales: walk-in, split cash/UPI, linked credit, FG stock, allocation, idempotency (17)
-- ---------------------------------------------------------------------------
-- Walk-in partial rejected
select throws_ok(
  $$select public.create_pos_sale(
      null,
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10)),
      jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 50))
    )$$,
  null,
  null,
  'walk-in POS sale rejects partial payment'
);

-- Walk-in overpayment rejected
select throws_ok(
  $$select public.create_pos_sale(
      null,
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10)),
      jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 150))
    )$$,
  null,
  null,
  'POS sale rejects payment exceeding total'
);

-- Walk-in split cash + UPI full payment succeeds (10 Chapathi @ 10 + 4 Appam @ 15 = 160; 100 cash + 60 UPI)
select lives_ok(
  $$select public.create_pos_sale(
      null,
      jsonb_build_array(
        jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10),
        jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Appam'), 'qty', 4)
      ),
      jsonb_build_array(
        jsonb_build_object('mode', 'cash', 'amount', 100),
        jsonb_build_object('mode', 'UPI', 'amount', 60)
      ),
      'b1000000-0000-0000-0000-000000000001'::uuid
    )$$,
  'walk-in split cash + UPI full payment succeeds'
);
select ok(
  (select bill_no like 'POS-%' and pay_status = 'paid' and credit_amount = 0.00 and total = 160.00 from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid),
  'walk-in POS sale generated bill_no, paid status, and 0 credit'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W4POS Chapathi'),
  980,
  'FG stock for Chapathi reflects 1000 opening - 10 delivered - 10 POS sale = 980'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W4POS Appam'),
  496,
  'FG stock for Appam reflects 500 opening - 4 POS sale = 496'
);

-- Linked customer credit POS sale: 75 Chapathi @ customer_price 8.00 = 600.00; paid 50.00 cash -> credit 550.00
-- Existing order balance = 80.00 (10 * 8.00); 80 + 550 = 630 > 500 credit_limit -> credit_warning = true, not blocked!
select is(
  (
    public.create_pos_sale(
      (select id from public.customers where name = 'W4POS Credit Cust'),
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 75)),
      jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 50)),
      'b1000000-0000-0000-0000-000000000002'::uuid
    ) ->> 'credit_warning'
  )::boolean,
  true,
  'linked POS credit sale triggers credit_warning=true when exceeding credit_limit without blocking'
);
select is(
  (select pay_status from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000002'::uuid),
  'partial',
  'linked POS sale with partial payment has pay_status=partial'
);
select is(
  (select credit_amount from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000002'::uuid),
  550.00::numeric(12,2),
  'linked POS sale records credit_amount = 550.00'
);

-- Verify balance, ledger, and ageing reflect POS credit sale (80 order + 550 POS credit = 630.00)
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4POS Credit Cust'),
  630.00::numeric(12,2),
  'v_customer_balance includes POS credit_amount (80 + 550 = 630.00)'
);
select is(
  (select count(*) from public.v_customer_ledger where customer_id = (select id from public.customers where name = 'W4POS Credit Cust') and entry_type = 'pos_sale'),
  1::bigint,
  'v_customer_ledger includes pos_sale entry'
);
select is(
  (select bucket_0_7 from public.v_customer_ageing where customer_name = 'W4POS Credit Cust'),
  630.00::numeric(12,2),
  'v_customer_ageing includes POS credit sale in 0-7 bucket'
);

-- Pay 250.00 against pos_sale_id via record_payment -> balance becomes 380.00
select lives_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4POS Credit Cust'),
      250.00,
      'UPI',
      (now() at time zone 'Asia/Kolkata')::date,
      'Settle POS credit',
      jsonb_build_array(
        jsonb_build_object(
          'pos_sale_id', (select id from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000002'::uuid),
          'amount', 250.00
        )
      ),
      'b1500000-0000-0000-0000-000000000001'::uuid
    )$$,
  'record_payment allocates against pos_sale_id'
);
select is(
  (select balance from public.v_customer_balance where customer_name = 'W4POS Credit Cust'),
  380.00::numeric(12,2),
  'balance drops to 380.00 after payment allocated to POS credit sale'
);
select throws_ok(
  $$select public.record_payment(
      (select id from public.customers where name = 'W4POS Credit Cust'),
      400.00,
      'UPI',
      (now() at time zone 'Asia/Kolkata')::date,
      null,
      jsonb_build_array(
        jsonb_build_object(
          'pos_sale_id', (select id from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000002'::uuid),
          'amount', 400.00
        )
      )
    )$$,
  null,
  null,
  'record_payment rejects allocation exceeding POS sale remaining credit (300.00)'
);

-- Idempotency on create_pos_sale
select is(
  (
    public.create_pos_sale(
      null,
      jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10)),
      jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 100)),
      'b1000000-0000-0000-0000-000000000001'::uuid
    ) ->> 'sale_id'
  )::bigint,
  (select id from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid),
  'create_pos_sale is idempotent on client_request_id'
);
select is(
  (select count(*) from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid),
  1::bigint,
  'idempotent retry creates no duplicate pos_sales row'
);

-- ---------------------------------------------------------------------------
-- 7. Three Test Days Cash Closing + Sales Handover Timing + Expenses (13)
-- ---------------------------------------------------------------------------
-- Day 1 = today_ist - 2:
--   POS sale: 10 Chapathi @ 10 = 100 cash, 4 Appam @ 15 = 60 UPI -> cash_pos_sales = 100
--   Accountant cash collection on Day 1: 200.00 -> handed_over_cash_collections = 200
--   Expenses on Day 1: 40 cash, 90 UPI -> cash_expenses = 40
--   Opening float = 500, actual_cash = 755 -> expected = 500 + 100 + 200 - 40 = 760.00, diff = -5.00
select public.create_pos_sale(
  null,
  jsonb_build_array(
    jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 10),
    jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Appam'), 'qty', 4)
  ),
  jsonb_build_array(
    jsonb_build_object('mode', 'cash', 'amount', 100),
    jsonb_build_object('mode', 'UPI', 'amount', 60)
  ),
  'b2000000-0000-0000-0000-000000000001'::uuid,
  ((now() at time zone 'Asia/Kolkata')::date - 2)
);
select public.record_payment(
  (select id from public.customers where name = 'W4POS Credit Cust'),
  200.00,
  'cash',
  ((now() at time zone 'Asia/Kolkata')::date - 2),
  'Day 1 counter cash',
  '[]'::jsonb,
  'b2500000-0000-0000-0000-000000000001'::uuid
);
select public.record_expense(
  (select id from public.expense_categories where name = 'Gas'),
  40.00,
  'cash',
  ((now() at time zone 'Asia/Kolkata')::date - 2),
  'Day 1 gas',
  'b3000000-0000-0000-0000-000000000001'::uuid
);
select public.record_expense(
  (select id from public.expense_categories where name = 'Rent'),
  90.00,
  'UPI',
  ((now() at time zone 'Asia/Kolkata')::date - 2),
  'Day 1 UPI rent',
  'b3000000-0000-0000-0000-000000000002'::uuid
);

select is(
  (select expected_cash from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date - 2)),
  260.00::numeric(12,2),
  'Day 1 pre-close summary expected_cash = 0 + 100 + 200 - 40 = 260.00 (UPI ignored)'
);

select lives_ok(
  $$select public.close_cash(((now() at time zone 'Asia/Kolkata')::date - 2), 500.00, 755.00)$$,
  'Day 1 close_cash succeeds'
);
select is(
  (select (expected_cash = 760.00 and diff = -5.00) from public.cash_closings where closing_date = ((now() at time zone 'Asia/Kolkata')::date - 2)),
  true,
  'Day 1 closing stores expected_cash=760.00 and diff=-5.00'
);

-- Day 2 = today_ist - 1:
--   Pre-filled opening_float from Day 1 actual_cash = 755.00
--   Changing float without reason fails; with reason succeeds
--   Sales collects 300 cash on Day 2 (NOT handed over yet -> excluded from Day 2 expected!)
--   POS sale: 15 Appam @ 15 = 225 -> wait: 150 cash (15 Chapathi @ 10 = 150 cash), expense = 50 cash
--   With float=800, actual=900 -> expected = 800 + 150 + 0 - 50 = 900.00, diff = 0.00
select is(
  (select opening_float from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date - 1)),
  755.00::numeric(12,2),
  'Day 2 pre-fills opening_float from Day 1 actual_cash (755.00)'
);

select throws_ok(
  $$select public.close_cash(((now() at time zone 'Asia/Kolkata')::date - 1), 800.00, 800.00, null)$$,
  null,
  null,
  'close_cash rejects changed opening_float without float_change_reason'
);

-- Sales records 300 cash on Day 2 (unhanded)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"a4333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select public.record_payment(
  (select id from public.customers where name = 'W4POS Credit Cust'),
  300.00,
  'cash',
  ((now() at time zone 'Asia/Kolkata')::date - 1),
  'Sales Day 2 cash',
  '[]'::jsonb,
  'b2500000-0000-0000-0000-000000000002'::uuid
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"a4222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select public.create_pos_sale(
  null,
  jsonb_build_array(jsonb_build_object('product_id', (select id from public.products where name = 'W4POS Chapathi'), 'qty', 15)),
  jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 150)),
  'b2000000-0000-0000-0000-000000000002'::uuid,
  ((now() at time zone 'Asia/Kolkata')::date - 1)
);
select public.record_expense(
  (select id from public.expense_categories where name = 'Transport'),
  50.00,
  'cash',
  ((now() at time zone 'Asia/Kolkata')::date - 1),
  'Day 2 transport',
  'b3000000-0000-0000-0000-000000000003'::uuid
);

select is(
  (select handed_over_cash_collections from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date - 1)),
  0.00::numeric(12,2),
  'Day 2 summary excludes unhanded sales cash collection (D-07)'
);

select lives_ok(
  $$select public.close_cash(((now() at time zone 'Asia/Kolkata')::date - 1), 800.00, 900.00, 'Added petty cash')$$,
  'Day 2 close_cash succeeds with float_change_reason'
);
select is(
  (select (expected_cash = 900.00 and diff = 0.00 and float_change_reason = 'Added petty cash') from public.cash_closings where closing_date = ((now() at time zone 'Asia/Kolkata')::date - 1)),
  true,
  'Day 2 closing stores expected_cash=900.00, diff=0.00, and float_change_reason'
);
select throws_ok(
  $$select public.close_cash(((now() at time zone 'Asia/Kolkata')::date - 1), 800.00, 900.00, 'Duplicate')$$,
  null,
  null,
  'close_cash rejects double close on same date'
);

-- Day 3 = today IST:
--   Receive handover of Sales's 300 cash -> enters Day 3 handed_over_cash_collections = 300.00
select public.receive_cash_handover(
  array[(select id from public.payments where client_request_id = 'b2500000-0000-0000-0000-000000000002'::uuid)]
);
select is(
  (select handed_over_cash_collections from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date)),
  300.00::numeric(12,2),
  'Day 3 summary includes sales cash handed over today (300.00)'
);

-- Expense idempotency check
select is(
  public.record_expense(
    (select id from public.expense_categories where name = 'Wages'),
    25.00,
    'cash',
    (now() at time zone 'Asia/Kolkata')::date,
    'Day 3 wages',
    'b3000000-0000-0000-0000-000000000004'::uuid
  ),
  public.record_expense(
    (select id from public.expense_categories where name = 'Wages'),
    25.00,
    'cash',
    (now() at time zone 'Asia/Kolkata')::date,
    'Day 3 wages',
    'b3000000-0000-0000-0000-000000000004'::uuid
  ),
  'record_expense is idempotent on client_request_id'
);

-- ---------------------------------------------------------------------------
-- 8. Void POS Sale & D-05 Closed-Day Immutability (11)
-- ---------------------------------------------------------------------------
-- Blank reason rejected
select throws_ok(
  $$select public.void_pos_sale((select id from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid), '   ')$$,
  null,
  null,
  'void_pos_sale rejects blank reason'
);

-- Accountant voids today's open-day sale (b100...001: 100 cash + 60 UPI; 10 Chapathi + 4 Appam)
select lives_ok(
  $$select public.void_pos_sale((select id from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid), 'Customer returned items')$$,
  'accountant can void today open-day POS sale'
);
select is(
  (select (pay_status = 'void' and voided_on = (now() at time zone 'Asia/Kolkata')::date) from public.pos_sales where client_request_id = 'b1000000-0000-0000-0000-000000000001'::uuid),
  true,
  'voided POS sale sets pay_status=void and voided_on=today IST'
);
select is(
  (select stock_qty from public.v_finished_goods_stock where name = 'W4POS Appam'),
  496,
  'voiding Appam POS sale reverses its 4 units from 492 back to 496'
);

-- Accountant CANNOT void Day 1 closed-day POS sale (b200...001)
select throws_ok(
  $$select public.void_pos_sale((select id from public.pos_sales where client_request_id = 'b2000000-0000-0000-0000-000000000001'::uuid), 'Accountant late void')$$,
  '42501',
  null,
  'accountant cannot void POS sale from closed Day 1'
);

-- Owner CAN void Day 1 closed-day POS sale (b200...001: 100 cash + 60 UPI)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a4111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select lives_ok(
  $$select public.void_pos_sale((select id from public.pos_sales where client_request_id = 'b2000000-0000-0000-0000-000000000001'::uuid), 'Owner approved closed-day void')$$,
  'owner can void closed Day 1 POS sale'
);

-- Day 1 cash_closings row is UNCHANGED!
select is(
  (select (opening_float = 500.00 and expected_cash = 760.00 and actual_cash = 755.00 and diff = -5.00) from public.cash_closings where closing_date = ((now() at time zone 'Asia/Kolkata')::date - 2)),
  true,
  'Day 1 closed cash_closings row remains completely unchanged after owner void (D-05)'
);

-- Day 3 cash_voids_on_date now includes BOTH today voids (100 from b100...001 + 100 from b200...001 = 200.00)!
-- Day 3 summary: opening 900 + cash_pos_sales (100+50=150) + handover (300) - cash_expenses (25) - cash_voids (200) = 1125.00!
select is(
  (select expected_cash from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date)),
  1125.00::numeric(12,2),
  'Day 3 expected_cash reflects void refunds posted on voided_on (900 + 150 + 300 - 25 - 200 = 1125.00)'
);

-- Double void rejected
select throws_ok(
  $$select public.void_pos_sale((select id from public.pos_sales where client_request_id = 'b2000000-0000-0000-0000-000000000001'::uuid), 'Again')$$,
  null,
  null,
  'double void on already-voided POS sale is rejected'
);

-- Direct UPDATE/DELETE on cash_closings blocked even as postgres superuser
reset role;
select throws_ok(
  $$update public.cash_closings set expected_cash = 0 where closing_date = ((now() at time zone 'Asia/Kolkata')::date - 2)$$,
  null,
  null,
  'cash_closings row cannot be updated (D-05 immutability trigger)'
);
select throws_ok(
  $$delete from public.cash_closings where closing_date = ((now() at time zone 'Asia/Kolkata')::date - 2)$$,
  null,
  null,
  'cash_closings row cannot be deleted (D-05 immutability trigger)'
);

-- Close Day 3 and verify all 3 test days in v_day_cash_summary (3 assertions)
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"a4222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select lives_ok(
  $$select public.close_cash((now() at time zone 'Asia/Kolkata')::date, 900.00, 1130.00)$$,
  'Day 3 close_cash succeeds'
);
select is(
  (select diff from public.cash_closings where closing_date = (now() at time zone 'Asia/Kolkata')::date),
  5.00::numeric(12,2),
  'Day 3 closing stores diff = +5.00 (1130.00 - 1125.00)'
);
select is(
  (select count(*) from public.v_day_cash_summary where is_closed = true and summary_date >= ((now() at time zone 'Asia/Kolkata')::date - 2)),
  3::bigint,
  'v_day_cash_summary reports all 3 closed test days'
);

-- ---------------------------------------------------------------------------
-- 9. v_sales_summary_by_channel & activity_log (5)
-- ---------------------------------------------------------------------------
select is(
  (select sum(gross_amount) from public.v_sales_summary_by_channel where channel = 'order' and customer_name = 'W4POS Credit Cust'),
  80.00::numeric(12,2),
  'v_sales_summary_by_channel includes delivered order channel (80.00)'
);
select is(
  (select sum(gross_amount) from public.v_sales_summary_by_channel where channel = 'pos' and sale_date >= ((now() at time zone 'Asia/Kolkata')::date - 2)),
  750.00::numeric(12,2),
  'v_sales_summary_by_channel includes non-void POS sales only (600 + 150 = 750.00; voided sales excluded)'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a4111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"a4111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select ok(
  (select count(*) from public.activity_log where entity = 'pos_sales' and action = 'UPDATE' and changes ? 'original_sale_date') >= 2,
  'activity_log recorded pos_sales voids with original_sale_date'
);
select ok(
  (select count(*) from public.activity_log where entity = 'cash_closings' and action = 'INSERT') >= 3,
  'activity_log recorded cash_closings inserts'
);
select ok(
  (select count(*) from public.activity_log where entity = 'expenses' and action = 'INSERT') >= 4,
  'activity_log recorded expenses inserts'
);

reset role;

select * from finish();
rollback;
