-- LOCAL BENCHMARK ONLY.
-- Do NOT run this seed file against staging or production databases.
-- Requires supabase/seed.sql (users, profiles, starting 5 products) and migrations 001..011.
-- Generates ~2 years (730 days) of realistic operational data:
--   - 60 customers across 6 routes
--   - 8 products with recipes
--   - 25 raw materials and 6 suppliers
--   - ~2,190 purchases, ~5,840 production batches, ~729 recycle entries
--   - ~36,500 orders + ~91,250 order_items + deliveries
--   - ~40,150 POS sales + ~60,225 pos_sale_items + pos_payments
--   - ~18,250 customer payments + allocations
--   - ~5,840 expenses + ~728 cash closings

begin;

do $$
declare
  v_owner_id uuid;
  v_accountant_id uuid;
  v_sales_id uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_start_date date := ((now() at time zone 'Asia/Kolkata')::date - 729);
  v_chapathi_id bigint;
  v_chapathi_cost numeric(12,4) := 2.00;
begin
  select user_id into v_owner_id from public.profiles where role = 'owner' and active = true order by id limit 1;
  select user_id into v_accountant_id from public.profiles where role = 'accountant' and active = true order by id limit 1;
  select user_id into v_sales_id from public.profiles where role = 'sales' and active = true order by id limit 1;

  if v_owner_id is null then
    raise exception 'seed_2yr_perf requires at least one active owner profile (run supabase/seed.sql first)';
  end if;
  v_accountant_id := coalesce(v_accountant_id, v_owner_id);
  v_sales_id := coalesce(v_sales_id, v_owner_id);

  -- Set JWT sub for triggers that record auth.uid()
  perform set_config('request.jwt.claim.sub', v_owner_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_owner_id::text, 'role', 'authenticated')::text, true);

  -- -------------------------------------------------------------------------
  -- 1. Routes (6)
  -- -------------------------------------------------------------------------
  insert into public.routes (name, active)
  values
    ('North Route', true),
    ('South Route', true),
    ('East Route', true),
    ('West Route', true),
    ('Central Route', true),
    ('Highway Route', true)
  on conflict (name) do nothing;

  -- -------------------------------------------------------------------------
  -- 2. Products (ensure 8 total)
  -- -------------------------------------------------------------------------
  insert into public.products (name, price, recyclable, shelf_life_days, active)
  values
    ('Ghee Chapathi', 8.00, false, 2, true),
    ('Chapathi', 6.00, true, 2, true),
    ('Appam', 7.00, false, 1, true),
    ('Idiyappam', 7.00, false, 1, true),
    ('Porotta', 12.00, false, 2, true),
    ('Wheat Parotta', 14.00, false, 2, true),
    ('Pathiri', 6.50, false, 1, true),
    ('Vellayappam', 8.50, false, 1, true)
  on conflict (name) do nothing;

  -- -------------------------------------------------------------------------
  -- 3. Raw Materials (25) & Suppliers (6)
  -- -------------------------------------------------------------------------
  insert into public.raw_materials (name, unit, reorder_level, active)
  values
    ('Whole Wheat Atta', 'kg', 250.000, true),
    ('Refined Maida', 'kg', 200.000, true),
    ('Sunflower Oil', 'ltr', 80.000, true),
    ('Pure Ghee', 'kg', 25.000, true),
    ('Iodised Salt', 'kg', 20.000, true),
    ('Sugar', 'kg', 25.000, true),
    ('Baking Soda', 'kg', 5.000, true),
    ('LPG Commercial Cylinder', 'cyl', 10.000, true),
    ('Butter Paper Sheet', 'pkt', 40.000, true),
    ('Parcel Cover Medium', 'pkt', 50.000, true),
    ('Rice Flour', 'kg', 150.000, true),
    ('Coconut Oil', 'ltr', 40.000, true),
    ('Instant Yeast', 'kg', 4.000, true),
    ('Fresh Milk', 'ltr', 30.000, true),
    ('Cardamom', 'kg', 1.000, true),
    ('Fennel Seeds', 'kg', 2.000, true),
    ('RO Filter Cartridge', 'pcs', 2.000, true),
    ('Shipping Carton', 'pcs', 100.000, true),
    ('Stretch Wrap Roll', 'roll', 10.000, true),
    ('Tissue Napkin Pack', 'pkt', 30.000, true),
    ('Table Butter', 'kg', 10.000, true),
    ('Bombay Rava', 'kg', 30.000, true),
    ('Black Pepper', 'kg', 2.000, true),
    ('Curry Leaves', 'kg', 3.000, true),
    ('Food Grade Sanitizer', 'ltr', 10.000, true)
  on conflict (name) do nothing;

  insert into public.suppliers (name, phone, gst_no, address, active)
  select v.name, v.phone, v.gst_no, v.address, true
  from (
    values
      ('Kerala Agro Flour Mills', '9847010001', '32AABCK1234A1Z5', 'Ernakulam Industrial Estate'),
      ('Malabar Edible Oils', '9847010002', '32AABCM2345B1Z2', 'Thrissur Market Road'),
      ('Cochin Dairy Co-op', '9847010003', '32AABCC3456C1Z9', 'Edappally Bypass'),
      ('Metro Commercial Gas', '9847010004', '32AABCM4567D1Z1', 'Kalamassery'),
      ('PackWell Packaging', '9847010005', '32AABCP5678E1Z8', 'Aluva'),
      ('SpiceLand Wholesale', '9847010006', '32AABCS6789F1Z4', 'Mattancherry')
  ) as v(name, phone, gst_no, address)
  where not exists (select 1 from public.suppliers s where s.name = v.name);

  -- -------------------------------------------------------------------------
  -- 4. Recipes & Recipe Items (8 products, ~4 materials each)
  -- -------------------------------------------------------------------------
  insert into public.recipes (product_id, notes, active)
  select p.id, 'Standard benchmark recipe for ' || p.name, true
  from public.products p
  on conflict (product_id) do nothing;

  with prod_list as (
    select id, name, row_number() over (order by id) as prn
    from public.products
    order by id
    limit 8
  ),
  mat_list as (
    select id, name, row_number() over (order by id) as mrn
    from public.raw_materials
    order by id
    limit 25
  ),
  rec as (
    select r.id as recipe_id, pl.prn
    from public.recipes r
    join prod_list pl on pl.id = r.product_id
  )
  insert into public.recipe_items (recipe_id, material_id, qty_per_100_pieces)
  select
    rec.recipe_id,
    ml.id,
    round((1.500 + ((rec.prn + ml.mrn) % 5) * 0.650)::numeric, 3)
  from rec
  join mat_list ml on ml.mrn in (
    1,
    2 + (rec.prn % 2),
    3,
    4 + (rec.prn % 3) + 1,
    9 + (rec.prn % 2)
  )
  on conflict (recipe_id, material_id) do nothing;

  -- -------------------------------------------------------------------------
  -- 5. Customers (60)
  -- -------------------------------------------------------------------------
  with route_ids as (
    select id, row_number() over (order by id) as rn, count(*) over () as cnt
    from public.routes
  )
  insert into public.customers (name, type, contact, delivery_address, route_id, credit_limit, opening_bal, active)
  select
    'Bench Customer ' || lpad(g::text, 2, '0'),
    (array['retailer', 'hotel', 'canteen', 'distributor'])[1 + (g % 4)],
    '98471' || lpad(g::text, 5, '0'),
    'Shop #' || g || ', Main Road, Kochi',
    r.id,
    (array[5000.00, 10000.00, 20000.00, 35000.00])[1 + (g % 4)],
    case when g <= 20 then round(((g % 5) * 350.00)::numeric, 2) else 0.00 end,
    true
  from generate_series(1, 60) as g
  join route_ids r on r.rn = 1 + ((g - 1) % r.cnt)
  where not exists (
    select 1 from public.customers c where c.name = 'Bench Customer ' || lpad(g::text, 2, '0')
  );

  -- -------------------------------------------------------------------------
  -- 6. Temporary lookup arrays for fast set-based generation
  -- -------------------------------------------------------------------------
  create temp table _bench_customers on commit drop as
  select id, route_id, row_number() over (order by id) as rn
  from public.customers
  where name like 'Bench Customer %'
  order by id;

  create temp table _bench_products on commit drop as
  select id, name, price, recyclable, shelf_life_days, row_number() over (order by id) as rn
  from public.products
  order by id
  limit 8;

  create temp table _bench_materials on commit drop as
  select id, row_number() over (order by id) as rn
  from public.raw_materials
  order by id
  limit 25;

  create temp table _bench_suppliers on commit drop as
  select id, row_number() over (order by id) as rn
  from public.suppliers
  order by id
  limit 6;

  create temp table _bench_expense_cats on commit drop as
  select id, row_number() over (order by id) as rn
  from public.expense_categories
  order by id;

  -- -------------------------------------------------------------------------
  -- 7. Purchases (~2,190 purchases = 3/day * 730 days) + RM movements
  -- -------------------------------------------------------------------------
  with inserted_purchases as (
    insert into public.purchases (supplier_id, bill_no, purchase_date, total, notes, created_by)
    select
      s.id,
      'BENCH-PU-' || to_char(d, 'YYYYMMDD') || '-' || k,
      d,
      0.00,
      'Benchmark purchase',
      v_accountant_id
    from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
    cross join generate_series(1, 3) as k
    join _bench_suppliers s on s.rn = 1 + ((extract(doy from d)::int + k) % 6)
    returning id, purchase_date
  ),
  inserted_items as (
    insert into public.purchase_items (purchase_id, material_id, qty, rate)
    select
      ip.id,
      m.id,
      round((40 + ((ip.id + item_k) % 60))::numeric, 3),
      round((35.00 + (m.rn * 4.50) + ((extract(month from ip.purchase_date)::int) % 4))::numeric, 2)
    from inserted_purchases ip
    cross join generate_series(1, 3) as item_k
    join _bench_materials m on m.rn = 1 + ((ip.id * 3 + item_k) % 25)
    returning purchase_id, material_id, qty, line_total
  ),
  totals as (
    select purchase_id, round(sum(line_total), 2) as sum_total
    from inserted_items
    group by purchase_id
  ),
  upd as (
    update public.purchases pu
    set total = t.sum_total
    from totals t
    where pu.id = t.purchase_id
  )
  insert into public.raw_material_movements (material_id, qty, type, source_table, source_id, user_id, created_at)
  select
    ii.material_id,
    ii.qty,
    'purchase',
    'purchases',
    ii.purchase_id,
    v_accountant_id,
    now()
  from inserted_items ii;

  -- -------------------------------------------------------------------------
  -- 8. Production Plans (730), Batches (5,840 = 8/day), FG & RM movements, Recycling
  -- -------------------------------------------------------------------------
  insert into public.production_plans (plan_date, notes, day_closed_at, created_by)
  select
    d,
    'Daily benchmark plan',
    case when d < v_today then (d::timestamptz + interval '21 hours') else null end,
    v_accountant_id
  from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
  on conflict (plan_date) do nothing;

  with inserted_batches as (
    insert into public.production_batches (
      batch_no,
      production_date,
      expiry_date,
      product_id,
      qty_produced,
      wastage_qty,
      wastage_reason,
      recycled_used,
      created_by
    )
    select
      'BENCH-B-' || to_char(d, 'YYYYMMDD') || '-' || lpad(k::text, 2, '0'),
      d::date,
      d::date + p.shelf_life_days,
      p.id,
      500 + ((extract(doy from d)::int + k * 37) % 400),
      case when (k = 1 and extract(day from d)::int % 5 = 0) then 12 else 0 end,
      case when (k = 1 and extract(day from d)::int % 5 = 0) then 'Over-baked edge' else null end,
      0.000,
      v_accountant_id
    from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
    cross join generate_series(1, 8) as k
    join _bench_products p on p.rn = k
    returning id, product_id, production_date, qty_produced, wastage_qty, wastage_reason
  ),
  ins_bm as (
    insert into public.batch_materials (batch_id, material_id, planned_qty, qty_used, is_overridden)
    select
      ib.id,
      ri.material_id,
      round((ri.qty_per_100_pieces * ib.qty_produced) / 100.0, 3),
      round((ri.qty_per_100_pieces * ib.qty_produced) / 100.0, 3),
      false
    from inserted_batches ib
    join public.recipes r on r.product_id = ib.product_id and r.active = true
    join public.recipe_items ri on ri.recipe_id = r.id
    returning batch_id, material_id, qty_used
  ),
  ins_rm_use as (
    insert into public.raw_material_movements (material_id, qty, type, source_table, source_id, batch_id, user_id, created_at)
    select
      bm.material_id,
      -bm.qty_used,
      'production_use',
      'production_batches',
      bm.batch_id,
      bm.batch_id,
      v_accountant_id,
      now()
    from ins_bm bm
    where bm.qty_used > 0
  ),
  ins_fg_out as (
    insert into public.finished_goods_movements (product_id, qty, type, source_table, source_id, batch_id, user_id, created_at)
    select
      ib.product_id,
      ib.qty_produced,
      'production_output',
      'production_batches',
      ib.id,
      ib.id,
      v_accountant_id,
      (ib.production_date::timestamptz + interval '6 hours')
    from inserted_batches ib
  )
  insert into public.finished_goods_movements (product_id, qty, type, source_table, source_id, batch_id, reason, user_id, created_at)
  select
    ib.product_id,
    -ib.wastage_qty,
    'wastage',
    'production_batches',
    ib.id,
    ib.id,
    ib.wastage_reason,
    v_accountant_id,
    (ib.production_date::timestamptz + interval '8 hours')
  from inserted_batches ib
  where ib.wastage_qty > 0;

  -- Daily closing-stock recycle entries for Chapathi (past days)
  select id into v_chapathi_id from _bench_products where recyclable = true limit 1;
  if v_chapathi_id is not null then
    select coalesce(cost_per_piece, 2.00) into v_chapathi_cost
    from public.v_product_cost
    where product_id = v_chapathi_id;

    with ins_rec as (
      insert into public.recycle_entries (product_id, qty_returned, loss_pct, loss_qty, usable_qty, loss_value, entry_date, source, user_id)
      select
        v_chapathi_id,
        20.000,
        25.00,
        5.000,
        15.000,
        round(5.000 * coalesce(v_chapathi_cost, 2.00), 2),
        d,
        'closing_stock',
        v_accountant_id
      from generate_series(v_start_date, v_today - 1, interval '1 day') as gs(d)
      returning id, product_id, usable_qty, entry_date
    ),
    ins_fg_rec as (
      insert into public.finished_goods_movements (product_id, qty, type, source_table, source_id, user_id, created_at)
      select
        ir.product_id,
        -20,
        'recycle',
        'recycle_entries',
        ir.id,
        v_accountant_id,
        (ir.entry_date::timestamptz + interval '21 hours')
      from ins_rec ir
    )
    insert into public.recycled_stock_movements (product_id, qty, source_table, source_id, user_id, created_at)
    select
      ir.product_id,
      ir.usable_qty,
      'recycle_entries',
      ir.id,
      v_accountant_id,
      (ir.entry_date::timestamptz + interval '21 hours')
    from ins_rec ir;
  end if;

  -- -------------------------------------------------------------------------
  -- 9. Orders (36,500 = 50/day), Order Items (~73,000), Deliveries & Delivery Items
  -- -------------------------------------------------------------------------
  create temp table _bench_orders on commit drop as
  with ins_orders as (
    insert into public.orders (customer_id, order_date, delivery_date, route_id, status, cancel_reason, notes, created_by)
    select
      bc.id,
      (d::date - 1),
      d::date,
      bc.route_id,
      case
        when d = v_today then 'Pending'
        when (extract(doy from d)::int + k) % 40 = 0 then 'Cancelled'
        when d = v_today - 1 and k > 45 then 'Pending'
        else 'Delivered'
      end,
      case
        when d < v_today and (extract(doy from d)::int + k) % 40 = 0 then 'Customer cancelled'
        else null
      end,
      'Bench order',
      v_sales_id
    from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
    cross join generate_series(1, 50) as k
    join _bench_customers bc on bc.rn = 1 + ((extract(doy from d)::int * 7 + k) % 60)
    returning id, customer_id, delivery_date, route_id, status
  )
  select * from ins_orders;

  create temp table _bench_order_items on commit drop as
  with ins_oi as (
    insert into public.order_items (order_id, product_id, qty, unit_price)
    select
      bo.id,
      bp.id,
      15 + ((bo.id + item_k * 7) % 45),
      bp.price
    from _bench_orders bo
    cross join generate_series(1, 2) as item_k
    join _bench_products bp on bp.rn = 1 + ((bo.id + item_k * 3) % 8)
    returning id, order_id, product_id, qty, unit_price
  )
  select
    oi.*,
    bo.delivery_date,
    bo.route_id,
    bo.status as order_status,
    bo.customer_id
  from ins_oi oi
  join _bench_orders bo on bo.id = oi.order_id;

  -- Create one delivery per (delivery_date, route_id) for Delivered orders
  with ins_del as (
    insert into public.deliveries (driver_id, route_id, delivered_on, status, created_by)
    select distinct
      v_sales_id,
      boi.route_id,
      boi.delivery_date,
      'Completed',
      v_sales_id
    from _bench_order_items boi
    where boi.order_status = 'Delivered'
    returning id, route_id, delivered_on
  ),
  ins_di as (
    insert into public.delivery_items (
      delivery_id,
      order_item_id,
      delivered,
      returned,
      reason,
      over_delivered,
      confirmed_at,
      confirmed_by
    )
    select
      d.id,
      boi.id,
      case when (boi.id % 50) = 0 then greatest(boi.qty - 2, 1) else boi.qty end,
      case when (boi.id % 50) = 0 then 2 else 0 end,
      case when (boi.id % 50) = 0 then 'Unsold return' else null end,
      false,
      (boi.delivery_date::timestamptz + interval '11 hours'),
      v_sales_id
    from _bench_order_items boi
    join ins_del d
      on d.delivered_on = boi.delivery_date
     and d.route_id is not distinct from boi.route_id
    where boi.order_status = 'Delivered'
    returning id, order_item_id, delivered, confirmed_at
  )
  insert into public.finished_goods_movements (product_id, qty, type, source_table, source_id, user_id, created_at)
  select
    boi.product_id,
    -idi.delivered,
    'delivery',
    'delivery_items',
    idi.id,
    v_sales_id,
    idi.confirmed_at
  from ins_di idi
  join _bench_order_items boi on boi.id = idi.order_item_id
  where idi.delivered > 0;

  -- -------------------------------------------------------------------------
  -- 10. POS Counter Sales (40,150 = 55/day), Items (~80,300), Payments & FG movements
  -- -------------------------------------------------------------------------
  create temp table _bench_pos_plan on commit drop as
  select
    'BENCH-POS-' || to_char(d, 'YYYYMMDD') || '-' || lpad(k::text, 3, '0') as bill_no,
    d as sale_date,
    case when k % 3 = 0 then bc.id else null end as customer_id,
    (k % 200 = 0 and d < v_today - 1) as is_void,
    case
      when k % 200 = 0 and d < v_today - 1 then 'void'
      when k % 3 = 0 and k % 9 = 0 then 'partial'
      when k % 3 = 0 and k % 15 = 0 then 'unpaid'
      else 'paid'
    end as pay_status,
    bp1.id as p1_id,
    bp1.price as p1_price,
    (2 + (k % 8))::integer as p1_qty,
    bp2.id as p2_id,
    bp2.price as p2_price,
    (1 + (k % 5))::integer as p2_qty,
    case when k % 3 = 1 then 'cash' else 'UPI' end as pay_mode
  from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
  cross join generate_series(1, 55) as k
  left join _bench_customers bc on bc.rn = 1 + ((extract(doy from d)::int + k) % 60)
  join _bench_products bp1 on bp1.rn = 1 + (k % 8)
  join _bench_products bp2 on bp2.rn = 1 + ((k + 3) % 8);

  create temp table _bench_pos_sales on commit drop as
  with prep as (
    select
      pp.*,
      round((pp.p1_qty * pp.p1_price + pp.p2_qty * pp.p2_price)::numeric, 2) as total_amt
    from _bench_pos_plan pp
  ),
  ins_ps as (
    insert into public.pos_sales (
      bill_no,
      sale_date,
      customer_id,
      total,
      paid_amount,
      credit_amount,
      pay_status,
      voided_at,
      voided_on,
      voided_by,
      void_reason,
      created_by
    )
    select
      p.bill_no,
      p.sale_date,
      p.customer_id,
      p.total_amt,
      case
        when p.pay_status = 'unpaid' then 0.00
        when p.pay_status = 'partial' then round(p.total_amt * 0.50, 2)
        else p.total_amt
      end,
      case
        when p.pay_status = 'unpaid' then p.total_amt
        when p.pay_status = 'partial' then round(p.total_amt - round(p.total_amt * 0.50, 2), 2)
        else 0.00
      end,
      p.pay_status,
      case when p.is_void then (p.sale_date::timestamptz + interval '18 hours') else null end,
      case when p.is_void then p.sale_date else null end,
      case when p.is_void then v_owner_id else null end,
      case when p.is_void then 'Benchmark void bill' else null end,
      v_accountant_id
    from prep p
    returning id, bill_no, sale_date, paid_amount, pay_status
  )
  select
    ips.*,
    pp.p1_id,
    pp.p1_price,
    pp.p1_qty,
    pp.p2_id,
    pp.p2_price,
    pp.p2_qty,
    pp.pay_mode
  from ins_ps ips
  join _bench_pos_plan pp on pp.bill_no = ips.bill_no;

  insert into public.pos_sale_items (sale_id, product_id, qty, unit_price, line_total)
  select bps.id, bps.p1_id, bps.p1_qty, bps.p1_price, round((bps.p1_qty * bps.p1_price)::numeric, 2)
  from _bench_pos_sales bps
  union all
  select bps.id, bps.p2_id, bps.p2_qty, bps.p2_price, round((bps.p2_qty * bps.p2_price)::numeric, 2)
  from _bench_pos_sales bps;

  insert into public.pos_payments (sale_id, mode, amount)
  select bps.id, bps.pay_mode, bps.paid_amount
  from _bench_pos_sales bps
  where bps.paid_amount > 0;

  insert into public.finished_goods_movements (product_id, qty, type, source_table, source_id, user_id, created_at)
  select bps.p1_id, -bps.p1_qty, 'sale', 'pos_sales', bps.id, v_accountant_id, (bps.sale_date::timestamptz + interval '14 hours')
  from _bench_pos_sales bps
  union all
  select bps.p2_id, -bps.p2_qty, 'sale', 'pos_sales', bps.id, v_accountant_id, (bps.sale_date::timestamptz + interval '14 hours')
  from _bench_pos_sales bps;

  -- -------------------------------------------------------------------------
  -- 11. Payments (~18,250 = 25/day) + Allocations
  -- -------------------------------------------------------------------------
  with ins_pay as (
    insert into public.payments (
      customer_id,
      paid_on,
      amount,
      mode,
      reference,
      received_by,
      handed_over,
      handed_over_at,
      handed_over_by
    )
    select
      bc.id,
      d,
      round((250.00 + ((extract(doy from d)::int * 17 + k * 23) % 600))::numeric, 2),
      (array['cash', 'UPI', 'bank'])[1 + (k % 3)],
      'BENCH-PAY-' || to_char(d, 'YYYYMMDD') || '-' || k,
      case when (k % 3 = 0 and d = v_today and k <= 6) then v_sales_id else v_accountant_id end,
      case when (k % 3 = 0 and d = v_today and k <= 6) then false else true end,
      case when (k % 3 = 0 and d = v_today and k <= 6) then null else (d::timestamptz + interval '17 hours') end,
      case when (k % 3 = 0 and d = v_today and k <= 6) then null else v_accountant_id end
    from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
    cross join generate_series(1, 25) as k
    join _bench_customers bc on bc.rn = 1 + ((extract(doy from d)::int * 5 + k) % 60)
    returning id, customer_id, paid_on, amount
  ),
  cust_del_orders as (
    select
      bo.id as order_id,
      bo.customer_id,
      bo.delivery_date,
      round(
        sum(
          (case when (boi.id % 50) = 0 then greatest(boi.qty - 2, 1) else boi.qty end)
          * boi.unit_price
        ),
        2
      ) as order_val,
      row_number() over (partition by bo.customer_id, bo.delivery_date order by bo.id) as rn
    from _bench_orders bo
    join _bench_order_items boi on boi.order_id = bo.id
    where bo.status = 'Delivered'
    group by bo.id, bo.customer_id, bo.delivery_date
  ),
  ranked_pay as (
    select
      ip.*,
      row_number() over (partition by ip.customer_id, ip.paid_on order by ip.id) as rn
    from ins_pay ip
  )
  insert into public.payment_allocations (payment_id, order_id, amount)
  select
    rp.id,
    cdo.order_id,
    least(rp.amount, cdo.order_val)
  from ranked_pay rp
  join cust_del_orders cdo
    on cdo.customer_id = rp.customer_id
   and cdo.delivery_date = rp.paid_on
   and cdo.rn = rp.rn
  where least(rp.amount, cdo.order_val) > 0;

  -- -------------------------------------------------------------------------
  -- 12. Expenses (~5,840 = 8/day)
  -- -------------------------------------------------------------------------
  insert into public.expenses (category_id, amount, payment_mode, spent_on, note, user_id)
  select
    ec.id,
    round((120.00 + ((extract(doy from d)::int * 11 + k * 43) % 850))::numeric, 2),
    (array['cash', 'cash', 'UPI', 'bank'])[1 + (k % 4)],
    d,
    'Benchmark expense',
    v_accountant_id
  from generate_series(v_start_date, v_today, interval '1 day') as gs(d)
  cross join generate_series(1, 8) as k
  join _bench_expense_cats ec on ec.rn = 1 + (k % 4);

  -- -------------------------------------------------------------------------
  -- 13. Cash Closings (close past days up to v_today - 2, leaving v_today - 1 unclosed)
  -- -------------------------------------------------------------------------
  with day_pos_cash as (
    select
      ps.sale_date as d,
      round(coalesce(sum(pp.amount), 0.00), 2) as cash_pos
    from public.pos_sales ps
    join public.pos_payments pp on pp.sale_id = ps.id
    where pp.mode = 'cash'
      and ps.sale_date between v_start_date and (v_today - 2)
    group by ps.sale_date
  ),
  day_pay_cash as (
    select
      p.paid_on as d,
      round(coalesce(sum(p.amount), 0.00), 2) as cash_pay
    from public.payments p
    where p.mode = 'cash'
      and p.handed_over = true
      and p.paid_on between v_start_date and (v_today - 2)
    group by p.paid_on
  ),
  day_exp_cash as (
    select
      e.spent_on as d,
      round(coalesce(sum(e.amount), 0.00), 2) as cash_exp
    from public.expenses e
    where e.payment_mode = 'cash'
      and e.spent_on between v_start_date and (v_today - 2)
    group by e.spent_on
  ),
  day_void_cash as (
    select
      ps.voided_on as d,
      round(coalesce(sum(pp.amount), 0.00), 2) as cash_void
    from public.pos_sales ps
    join public.pos_payments pp on pp.sale_id = ps.id
    where ps.pay_status = 'void'
      and ps.voided_on between v_start_date and (v_today - 2)
      and pp.mode = 'cash'
    group by ps.voided_on
  ),
  daily_cash as (
    select
      gs::date as d,
      round(
        1000.00
        + coalesce(dpc.cash_pos, 0.00)
        + coalesce(dpay.cash_pay, 0.00)
        - coalesce(dexp.cash_exp, 0.00)
        - coalesce(dvc.cash_void, 0.00),
        2
      ) as expected_cash
    from generate_series(v_start_date, v_today - 2, interval '1 day') as gs
    left join day_pos_cash dpc on dpc.d = gs::date
    left join day_pay_cash dpay on dpay.d = gs::date
    left join day_exp_cash dexp on dexp.d = gs::date
    left join day_void_cash dvc on dvc.d = gs::date
  )
  insert into public.cash_closings (
    closing_date,
    opening_float,
    float_change_reason,
    expected_cash,
    actual_cash,
    diff,
    closed_by
  )
  select
    dc.d,
    1000.00,
    case when dc.d > v_start_date then 'Daily standard float reset' else null end,
    dc.expected_cash,
    greatest(dc.expected_cash, 0.00),
    greatest(dc.expected_cash, 0.00) - dc.expected_cash,
    v_accountant_id
  from daily_cash dc
  on conflict (closing_date) do nothing;
end
$$;

commit;

analyze;
