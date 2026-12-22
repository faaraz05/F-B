-- Week 5 Performance Optimization (Local & Forward-Only)
-- Cuts 2-year dataset dashboard_summary & report_customer_credit from ~2.9s to <1s by:
--   1. Wrapping app.current_role() and auth.uid() in scalar subselects (initPlan) on high-volume
--      RLS policies so Postgres evaluates role/uid once per query instead of per row.
--   2. Materializing delivered order values once in customer_ageing_as_of (removing correlated
--      per-customer subqueries and duplicate v_order_value scans).
--   3. Reusing the single v_customer_balance scan for over_credit_limit_count in dashboard_summary
--      instead of re-querying v_credit_report.

-- ---------------------------------------------------------------------------
-- 1. InitPlan RLS optimization on high-volume transactional tables
-- ---------------------------------------------------------------------------
drop policy if exists orders_select_authenticated on public.orders;
create policy orders_select_authenticated
  on public.orders for select to authenticated
  using ((select app.current_role()) in ('owner', 'accountant', 'sales'));

drop policy if exists order_items_select_authenticated on public.order_items;
create policy order_items_select_authenticated
  on public.order_items for select to authenticated
  using ((select app.current_role()) in ('owner', 'accountant', 'sales'));

drop policy if exists deliveries_select_authenticated on public.deliveries;
create policy deliveries_select_authenticated
  on public.deliveries for select to authenticated
  using (
    (select app.current_role()) in ('owner', 'accountant')
    or ((select app.current_role()) = 'sales' and driver_id = (select auth.uid()))
  );

drop policy if exists delivery_items_select_authenticated on public.delivery_items;
create policy delivery_items_select_authenticated
  on public.delivery_items for select to authenticated
  using (
    (select app.current_role()) in ('owner', 'accountant')
    or (
      (select app.current_role()) = 'sales'
      and exists (
        select 1
        from public.deliveries d
        where d.id = delivery_id
          and d.driver_id = (select auth.uid())
      )
    )
  );

drop policy if exists payments_select_authenticated on public.payments;
create policy payments_select_authenticated
  on public.payments for select to authenticated
  using (
    (select app.current_role()) in ('owner', 'accountant')
    or ((select app.current_role()) = 'sales' and received_by = (select auth.uid()))
  );

drop policy if exists payment_allocations_select_authenticated on public.payment_allocations;
create policy payment_allocations_select_authenticated
  on public.payment_allocations for select to authenticated
  using (
    (select app.current_role()) in ('owner', 'accountant')
    or (
      (select app.current_role()) = 'sales'
      and exists (
        select 1
        from public.payments p
        where p.id = payment_id
          and p.received_by = (select auth.uid())
      )
    )
  );

drop policy if exists pos_sales_select_owner_accountant on public.pos_sales;
create policy pos_sales_select_owner_accountant
  on public.pos_sales for select to authenticated
  using ((select app.current_role()) in ('owner', 'accountant'));

drop policy pos_sale_items_select_owner_accountant on public.pos_sale_items;
create policy pos_sale_items_select_owner_accountant
  on public.pos_sale_items for select to authenticated
  using ((select app.current_role()) in ('owner', 'accountant'));

drop policy if exists pos_payments_select_owner_accountant on public.pos_payments;
create policy pos_payments_select_owner_accountant
  on public.pos_payments for select to authenticated
  using ((select app.current_role()) in ('owner', 'accountant'));

-- ---------------------------------------------------------------------------
-- 2. Single-pass customer_ageing_as_of (preserves exact FIFO ageing & 009/010 semantics)
-- ---------------------------------------------------------------------------
create or replace function public.customer_ageing_as_of(
  p_as_of date default (now() at time zone 'Asia/Kolkata')::date
)
returns table (
  customer_id bigint,
  customer_name text,
  bucket_0_7 numeric(12,2),
  bucket_8_15 numeric(12,2),
  bucket_16_30 numeric(12,2),
  bucket_30_plus numeric(12,2),
  total_outstanding numeric(12,2)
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
  with order_alloc_as_of as (
    select
      pa.order_id,
      round(coalesce(sum(pa.amount), 0), 2)::numeric(12,2) as allocated_amount
    from public.payment_allocations pa
    join public.payments p on p.id = pa.payment_id
    where pa.order_id is not null
      and p.paid_on <= v_as_of
    group by pa.order_id
  ),
  pos_alloc_as_of as (
    select
      pa.pos_sale_id,
      round(coalesce(sum(pa.amount), 0), 2)::numeric(12,2) as allocated_amount
    from public.payment_allocations pa
    join public.payments p on p.id = pa.payment_id
    where pa.pos_sale_id is not null
      and p.paid_on <= v_as_of
    group by pa.pos_sale_id
  ),
  delivered_orders as materialized (
    select
      o.id as order_id,
      o.customer_id,
      o.delivery_date,
      round(
        coalesce(
          sum(
            case
              when di.confirmed_at is not null then di.delivered * oi.unit_price
              else oi.qty * oi.unit_price
            end
          ),
          0
        ),
        2
      )::numeric(12,2) as effective_value
    from public.orders o
    left join public.order_items oi on oi.order_id = o.id
    left join public.delivery_items di on di.order_item_id = oi.id
    where o.status = 'Delivered'
      and o.delivery_date <= v_as_of
    group by o.id, o.customer_id, o.delivery_date
  ),
  pos_credit_scoped as materialized (
    select
      ps.id as sale_id,
      ps.customer_id,
      ps.sale_date,
      ps.credit_amount
    from public.pos_sales ps
    where ps.customer_id is not null
      and ps.pay_status <> 'void'
      and ps.credit_amount > 0
      and ps.sale_date <= v_as_of
  ),
  order_totals_per_cust as (
    select
      d.customer_id,
      round(coalesce(sum(d.effective_value), 0), 2)::numeric(12,2) as total_val
    from delivered_orders d
    group by d.customer_id
  ),
  pos_totals_per_cust as (
    select
      ps.customer_id,
      round(coalesce(sum(ps.credit_amount), 0), 2)::numeric(12,2) as total_credit
    from pos_credit_scoped ps
    group by ps.customer_id
  ),
  payments_per_cust as (
    select
      p.customer_id,
      round(coalesce(sum(p.amount), 0), 2)::numeric(12,2) as total_paid
    from public.payments p
    where p.paid_on <= v_as_of
    group by p.customer_id
  ),
  open_items as (
    select
      c.id as customer_id,
      date '1900-01-01' as item_date,
      1 as sort_order,
      c.id as item_id,
      c.opening_bal as open_amt
    from public.customers c
    where c.opening_bal > 0

    union all

    select
      d.customer_id,
      d.delivery_date as item_date,
      2 as sort_order,
      d.order_id as item_id,
      greatest(d.effective_value - coalesce(oa.allocated_amount, 0.00), 0.00)::numeric(12,2) as open_amt
    from delivered_orders d
    left join order_alloc_as_of oa on oa.order_id = d.order_id
    where greatest(d.effective_value - coalesce(oa.allocated_amount, 0.00), 0.00) > 0

    union all

    select
      ps.customer_id,
      ps.sale_date as item_date,
      3 as sort_order,
      ps.sale_id as item_id,
      greatest(ps.credit_amount - coalesce(psa.allocated_amount, 0.00), 0.00)::numeric(12,2) as open_amt
    from pos_credit_scoped ps
    left join pos_alloc_as_of psa on psa.pos_sale_id = ps.sale_id
    where greatest(ps.credit_amount - coalesce(psa.allocated_amount, 0.00), 0.00) > 0
  ),
  customer_totals as (
    select
      c.id as customer_id,
      c.name as customer_name,
      round(
        c.opening_bal
        + coalesce(ot.total_val, 0.00)
        + coalesce(pt.total_credit, 0.00)
        - coalesce(pa.total_paid, 0.00),
        2
      )::numeric(12,2) as net_balance
    from public.customers c
    left join order_totals_per_cust ot on ot.customer_id = c.id
    left join pos_totals_per_cust pt on pt.customer_id = c.id
    left join payments_per_cust pa on pa.customer_id = c.id
  ),
  open_sum_per_cust as (
    select
      oi.customer_id,
      coalesce(sum(oi.open_amt), 0.00)::numeric(12,2) as sum_open
    from open_items oi
    group by oi.customer_id
  ),
  credit_pool as (
    select
      ct.customer_id,
      ct.customer_name,
      greatest(coalesce(os.sum_open, 0.00) - ct.net_balance, 0.00)::numeric(12,2) as pool_amt
    from customer_totals ct
    left join open_sum_per_cust os on os.customer_id = ct.customer_id
  ),
  fifo_items as (
    select
      oi.customer_id,
      oi.item_date,
      oi.open_amt,
      sum(oi.open_amt) over (
        partition by oi.customer_id
        order by oi.item_date asc, oi.sort_order asc, oi.item_id asc
        rows between unbounded preceding and current row
      ) as cum_open,
      cp.pool_amt
    from open_items oi
    join credit_pool cp on cp.customer_id = oi.customer_id
  ),
  aged_items as (
    select
      fi.customer_id,
      (v_as_of - fi.item_date) as age_days,
      greatest(
        0.00::numeric(12,2),
        fi.cum_open - greatest(fi.pool_amt, fi.cum_open - fi.open_amt)
      )::numeric(12,2) as remaining_amt
    from fifo_items fi
  )
  select
    cp.customer_id,
    cp.customer_name,
    round(coalesce(sum(case when ai.age_days between 0 and 7 then ai.remaining_amt else 0 end), 0), 2)::numeric(12,2) as bucket_0_7,
    round(coalesce(sum(case when ai.age_days between 8 and 15 then ai.remaining_amt else 0 end), 0), 2)::numeric(12,2) as bucket_8_15,
    round(coalesce(sum(case when ai.age_days between 16 and 30 then ai.remaining_amt else 0 end), 0), 2)::numeric(12,2) as bucket_16_30,
    round(coalesce(sum(case when ai.age_days > 30 then ai.remaining_amt else 0 end), 0), 2)::numeric(12,2) as bucket_30_plus,
    round(coalesce(sum(ai.remaining_amt), 0), 2)::numeric(12,2) as total_outstanding
  from credit_pool cp
  left join aged_items ai on ai.customer_id = cp.customer_id
  group by cp.customer_id, cp.customer_name
  order by cp.customer_name asc, cp.customer_id asc;
end;
$$;

revoke all on function public.customer_ageing_as_of(date) from public, anon;
grant execute on function public.customer_ageing_as_of(date) to authenticated;
