begin;

create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public, auth, app;

select plan(59);

-- ---------------------------------------------------------------------------
-- 1. Index checks (12)
-- ---------------------------------------------------------------------------
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'orders' and indexname = 'idx_orders_delivery_date_status'), 'index idx_orders_delivery_date_status exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'orders' and indexname = 'idx_orders_customer_id_delivery_date'), 'index idx_orders_customer_id_delivery_date exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'delivery_items' and indexname = 'idx_delivery_items_confirmed_at'), 'index idx_delivery_items_confirmed_at exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'delivery_items' and indexname = 'idx_delivery_items_delivery_id'), 'index idx_delivery_items_delivery_id exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'pos_sales' and indexname = 'idx_pos_sales_sale_date_pay_status'), 'index idx_pos_sales_sale_date_pay_status exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'pos_sales' and indexname = 'idx_pos_sales_voided_on'), 'index idx_pos_sales_voided_on exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'payments' and indexname = 'idx_payments_paid_on_customer_id'), 'index idx_payments_paid_on_customer_id exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'payments' and indexname = 'idx_payments_handed_over_received_by'), 'index idx_payments_handed_over_received_by exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'raw_material_movements' and indexname = 'idx_rm_movements_created_at_type'), 'index idx_rm_movements_created_at_type exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'finished_goods_movements' and indexname = 'idx_fg_movements_created_at_type'), 'index idx_fg_movements_created_at_type exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'purchases' and indexname = 'idx_purchases_purchase_date'), 'index idx_purchases_purchase_date exists');
select ok(exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'expenses' and indexname = 'idx_expenses_spent_on_category_id'), 'index idx_expenses_spent_on_category_id exists');

-- ---------------------------------------------------------------------------
-- 2. Fixtures
-- ---------------------------------------------------------------------------
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('b5111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5d.owner@kairali.test', 'x', now(), now(), now()),
  ('b5222222-2222-2222-2222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5d.accountant@kairali.test', 'x', now(), now(), now()),
  ('b5333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'w5d.sales@kairali.test', 'x', now(), now(), now());

insert into public.employees (name, job_title)
values
  ('W5D Owner', 'Owner'),
  ('W5D Accountant', 'Accountant'),
  ('W5D Sales', 'Sales');

insert into public.profiles (user_id, employee_id, role, active)
values
  ('b5111111-1111-1111-1111-111111111111', (select id from public.employees where name = 'W5D Owner'), 'owner', true),
  ('b5222222-2222-2222-2222-222222222222', (select id from public.employees where name = 'W5D Accountant'), 'accountant', true),
  ('b5333333-3333-3333-3333-333333333333', (select id from public.employees where name = 'W5D Sales'), 'sales', true);

insert into public.routes (name) values ('W5D North'), ('W5D South');

insert into public.customers (name, type, route_id, credit_limit, opening_bal)
values
  ('W5D Cust A', 'hotel', (select id from public.routes where name = 'W5D North'), 500.00, 100.00),
  ('W5D Cust B', 'retailer', (select id from public.routes where name = 'W5D South'), 2000.00, 0.00),
  ('W5D Cust C', 'canteen', (select id from public.routes where name = 'W5D North'), 0.00, 0.00);

insert into public.products (name, price, recyclable, shelf_life_days)
values
  ('W5D Chapathi', 10.00, true, 2),
  ('W5D Appam', 15.00, false, 1);

insert into public.raw_materials (name, unit, reorder_level)
values ('W5D Atta', 'kg', 20.000);

insert into public.suppliers (name, phone)
values ('W5D Mill', '9000090001');

insert into public.recipes (product_id, notes)
values
  ((select id from public.products where name = 'W5D Chapathi'), 'W5D Chapathi recipe'),
  ((select id from public.products where name = 'W5D Appam'), 'W5D Appam recipe');

insert into public.recipe_items (recipe_id, material_id, qty_per_100_pieces)
values
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W5D Chapathi')),
    (select id from public.raw_materials where name = 'W5D Atta'),
    2.000
  ),
  (
    (select id from public.recipes where product_id = (select id from public.products where name = 'W5D Appam')),
    (select id from public.raw_materials where name = 'W5D Atta'),
    2.000
  );

-- Seed business data as Owner
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"b5111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

do $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_day_prev date := (now() at time zone 'Asia/Kolkata')::date - 2;
  v_day_old date := (now() at time zone 'Asia/Kolkata')::date - 20;
  v_day_closed date := (now() at time zone 'Asia/Kolkata')::date - 3;
  v_cust_a bigint := (select id from public.customers where name = 'W5D Cust A');
  v_cust_b bigint := (select id from public.customers where name = 'W5D Cust B');
  v_cust_c bigint := (select id from public.customers where name = 'W5D Cust C');
  v_chapathi bigint := (select id from public.products where name = 'W5D Chapathi');
  v_appam bigint := (select id from public.products where name = 'W5D Appam');
  v_atta bigint := (select id from public.raw_materials where name = 'W5D Atta');
  v_supp bigint := (select id from public.suppliers where name = 'W5D Mill');
  v_north bigint := (select id from public.routes where name = 'W5D North');
  v_south bigint := (select id from public.routes where name = 'W5D South');
  v_o1 bigint;
  v_o2 bigint;
  v_o3 bigint;
  v_o4 bigint;
  v_d1 bigint;
  v_d2 bigint;
  v_d3 bigint;
  v_pos3 jsonb;
begin
  -- Purchase: 100 kg Atta @ 50.00 = 5000.00 on v_day_prev
  perform public.create_purchase(
    v_supp,
    'W5D-PU-1',
    v_day_prev,
    jsonb_build_array(jsonb_build_object('material_id', v_atta, 'qty', 100, 'rate', 50.00)),
    'W5D Purchase'
  );

  -- Production: 200 Chapathi (wastage 10) on v_day_prev; 100 Appam on v_today
  perform public.record_batch(v_chapathi, v_day_prev, 200, 10, 'Burnt edge');
  perform public.record_batch(v_appam, v_today, 100, 0, null);

  -- Earlier closed cash day (v_day_closed)
  perform public.close_cash(v_day_closed, 500.00, 500.00, null);

  -- Order 1 (v_day_old): Cust A, 40 Chapathi -> delivered 40 (400.00)
  v_o1 := public.create_order(v_cust_a, v_day_old, v_north, jsonb_build_array(jsonb_build_object('product_id', v_chapathi, 'qty', 40)), 'Old order');
  v_d1 := public.create_delivery(v_north, 'b5333333-3333-3333-3333-333333333333', v_day_old, array(select id from public.order_items where order_id = v_o1));
  perform public.confirm_delivery(v_d1, jsonb_build_array(jsonb_build_object('order_item_id', (select id from public.order_items where order_id = v_o1), 'delivered', 40, 'returned', 0)));

  -- Order 2 (v_day_prev): Cust A, 50 Chapathi -> delivered 30, returned 10 (effective 300.00; recycle loss 2.50)
  v_o2 := public.create_order(v_cust_a, v_day_prev, v_north, jsonb_build_array(jsonb_build_object('product_id', v_chapathi, 'qty', 50)), 'Prev order');
  v_d2 := public.create_delivery(v_north, 'b5333333-3333-3333-3333-333333333333', v_day_prev, array(select id from public.order_items where order_id = v_o2));
  perform public.confirm_delivery(v_d2, jsonb_build_array(jsonb_build_object('order_item_id', (select id from public.order_items where order_id = v_o2), 'delivered', 30, 'returned', 10, 'reason', 'Unsold')));

  -- Order 3 (v_today): Cust B, 20 Appam -> delivered 20 (300.00)
  v_o3 := public.create_order(v_cust_b, v_today, v_south, jsonb_build_array(jsonb_build_object('product_id', v_appam, 'qty', 20)), 'Today order');
  v_d3 := public.create_delivery(v_south, 'b5333333-3333-3333-3333-333333333333', v_today, array(select id from public.order_items where order_id = v_o3));
  perform public.confirm_delivery(v_d3, jsonb_build_array(jsonb_build_object('order_item_id', (select id from public.order_items where order_id = v_o3), 'delivered', 20, 'returned', 0)));

  -- Order 4 (Cancelled) & Order 5 (New) on v_today (excluded from delivered sales)
  v_o4 := public.create_order(v_cust_c, v_today, v_north, jsonb_build_array(jsonb_build_object('product_id', v_appam, 'qty', 10)), 'Cancel order');
  perform public.cancel_order(v_o4, 'Customer closed');
  perform public.create_order(v_cust_c, v_today, v_north, jsonb_build_array(jsonb_build_object('product_id', v_appam, 'qty', 10)), 'New order');

  -- POS 1 (v_day_prev, walk-in): 4 Appam = 60.00 cash
  perform public.create_pos_sale(
    null,
    jsonb_build_array(jsonb_build_object('product_id', v_appam, 'qty', 4)),
    jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 60.00)),
    null,
    v_day_prev
  );

  -- POS 2 (v_today, Cust B): 10 Chapathi = 100.00 (40 UPI, 60 credit)
  perform public.create_pos_sale(
    v_cust_b,
    jsonb_build_array(jsonb_build_object('product_id', v_chapathi, 'qty', 10)),
    jsonb_build_array(jsonb_build_object('mode', 'UPI', 'amount', 40.00)),
    null,
    v_today
  );

  -- POS 3 (v_today, walk-in, voided): 2 Appam = 30.00 cash
  v_pos3 := public.create_pos_sale(
    null,
    jsonb_build_array(jsonb_build_object('product_id', v_appam, 'qty', 2)),
    jsonb_build_array(jsonb_build_object('mode', 'cash', 'amount', 30.00)),
    null,
    v_today
  );
  perform public.void_pos_sale((v_pos3 ->> 'sale_id')::bigint, 'Test void');

  -- Payment 1 (v_day_prev, Cust A, bank, handed over = true): 150.00
  perform public.record_payment(v_cust_a, 150.00, 'bank', v_day_prev, 'NEFT-W5D');

  -- Expenses: 200 cash on v_day_prev, 350 UPI on v_today
  perform public.record_expense((select id from public.expense_categories where name = 'Gas'), 200.00, 'cash', v_day_prev, 'Cylinder');
  perform public.record_expense((select id from public.expense_categories where name = 'Wages'), 350.00, 'UPI', v_today, 'Helper wage');
end
$$;

-- Payment 2 (v_today, Cust B, cash by Sales -> handed_over = false): 100.00
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"b5333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select public.record_payment(
  (select id from public.customers where name = 'W5D Cust B'),
  100.00,
  'cash',
  (now() at time zone 'Asia/Kolkata')::date,
  'Field cash'
);

-- ---------------------------------------------------------------------------
-- 3. Role Enforcement: anon & sales refused (6)
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select throws_ok($$select public.dashboard_summary(current_date - 2, current_date)$$, '42501', null, 'anon cannot call dashboard_summary');
select throws_ok($$select * from public.report_customer_credit(null)$$, '42501', null, 'anon cannot call report_customer_credit');
select throws_ok($$select * from public.report_sales_summary(current_date - 2, current_date, 'customer')$$, '42501', null, 'anon cannot call report_sales_summary');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5333333-3333-3333-3333-333333333333', true);
select set_config('request.jwt.claims', '{"sub":"b5333333-3333-3333-3333-333333333333","role":"authenticated"}', true);

select throws_ok($$select public.dashboard_summary(current_date - 2, current_date)$$, '42501', null, 'sales cannot call dashboard_summary');
select throws_ok($$select * from public.report_customer_credit(null)$$, '42501', null, 'sales cannot call report_customer_credit');
select throws_ok($$select * from public.report_sales_summary(current_date - 2, current_date, 'customer')$$, '42501', null, 'sales cannot call report_sales_summary');

-- ---------------------------------------------------------------------------
-- 4. Accountant access & dashboard_summary assertions (23)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5222222-2222-2222-2222-222222222222', true);
select set_config('request.jwt.claims', '{"sub":"b5222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

select lives_ok(
  $$select public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date)$$,
  'accountant can call dashboard_summary'
);

-- Sales totals
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'customer_sales')::numeric(12,2),
  600.00::numeric(12,2),
  'dashboard_summary customer_sales = 600.00 (delivered effective_value in range)'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'counter_sales')::numeric(12,2),
  160.00::numeric(12,2),
  'dashboard_summary counter_sales = 160.00 (excludes voided POS)'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'total_sales')::numeric(12,2),
  760.00::numeric(12,2),
  'dashboard_summary total_sales = 760.00'
);
select is(
  jsonb_array_length(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'sales_trend'),
  3,
  'dashboard_summary sales_trend covers 3 days in range'
);

-- Collections by mode
select is(
  (
    select (elem ->> 'amount')::numeric(12,2)
    from jsonb_array_elements(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'collections_by_mode') elem
    where elem ->> 'mode' = 'cash'
  ),
  160.00::numeric(12,2),
  'collections_by_mode cash = 160.00 (100 payment + 60 POS, void excluded)'
);
select is(
  (
    select (elem ->> 'amount')::numeric(12,2)
    from jsonb_array_elements(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'collections_by_mode') elem
    where elem ->> 'mode' = 'UPI'
  ),
  40.00::numeric(12,2),
  'collections_by_mode UPI = 40.00'
);
select is(
  (
    select (elem ->> 'amount')::numeric(12,2)
    from jsonb_array_elements(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'collections_by_mode') elem
    where elem ->> 'mode' = 'bank'
  ),
  150.00::numeric(12,2),
  'collections_by_mode bank = 150.00'
);

-- Outstanding & Ageing match views
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'total_outstanding')::numeric(12,2),
  (select round(coalesce(sum(greatest(balance, 0)), 0), 2)::numeric(12,2) from public.v_customer_balance),
  'dashboard_summary total_outstanding matches v_customer_balance'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'ageing' ->> 'total_outstanding')::numeric(12,2),
  (select round(coalesce(sum(total_outstanding), 0), 2)::numeric(12,2) from public.v_customer_ageing),
  'dashboard_summary ageing total matches v_customer_ageing'
);

-- Purchase cost & expenses
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'raw_material_purchase_cost')::numeric(12,2),
  5000.00::numeric(12,2),
  'dashboard_summary raw_material_purchase_cost = 5000.00'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) ->> 'expenses_total')::numeric(12,2),
  550.00::numeric(12,2),
  'dashboard_summary expenses_total = 550.00'
);

-- Wastage & damaged
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'wastage_and_damaged' ->> 'total_qty')::numeric(12,3),
  12.500::numeric(12,3),
  'dashboard_summary wastage_and_damaged total_qty = 12.500 (10 wastage + 2.5 recycle loss)'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'wastage_and_damaged' ->> 'total_value')::numeric(12,2),
  12.50::numeric(12,2),
  'dashboard_summary wastage_and_damaged total_value = 12.50'
);

-- Gross margin by product (W5D Chapathi: price 10.00, cost 1.00, margin 9.00, pct 90.00)
select is(
  (
    select (elem ->> 'margin_per_piece')::numeric(12,4)
    from jsonb_array_elements(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'gross_margin_by_product') elem
    where elem ->> 'product_name' = 'W5D Chapathi'
  ),
  9.0000::numeric(12,4),
  'gross_margin_by_product computes margin_per_piece from v_product_cost'
);
select is(
  (
    select (elem ->> 'margin_pct')::numeric(12,2)
    from jsonb_array_elements(public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'gross_margin_by_product') elem
    where elem ->> 'product_name' = 'W5D Chapathi'
  ),
  90.00::numeric(12,2),
  'gross_margin_by_product computes margin_pct = 90.00'
);

-- Day cash position & latest closing
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'day_cash_position' ->> 'expected_cash')::numeric(12,2),
  (select expected_cash from public.v_day_cash_summary_for_date((now() at time zone 'Asia/Kolkata')::date)),
  'day_cash_position expected_cash matches v_day_cash_summary_for_date'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'day_cash_position' -> 'latest_closing' ->> 'actual_cash')::numeric(12,2),
  500.00::numeric(12,2),
  'day_cash_position includes latest_closing from cash_closings'
);

-- Top customers by sales & dues
select is(
  public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'top_customers_by_sales' -> 0 ->> 'customer_name',
  'W5D Cust B',
  'top_customers_by_sales ranks Cust B (300 order + 100 POS = 400) first'
);
select is(
  public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'top_customers_by_dues' -> 0 ->> 'customer_name',
  'W5D Cust A',
  'top_customers_by_dues ranks Cust A (650.00 due) first'
);

-- Reminders before closing stock/cash
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' ->> 'unclosed_day_stock')::boolean,
  true,
  'reminders.unclosed_day_stock is true when recyclable FG stock > 0 without close'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' -> 'unreceived_staff_cash' ->> 'amount')::numeric(12,2),
  100.00::numeric(12,2),
  'reminders.unreceived_staff_cash amount = 100.00'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' ->> 'over_credit_limit_count')::integer,
  1,
  'reminders.over_credit_limit_count = 1'
);

-- P&L summary & reminder clearing (4)
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'pnl_summary' ->> 'indicative')::boolean,
  true,
  'pnl_summary indicative = true'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'pnl_summary' ->> 'indicative_profit')::numeric(12,2),
  (-4802.50)::numeric(12,2),
  'pnl_summary indicative_profit = 760 - 5000 - 550 - 12.50 = -4802.50'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' -> 'unclosed_past_cash_days' ->> 'count')::integer,
  1,
  'reminders.unclosed_past_cash_days count = 1 before closing v_day_prev'
);

-- Close past cash day and recyclable stock, verify reminders clear
select public.close_cash((now() at time zone 'Asia/Kolkata')::date - 2, 500.00, 360.00, null);
select public.recycle_stock(
  (select id from public.products where name = 'W5D Chapathi'),
  (select stock_qty from public.v_finished_goods_stock where name = 'W5D Chapathi'),
  25.00,
  (now() at time zone 'Asia/Kolkata')::date,
  'closing_stock'
);

select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' ->> 'unclosed_day_stock')::boolean,
  false,
  'reminders.unclosed_day_stock clears after closing stock recycle'
);
select is(
  (public.dashboard_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date) -> 'reminders' -> 'unclosed_past_cash_days' ->> 'count')::integer,
  0,
  'reminders.unclosed_past_cash_days clears after close_cash'
);

-- ---------------------------------------------------------------------------
-- 5. report_customer_credit assertions (5)
-- ---------------------------------------------------------------------------
select is(
  (select outstanding from public.report_customer_credit(null) where customer_name = 'W5D Cust A'),
  650.00::numeric(12,2),
  'report_customer_credit(null) Cust A outstanding = 650.00'
);
select is(
  (select over_limit from public.report_customer_credit(null) where customer_name = 'W5D Cust A'),
  true,
  'report_customer_credit(null) Cust A over_limit = true'
);
select is(
  (select bucket_16_30 from public.report_customer_credit(null) where customer_name = 'W5D Cust A'),
  (select bucket_16_30 from public.v_customer_ageing where customer_name = 'W5D Cust A'),
  'report_customer_credit(null) matches v_customer_ageing buckets'
);
select is(
  (select outstanding from public.report_customer_credit((now() at time zone 'Asia/Kolkata')::date - 20) where customer_name = 'W5D Cust A'),
  500.00::numeric(12,2),
  'report_customer_credit(as_of) respects historical date'
);
select is(
  (select paid from public.report_customer_credit((now() at time zone 'Asia/Kolkata')::date - 20) where customer_name = 'W5D Cust A'),
  0.00::numeric(12,2),
  'report_customer_credit(as_of) excludes later payments'
);

-- ---------------------------------------------------------------------------
-- 6. report_sales_summary assertions (7)
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select * from public.report_sales_summary(current_date - 2, current_date, 'invalid')$$,
  null,
  null,
  'report_sales_summary rejects invalid group_by'
);
select throws_ok(
  $$select * from public.report_sales_summary(current_date, current_date - 2, 'customer')$$,
  null,
  null,
  'report_sales_summary rejects from_date > to_date'
);
select is(
  (select total_sales from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'customer') where group_label = 'W5D Cust B'),
  400.00::numeric(12,2),
  'report_sales_summary customer grouping includes order + POS for Cust B'
);
select is(
  (select pos_sales from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'customer') where group_key = 'walk-in'),
  60.00::numeric(12,2),
  'report_sales_summary customer grouping includes Walk-in POS sales'
);
select is(
  (select total_qty from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'product') where group_label = 'W5D Chapathi'),
  40,
  'report_sales_summary product grouping sums order_qty + pos_qty'
);
select is(
  (select total_sales from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'route') where group_label = 'W5D South'),
  400.00::numeric(12,2),
  'report_sales_summary route grouping attributes customer POS to customer route'
);
select is(
  (select round(sum(total_sales), 2)::numeric(12,2) from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'channel')),
  760.00::numeric(12,2),
  'report_sales_summary channel grouping total equals dashboard total_sales'
);

-- Owner can also call report_sales_summary (1)
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b5111111-1111-1111-1111-111111111111', true);
select set_config('request.jwt.claims', '{"sub":"b5111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

select lives_ok(
  $$select * from public.report_sales_summary((now() at time zone 'Asia/Kolkata')::date - 2, (now() at time zone 'Asia/Kolkata')::date, 'channel')$$,
  'owner can call report_sales_summary'
);

select * from finish();
rollback;
