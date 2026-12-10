-- Week 5 Database Migration (Part 1): Dashboard & Reports
-- Performance indexes for date-range reporting, plus RPCs:
--   - public.dashboard_summary(p_from_date date, p_to_date date)
--   - public.report_customer_credit(p_as_of date default null)
--   - public.report_sales_summary(p_from_date date, p_to_date date, p_group_by text)
--
-- Views reused directly by these RPCs (no duplicate logic):
--   1. public.v_order_value          (006) -> delivered order effective_value (net of delivery returns)
--   2. public.v_customer_balance     (009) -> opening_bal + delivered_order_value + pos_credit_sales - payments_total
--   3. public.v_customer_ageing      (008/009) -> FIFO ageing buckets (0-7, 8-15, 16-30, 30+)
--   4. public.customer_ageing_as_of  (009) -> parameterised FIFO ageing as of a given date
--   5. public.v_credit_report        (008) -> customers exceeding credit_limit
--   6. public.v_wastage_report       (007) -> wastage + recycle loss qty and value by date & product
--   7. public.v_product_cost         (007) -> recipe cost at latest_rate() vs selling price
--   8. public.v_day_cash_summary_for_date / public.v_day_cash_summary (009) -> day cash position
--   9. public.v_finished_goods_stock (004) -> current FG stock on hand (for unclosed recyclable stock check)
--  10. public.v_sales_summary_by_channel (009) -> unified order + POS sales lines for report_sales_summary

-- ---------------------------------------------------------------------------
-- 1. Date-Range & Reporting Indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_orders_delivery_date_status
  on public.orders (delivery_date, status);

create index if not exists idx_orders_customer_id_delivery_date
  on public.orders (customer_id, delivery_date);

create index if not exists idx_delivery_items_confirmed_at
  on public.delivery_items (confirmed_at);

create index if not exists idx_delivery_items_delivery_id
  on public.delivery_items (delivery_id);

create index if not exists idx_pos_sales_sale_date_pay_status
  on public.pos_sales (sale_date, pay_status);

create index if not exists idx_pos_sales_voided_on
  on public.pos_sales (voided_on)
  where voided_on is not null;

create index if not exists idx_payments_paid_on_customer_id
  on public.payments (paid_on, customer_id);

create index if not exists idx_payments_handed_over_received_by
  on public.payments (handed_over, received_by);

create index if not exists idx_rm_movements_created_at_type
  on public.raw_material_movements (created_at, type);

create index if not exists idx_fg_movements_created_at_type
  on public.finished_goods_movements (created_at, type);

create index if not exists idx_purchases_purchase_date
  on public.purchases (purchase_date);

create index if not exists idx_expenses_spent_on_category_id
  on public.expenses (spent_on, category_id);

-- ---------------------------------------------------------------------------
-- 2. RPC: public.dashboard_summary(p_from_date, p_to_date)
--    PRD §4.10 (DSH), §5 rules 5, 6, 11; Architecture §5, §6, §7.2, §8; D-04, D-07
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_summary(
  p_from_date date default null,
  p_to_date date default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_yesterday date;
  v_from_date date;
  v_to_date date;

  v_customer_sales numeric(12,2) := 0.00;
  v_counter_sales numeric(12,2) := 0.00;
  v_total_sales numeric(12,2) := 0.00;
  v_sales_trend jsonb := '[]'::jsonb;

  v_collections_by_mode jsonb := '[]'::jsonb;
  v_total_outstanding numeric(12,2) := 0.00;
  v_ageing jsonb := '{}'::jsonb;

  v_purchase_cost numeric(12,2) := 0.00;
  v_expenses_by_category jsonb := '[]'::jsonb;
  v_expenses_total numeric(12,2) := 0.00;

  v_wastage_and_damaged jsonb := '{}'::jsonb;
  v_wastage_loss_value numeric(12,2) := 0.00;

  v_gross_margin_by_product jsonb := '[]'::jsonb;
  v_day_cash_position jsonb := '{}'::jsonb;

  v_top_customers_by_sales jsonb := '[]'::jsonb;
  v_top_customers_by_dues jsonb := '[]'::jsonb;

  v_recyclable_fg_qty integer := 0;
  v_unclosed_day_stock boolean := false;
  v_unreceived_cash_count integer := 0;
  v_unreceived_cash_amount numeric(12,2) := 0.00;
  v_unclosed_past_cash_days jsonb := '[]'::jsonb;
  v_unclosed_past_cash_count integer := 0;
  v_over_credit_limit_count integer := 0;

  v_indicative_profit numeric(12,2) := 0.00;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_today := (now() at time zone 'Asia/Kolkata')::date;
  v_yesterday := v_today - 1;
  v_to_date := coalesce(p_to_date, v_today);
  v_from_date := coalesce(p_from_date, v_to_date);

  if v_from_date > v_to_date then
    raise exception 'from_date (%) cannot be after to_date (%)', v_from_date, v_to_date;
  end if;

  -- 1. Sales split (customer orders via v_order_value + POS counter sales) & daily trend
  select round(coalesce(sum(ov.effective_value), 0.00), 2)::numeric(12,2)
  into v_customer_sales
  from public.orders o
  join public.v_order_value ov on ov.order_id = o.id
  where o.status = 'Delivered'
    and o.delivery_date between v_from_date and v_to_date;

  select round(coalesce(sum(ps.total), 0.00), 2)::numeric(12,2)
  into v_counter_sales
  from public.pos_sales ps
  where ps.pay_status <> 'void'
    and ps.sale_date between v_from_date and v_to_date;

  v_total_sales := round(v_customer_sales + v_counter_sales, 2)::numeric(12,2);

  with daily_orders as (
    select
      o.delivery_date as sale_date,
      round(coalesce(sum(ov.effective_value), 0.00), 2)::numeric(12,2) as customer_sales
    from public.orders o
    join public.v_order_value ov on ov.order_id = o.id
    where o.status = 'Delivered'
      and o.delivery_date between v_from_date and v_to_date
    group by o.delivery_date
  ),
  daily_pos as (
    select
      ps.sale_date,
      round(coalesce(sum(ps.total), 0.00), 2)::numeric(12,2) as counter_sales
    from public.pos_sales ps
    where ps.pay_status <> 'void'
      and ps.sale_date between v_from_date and v_to_date
    group by ps.sale_date
  ),
  date_axis as (
    select gs::date as sale_date
    from generate_series(v_from_date, v_to_date, interval '1 day') as gs
    where (v_to_date - v_from_date) <= 800
    union
    select d.sale_date from daily_orders d where (v_to_date - v_from_date) > 800
    union
    select p.sale_date from daily_pos p where (v_to_date - v_from_date) > 800
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'date', da.sale_date,
        'customer_sales', coalesce(do_day.customer_sales, 0.00),
        'counter_sales', coalesce(dp_day.counter_sales, 0.00),
        'total_sales', round(coalesce(do_day.customer_sales, 0.00) + coalesce(dp_day.counter_sales, 0.00), 2)
      )
      order by da.sale_date asc
    ),
    '[]'::jsonb
  )
  into v_sales_trend
  from date_axis da
  left join daily_orders do_day on do_day.sale_date = da.sale_date
  left join daily_pos dp_day on dp_day.sale_date = da.sale_date;

  -- 2. Collections by payment mode (payments + non-voided pos_payments)
  with modes(mode, sort_ord) as (
    values ('cash', 1), ('UPI', 2), ('bank', 3)
  ),
  combined_collections as (
    select p.mode, p.amount
    from public.payments p
    where p.paid_on between v_from_date and v_to_date

    union all

    select pp.mode, pp.amount
    from public.pos_payments pp
    join public.pos_sales ps on ps.id = pp.sale_id
    where ps.pay_status <> 'void'
      and ps.sale_date between v_from_date and v_to_date
  ),
  grouped_collections as (
    select
      cc.mode,
      round(coalesce(sum(cc.amount), 0.00), 2)::numeric(12,2) as amount
    from combined_collections cc
    group by cc.mode
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'mode', m.mode,
        'amount', coalesce(gc.amount, 0.00)
      )
      order by m.sort_ord
    ),
    '[]'::jsonb
  )
  into v_collections_by_mode
  from modes m
  left join grouped_collections gc on gc.mode = m.mode;

  -- 3. Total outstanding & top customers by dues (reusing public.v_customer_balance)
  with balances as (
    select
      b.customer_id,
      b.customer_name,
      b.customer_type,
      b.credit_limit,
      b.balance
    from public.v_customer_balance b
  )
  select
    round(coalesce(sum(greatest(b.balance, 0.00)), 0.00), 2)::numeric(12,2),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'customer_id', t.customer_id,
            'customer_name', t.customer_name,
            'customer_type', t.customer_type,
            'credit_limit', t.credit_limit,
            'balance', t.balance
          )
          order by t.balance desc, t.customer_id asc
        )
        from (
          select *
          from balances
          where balance > 0
          order by balance desc, customer_id asc
          limit 10
        ) t
      ),
      '[]'::jsonb
    )
  into v_total_outstanding, v_top_customers_by_dues
  from balances b;

  -- 4. Ageing summary (reusing public.v_customer_ageing)
  select jsonb_build_object(
    'bucket_0_7', round(coalesce(sum(a.bucket_0_7), 0.00), 2),
    'bucket_8_15', round(coalesce(sum(a.bucket_8_15), 0.00), 2),
    'bucket_16_30', round(coalesce(sum(a.bucket_16_30), 0.00), 2),
    'bucket_30_plus', round(coalesce(sum(a.bucket_30_plus), 0.00), 2),
    'total_outstanding', round(coalesce(sum(a.total_outstanding), 0.00), 2)
  )
  into v_ageing
  from public.v_customer_ageing a;

  -- 5. Raw material purchase cost & expenses by category
  select round(coalesce(sum(pu.total), 0.00), 2)::numeric(12,2)
  into v_purchase_cost
  from public.purchases pu
  where pu.purchase_date between v_from_date and v_to_date;

  with cat_totals as (
    select
      ec.id as category_id,
      ec.name as category_name,
      round(coalesce(sum(e.amount), 0.00), 2)::numeric(12,2) as amount
    from public.expenses e
    join public.expense_categories ec on ec.id = e.category_id
    where e.spent_on between v_from_date and v_to_date
    group by ec.id, ec.name
  )
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'category_id', ct.category_id,
          'category_name', ct.category_name,
          'amount', ct.amount
        )
        order by ct.amount desc, ct.category_name asc
      ),
      '[]'::jsonb
    ),
    round(coalesce(sum(ct.amount), 0.00), 2)::numeric(12,2)
  into v_expenses_by_category, v_expenses_total
  from cat_totals ct;

  -- 6. Wastage and damaged (reusing public.v_wastage_report)
  with prod_wastage as (
    select
      w.product_id,
      w.product_name,
      coalesce(sum(w.wastage_qty), 0)::numeric(12,3) as wastage_qty,
      round(coalesce(sum(w.wastage_value), 0), 2)::numeric(12,2) as wastage_value,
      coalesce(sum(w.recycle_loss_qty), 0)::numeric(12,3) as recycle_loss_qty,
      round(coalesce(sum(w.recycle_loss_value), 0), 2)::numeric(12,2) as recycle_loss_value,
      coalesce(sum(w.total_loss_qty), 0)::numeric(12,3) as total_loss_qty,
      round(coalesce(sum(w.total_loss_value), 0), 2)::numeric(12,2) as total_loss_value
    from public.v_wastage_report w
    where w.report_date between v_from_date and v_to_date
    group by w.product_id, w.product_name
  )
  select
    jsonb_build_object(
      'total_qty', coalesce(sum(pw.total_loss_qty), 0.000),
      'total_value', round(coalesce(sum(pw.total_loss_value), 0.00), 2),
      'wastage_qty', coalesce(sum(pw.wastage_qty), 0.000),
      'wastage_value', round(coalesce(sum(pw.wastage_value), 0.00), 2),
      'recycle_loss_qty', coalesce(sum(pw.recycle_loss_qty), 0.000),
      'recycle_loss_value', round(coalesce(sum(pw.recycle_loss_value), 0.00), 2),
      'by_product', coalesce(
        jsonb_agg(
          jsonb_build_object(
            'product_id', pw.product_id,
            'product_name', pw.product_name,
            'wastage_qty', pw.wastage_qty,
            'wastage_value', pw.wastage_value,
            'recycle_loss_qty', pw.recycle_loss_qty,
            'recycle_loss_value', pw.recycle_loss_value,
            'total_loss_qty', pw.total_loss_qty,
            'total_loss_value', pw.total_loss_value
          )
          order by pw.total_loss_value desc, pw.product_name asc
        ),
        '[]'::jsonb
      )
    ),
    round(coalesce(sum(pw.total_loss_value), 0.00), 2)::numeric(12,2)
  into v_wastage_and_damaged, v_wastage_loss_value
  from prod_wastage pw;

  -- 7. Gross margin by product (reusing public.v_product_cost)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', pc.product_id,
        'product_name', pc.product_name,
        'selling_price', pc.selling_price,
        'cost_per_piece', pc.cost_per_piece,
        'margin_per_piece', round(pc.selling_price - pc.cost_per_piece, 4),
        'margin_pct', case
          when pc.selling_price > 0
            then round(((pc.selling_price - pc.cost_per_piece) / pc.selling_price) * 100.0, 2)
          else 0.00
        end
      )
      order by pc.product_id asc
    ),
    '[]'::jsonb
  )
  into v_gross_margin_by_product
  from public.v_product_cost pc;

  -- 8. Day cash position (reusing public.v_day_cash_summary_for_date / v_day_cash_summary + latest cash_closings)
  select jsonb_build_object(
    'date', dcs.summary_date,
    'is_closed', dcs.is_closed,
    'opening_float', dcs.opening_float,
    'cash_pos_sales', dcs.cash_pos_sales,
    'upi_pos_sales', dcs.upi_pos_sales,
    'handed_over_cash_collections', dcs.handed_over_cash_collections,
    'cash_expenses', dcs.cash_expenses,
    'cash_voids_on_date', dcs.cash_voids_on_date,
    'upi_voids_on_date', dcs.upi_voids_on_date,
    'expected_cash', dcs.expected_cash,
    'actual_cash', dcs.actual_cash,
    'diff', dcs.diff,
    'latest_closing', (
      select jsonb_build_object(
        'closing_date', cc.closing_date,
        'opening_float', cc.opening_float,
        'expected_cash', cc.expected_cash,
        'actual_cash', cc.actual_cash,
        'diff', cc.diff,
        'closed_by', cc.closed_by,
        'created_at', cc.created_at
      )
      from public.cash_closings cc
      order by cc.closing_date desc
      limit 1
    )
  )
  into v_day_cash_position
  from public.v_day_cash_summary_for_date(v_to_date) dcs;

  -- 9. Top 10 customers by sales (delivered v_order_value + non-voided linked pos_sales in range)
  with cust_order_sales as (
    select
      o.customer_id,
      round(coalesce(sum(ov.effective_value), 0.00), 2)::numeric(12,2) as order_sales
    from public.orders o
    join public.v_order_value ov on ov.order_id = o.id
    where o.status = 'Delivered'
      and o.delivery_date between v_from_date and v_to_date
    group by o.customer_id
  ),
  cust_pos_sales as (
    select
      ps.customer_id,
      round(coalesce(sum(ps.total), 0.00), 2)::numeric(12,2) as pos_sales
    from public.pos_sales ps
    where ps.customer_id is not null
      and ps.pay_status <> 'void'
      and ps.sale_date between v_from_date and v_to_date
    group by ps.customer_id
  ),
  combined_cust_sales as (
    select
      c.id as customer_id,
      c.name as customer_name,
      c.type as customer_type,
      coalesce(cos.order_sales, 0.00)::numeric(12,2) as order_sales,
      coalesce(cps.pos_sales, 0.00)::numeric(12,2) as pos_sales,
      round(coalesce(cos.order_sales, 0.00) + coalesce(cps.pos_sales, 0.00), 2)::numeric(12,2) as total_sales
    from public.customers c
    left join cust_order_sales cos on cos.customer_id = c.id
    left join cust_pos_sales cps on cps.customer_id = c.id
    where coalesce(cos.order_sales, 0.00) + coalesce(cps.pos_sales, 0.00) > 0
    order by total_sales desc, c.id asc
    limit 10
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'customer_id', cs.customer_id,
        'customer_name', cs.customer_name,
        'customer_type', cs.customer_type,
        'order_sales', cs.order_sales,
        'pos_sales', cs.pos_sales,
        'total_sales', cs.total_sales
      )
      order by cs.total_sales desc, cs.customer_id asc
    ),
    '[]'::jsonb
  )
  into v_top_customers_by_sales
  from combined_cust_sales cs;

  -- 10. Reminders (D-04, D-07, v_credit_report)
  select coalesce(sum(s.stock_qty), 0)::integer
  into v_recyclable_fg_qty
  from public.v_finished_goods_stock s
  where s.recyclable = true
    and s.stock_qty > 0;

  v_unclosed_day_stock := (
    v_recyclable_fg_qty > 0
    and not exists (
      select 1
      from public.recycle_entries re
      where re.source = 'closing_stock'
        and re.entry_date in (v_yesterday, v_today)
    )
    and not exists (
      select 1
      from public.production_plans pp
      where pp.plan_date in (v_yesterday, v_today)
        and pp.day_closed_at is not null
    )
  );

  select
    count(*)::integer,
    round(coalesce(sum(p.amount), 0.00), 2)::numeric(12,2)
  into v_unreceived_cash_count, v_unreceived_cash_amount
  from public.payments p
  where p.mode = 'cash'
    and p.handed_over = false;

  with cash_activity_dates as (
    select ps.sale_date as d
    from public.pos_sales ps
    join public.pos_payments pp on pp.sale_id = ps.id
    where pp.mode = 'cash'
      and ps.sale_date < v_today

    union

    select ps.voided_on as d
    from public.pos_sales ps
    join public.pos_payments pp on pp.sale_id = ps.id
    where ps.pay_status = 'void'
      and ps.voided_on is not null
      and pp.mode = 'cash'
      and ps.voided_on < v_today

    union

    select
      case
        when p.received_by is distinct from p.handed_over_by
          then (p.handed_over_at at time zone 'Asia/Kolkata')::date
        else p.paid_on
      end as d
    from public.payments p
    where p.mode = 'cash'
      and p.handed_over = true

    union

    select e.spent_on as d
    from public.expenses e
    where e.payment_mode = 'cash'
      and e.spent_on < v_today
  ),
  unclosed_dates as (
    select distinct cad.d
    from cash_activity_dates cad
    where cad.d < v_today
      and not exists (
        select 1
        from public.cash_closings cc
        where cc.closing_date = cad.d
      )
    order by cad.d desc
  )
  select
    count(*)::integer,
    coalesce(jsonb_agg(ud.d order by ud.d desc), '[]'::jsonb)
  into v_unclosed_past_cash_count, v_unclosed_past_cash_days
  from unclosed_dates ud;

  select count(*)::integer
  into v_over_credit_limit_count
  from public.v_credit_report;

  -- 11. Indicative P&L summary
  v_indicative_profit := round(
    v_total_sales - v_purchase_cost - v_expenses_total - v_wastage_loss_value,
    2
  )::numeric(12,2);

  return jsonb_build_object(
    'from_date', v_from_date,
    'to_date', v_to_date,
    'customer_sales', v_customer_sales,
    'counter_sales', v_counter_sales,
    'total_sales', v_total_sales,
    'sales_trend', v_sales_trend,
    'collections_by_mode', v_collections_by_mode,
    'total_outstanding', v_total_outstanding,
    'ageing', v_ageing,
    'raw_material_purchase_cost', v_purchase_cost,
    'expenses_by_category', v_expenses_by_category,
    'expenses_total', v_expenses_total,
    'wastage_and_damaged', v_wastage_and_damaged,
    'gross_margin_by_product', v_gross_margin_by_product,
    'day_cash_position', v_day_cash_position,
    'top_customers_by_sales', v_top_customers_by_sales,
    'top_customers_by_dues', v_top_customers_by_dues,
    'reminders', jsonb_build_object(
      'unclosed_day_stock', v_unclosed_day_stock,
      'unclosed_day_stock_qty', v_recyclable_fg_qty,
      'unreceived_staff_cash', jsonb_build_object(
        'count', v_unreceived_cash_count,
        'amount', v_unreceived_cash_amount
      ),
      'unclosed_past_cash_days', jsonb_build_object(
        'count', v_unclosed_past_cash_count,
        'dates', v_unclosed_past_cash_days
      ),
      'over_credit_limit_count', v_over_credit_limit_count
    ),
    'pnl_summary', jsonb_build_object(
      'indicative', true,
      'note', 'Indicative only, not statutory',
      'total_sales', v_total_sales,
      'purchase_cost', v_purchase_cost,
      'expenses_total', v_expenses_total,
      'wastage_loss_value', v_wastage_loss_value,
      'indicative_profit', v_indicative_profit
    )
  );
end;
$$;

revoke all on function public.dashboard_summary(date, date) from public, anon;
grant execute on function public.dashboard_summary(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. RPC: public.report_customer_credit(p_as_of date default null)
--    PRD §4.11 (RPT-1); reuses public.customer_ageing_as_of(v_as_of)
-- ---------------------------------------------------------------------------
create or replace function public.report_customer_credit(
  p_as_of date default null
)
returns table (
  customer_id bigint,
  customer_name text,
  customer_type text,
  credit_limit numeric(12,2),
  paid numeric(12,2),
  outstanding numeric(12,2),
  bucket_0_7 numeric(12,2),
  bucket_8_15 numeric(12,2),
  bucket_16_30 numeric(12,2),
  bucket_30_plus numeric(12,2),
  over_limit boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_as_of date;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_as_of := coalesce(p_as_of, (now() at time zone 'Asia/Kolkata')::date);

  return query
  with paid_as_of as (
    select
      p.customer_id,
      round(coalesce(sum(p.amount), 0.00), 2)::numeric(12,2) as paid
    from public.payments p
    where p.paid_on <= v_as_of
    group by p.customer_id
  )
  select
    c.id as customer_id,
    c.name as customer_name,
    c.type as customer_type,
    c.credit_limit,
    coalesce(pa.paid, 0.00)::numeric(12,2) as paid,
    a.total_outstanding as outstanding,
    a.bucket_0_7,
    a.bucket_8_15,
    a.bucket_16_30,
    a.bucket_30_plus,
    (c.credit_limit > 0 and a.total_outstanding > c.credit_limit) as over_limit
  from public.customer_ageing_as_of(v_as_of) a
  join public.customers c on c.id = a.customer_id
  left join paid_as_of pa on pa.customer_id = c.id
  order by a.total_outstanding desc, c.name asc, c.id asc;
end;
$$;

revoke all on function public.report_customer_credit(date) from public, anon;
grant execute on function public.report_customer_credit(date) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RPC: public.report_sales_summary(p_from_date, p_to_date, p_group_by)
--    PRD §4.11 (RPT-2); reuses public.v_sales_summary_by_channel
-- ---------------------------------------------------------------------------
create or replace function public.report_sales_summary(
  p_from_date date,
  p_to_date date,
  p_group_by text
)
returns table (
  group_key text,
  group_label text,
  order_qty integer,
  order_sales numeric(12,2),
  pos_qty integer,
  pos_sales numeric(12,2),
  total_qty integer,
  total_sales numeric(12,2)
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_group_by text;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_from_date is null or p_to_date is null then
    raise exception 'from_date and to_date are required';
  end if;

  if p_from_date > p_to_date then
    raise exception 'from_date (%) cannot be after to_date (%)', p_from_date, p_to_date;
  end if;

  v_group_by := lower(btrim(coalesce(p_group_by, '')));
  if v_group_by not in ('customer', 'product', 'route', 'channel') then
    raise exception 'group_by must be one of customer, product, route, channel';
  end if;

  return query
  with scoped as (
    select
      case v_group_by
        when 'customer' then coalesce(s.customer_id::text, 'walk-in')
        when 'product' then s.product_id::text
        when 'route' then coalesce(s.route_id::text, 'unassigned')
        when 'channel' then s.channel
      end as grp_key,
      case v_group_by
        when 'customer' then s.customer_name
        when 'product' then s.product_name
        when 'route' then coalesce(s.route_name, 'Unassigned')
        when 'channel' then case when s.channel = 'order' then 'Orders' else 'POS Counter' end
      end as grp_label,
      s.channel,
      s.qty_sold,
      s.gross_amount
    from public.v_sales_summary_by_channel s
    where s.sale_date between p_from_date and p_to_date
  )
  select
    sc.grp_key as group_key,
    sc.grp_label as group_label,
    coalesce(sum(sc.qty_sold) filter (where sc.channel = 'order'), 0)::integer as order_qty,
    round(coalesce(sum(sc.gross_amount) filter (where sc.channel = 'order'), 0.00), 2)::numeric(12,2) as order_sales,
    coalesce(sum(sc.qty_sold) filter (where sc.channel = 'pos'), 0)::integer as pos_qty,
    round(coalesce(sum(sc.gross_amount) filter (where sc.channel = 'pos'), 0.00), 2)::numeric(12,2) as pos_sales,
    coalesce(sum(sc.qty_sold), 0)::integer as total_qty,
    round(coalesce(sum(sc.gross_amount), 0.00), 2)::numeric(12,2) as total_sales
  from scoped sc
  group by sc.grp_key, sc.grp_label
  order by total_sales desc, sc.grp_label asc;
end;
$$;

revoke all on function public.report_sales_summary(date, date, text) from public, anon;
grant execute on function public.report_sales_summary(date, date, text) to authenticated;
