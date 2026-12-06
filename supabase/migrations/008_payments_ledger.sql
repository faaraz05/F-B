-- Week 4 Database Migration (Part 1): Payments, Payment Allocations,
-- Customer Balance/Ledger/Ageing/Credit Views, RPCs, RLS, and Audit Triggers

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table public.payments (
  id bigint generated always as identity primary key,
  customer_id bigint not null references public.customers(id),
  paid_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  amount numeric(12,2) not null check (amount > 0),
  mode text not null check (mode in ('cash', 'bank', 'UPI')),
  reference text,
  received_by uuid not null default auth.uid() references auth.users(id),
  handed_over boolean not null default true,
  handed_over_at timestamptz,
  handed_over_by uuid references auth.users(id),
  client_request_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payment_allocations (
  id bigint generated always as identity primary key,
  payment_id bigint not null references public.payments(id) on delete cascade,
  order_id bigint references public.orders(id),
  pos_sale_id bigint,
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not (order_id is not null and pos_sale_id is not null)),
  check (order_id is not null or pos_sale_id is not null)
);

-- Indexes
create index idx_payments_customer_id on public.payments (customer_id);
create index idx_payments_paid_on on public.payments (paid_on desc);
create index idx_payments_received_by on public.payments (received_by);
create index idx_payments_unhanded on public.payments (handed_over) where handed_over = false;
create index idx_payment_allocations_payment_id on public.payment_allocations (payment_id);
create index idx_payment_allocations_order_id on public.payment_allocations (order_id) where order_id is not null;
create index idx_payment_allocations_pos_sale_id on public.payment_allocations (pos_sale_id) where pos_sale_id is not null;

-- ---------------------------------------------------------------------------
-- 2. updated_at & Audit Triggers
-- ---------------------------------------------------------------------------
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function app.set_updated_at();

create trigger trg_payment_allocations_updated_at
  before update on public.payment_allocations
  for each row execute function app.set_updated_at();

create trigger trg_payments_log_activity
  after insert or update on public.payments
  for each row execute function app.log_activity();

create trigger trg_payment_allocations_log_activity
  after insert or update on public.payment_allocations
  for each row execute function app.log_activity();

-- ---------------------------------------------------------------------------
-- 3. Row Level Security & Direct-Write Revocations (§7.2)
-- ---------------------------------------------------------------------------
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;

revoke insert, update, delete, truncate on public.payments from public, anon, authenticated;
revoke insert, update, delete, truncate on public.payment_allocations from public, anon, authenticated;

-- Owner & Accountant see all payments; Sales sees only payments received by themselves
create policy payments_select_authenticated
  on public.payments for select to authenticated
  using (
    app.current_role() in ('owner', 'accountant')
    or (app.current_role() = 'sales' and received_by = auth.uid())
  );

create policy payment_allocations_select_authenticated
  on public.payment_allocations for select to authenticated
  using (
    app.current_role() in ('owner', 'accountant')
    or (
      app.current_role() = 'sales'
      and exists (
        select 1
        from public.payments p
        where p.id = payment_id
          and p.received_by = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 4. Internal Aggregation Helpers (used by security_invoker views so Sales
--    can view accurate order payment status & customer balance due without
--    bypassing RLS on raw payments / payment_allocations / pos_sales tables)
-- ---------------------------------------------------------------------------

create or replace function app.order_allocation_totals()
returns table (
  order_id bigint,
  allocated_amount numeric(12,2)
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.current_role() not in ('owner', 'accountant', 'sales') then
    raise exception 'forbidden: authenticated ERP role required' using errcode = '42501';
  end if;

  return query
  select
    pa.order_id,
    round(coalesce(sum(pa.amount), 0), 2)::numeric(12,2) as allocated_amount
  from public.payment_allocations pa
  where pa.order_id is not null
  group by pa.order_id;
end;
$$;

revoke all on function app.order_allocation_totals() from public, anon;
grant execute on function app.order_allocation_totals() to authenticated;

create or replace function app.customer_balance_summary()
returns table (
  customer_id bigint,
  customer_name text,
  customer_type text,
  route_id bigint,
  credit_limit numeric(12,2),
  opening_bal numeric(12,2),
  delivered_order_value numeric(12,2),
  pos_credit_sales numeric(12,2),
  payments_total numeric(12,2),
  balance numeric(12,2)
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.current_role() not in ('owner', 'accountant', 'sales') then
    raise exception 'forbidden: authenticated ERP role required' using errcode = '42501';
  end if;

  return query
  with delivered_orders as (
    select
      ov.customer_id,
      round(coalesce(sum(ov.effective_value), 0), 2)::numeric(12,2) as delivered_order_value
    from public.v_order_value ov
    where ov.status = 'Delivered'
    group by ov.customer_id
  ),
  paid as (
    select
      p.customer_id,
      round(coalesce(sum(p.amount), 0), 2)::numeric(12,2) as payments_total
    from public.payments p
    group by p.customer_id
  )
  select
    c.id as customer_id,
    c.name as customer_name,
    c.type as customer_type,
    c.route_id,
    c.credit_limit,
    c.opening_bal,
    coalesce(do_val.delivered_order_value, 0.00)::numeric(12,2) as delivered_order_value,
    0.00::numeric(12,2) as pos_credit_sales,
    coalesce(pd.payments_total, 0.00)::numeric(12,2) as payments_total,
    round(
      c.opening_bal
      + coalesce(do_val.delivered_order_value, 0.00)
      + 0.00
      - coalesce(pd.payments_total, 0.00),
      2
    )::numeric(12,2) as balance
  from public.customers c
  left join delivered_orders do_val on do_val.customer_id = c.id
  left join paid pd on pd.customer_id = c.id;
end;
$$;

revoke all on function app.customer_balance_summary() from public, anon;
grant execute on function app.customer_balance_summary() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Views (security_invoker = true)
-- ---------------------------------------------------------------------------

create or replace view public.v_order_payment_status
with (security_invoker = true) as
select
  ov.order_id,
  ov.customer_id,
  ov.effective_value,
  coalesce(oa.allocated_amount, 0.00)::numeric(12,2) as allocated_amount,
  greatest(ov.effective_value - coalesce(oa.allocated_amount, 0.00), 0.00)::numeric(12,2) as outstanding,
  case
    when ov.status = 'Cancelled' then 'unpaid'
    when ov.effective_value = 0 then 'paid'
    when coalesce(oa.allocated_amount, 0.00) >= ov.effective_value then 'paid'
    when coalesce(oa.allocated_amount, 0.00) > 0 then 'partial'
    else 'unpaid'
  end as payment_status
from public.v_order_value ov
left join app.order_allocation_totals() oa on oa.order_id = ov.order_id
where app.current_role() in ('owner', 'accountant', 'sales');

revoke all on public.v_order_payment_status from public, anon;
grant select on public.v_order_payment_status to authenticated;

-- Customer Balance Formula & Why Returns Are NOT Subtracted Twice:
--
--   balance = opening_bal + delivered_order_value + pos_credit_sales - payments_total
--
-- Why accepted delivery returns are NOT subtracted again here:
--   In PRD §5 rule 5, "delivered order value - accepted returns" is expressed at
--   the line level by `v_order_value.effective_value`, which calculates:
--     SUM(di.delivered * oi.unit_price)
--   Because `di.delivered` is ALREADY net of `di.returned` (the returned units
--   were never counted in `di.delivered`), `delivered_order_value` already
--   excludes accepted returns. Subtracting returns a second time would
--   double-count every return and understate customer dues.
--
-- Worked example:
--   - Customer starts with opening_bal = 500.00
--   - Order for 100 chapathis @ 6.00 = 600.00 ordered value
--   - At delivery: 80 delivered, 20 returned -> effective_value = 80 * 6.00 = 480.00
--   - POS credit sale unpaid portion: 200.00
--   - Customer pays 300.00 via record_payment
--   - balance = 500.00 + 480.00 + 200.00 - 300.00 = 880.00
--     (NOT 880 - 120 = 760; the 120 return was already excluded from 600 -> 480)
create or replace view public.v_customer_balance
with (security_invoker = true) as
select
  s.customer_id,
  s.customer_name,
  s.customer_type,
  s.route_id,
  s.credit_limit,
  s.opening_bal,
  s.delivered_order_value,
  s.pos_credit_sales,
  s.payments_total,
  s.balance
from (select 1 where app.current_role() in ('owner', 'accountant')) guard
cross join lateral app.customer_balance_summary() s;

revoke all on public.v_customer_balance from public, anon;
grant select on public.v_customer_balance to authenticated;

-- Sales-accessible balance view: exposes only customer identity, credit_limit, and balance due
create or replace view public.v_customer_balance_basic
with (security_invoker = true) as
select
  s.customer_id,
  s.customer_name,
  s.credit_limit,
  s.balance
from (select 1 where app.current_role() in ('owner', 'accountant', 'sales')) guard
cross join lateral app.customer_balance_summary() s;

revoke all on public.v_customer_balance_basic from public, anon;
grant select on public.v_customer_balance_basic to authenticated;

-- Chronological customer ledger (owner & accountant only)
create or replace view public.v_customer_ledger
with (security_invoker = true) as
with earliest_txn as (
  select
    customer_id,
    min(txn_date) as min_date
  from (
    select o.customer_id, o.delivery_date as txn_date
    from public.orders o
    where o.status <> 'Cancelled'
    union all
    select p.customer_id, p.paid_on as txn_date
    from public.payments p
  ) t
  group by customer_id
),
entries as (
  select
    c.id as customer_id,
    least((c.created_at at time zone 'Asia/Kolkata')::date, coalesce(et.min_date, (c.created_at at time zone 'Asia/Kolkata')::date)) as entry_date,
    1 as sort_order,
    c.id as entry_id,
    'opening_balance'::text as entry_type,
    'Opening Balance'::text as reference,
    greatest(c.opening_bal, 0.00)::numeric(12,2) as debit,
    greatest(-c.opening_bal, 0.00)::numeric(12,2) as credit,
    c.created_at
  from public.customers c
  left join earliest_txn et on et.customer_id = c.id
  where c.opening_bal <> 0

  union all

  select
    o.customer_id,
    o.delivery_date as entry_date,
    2 as sort_order,
    o.id as entry_id,
    'order'::text as entry_type,
    ('Order #' || o.id || case when o.status <> 'Delivered' then ' (' || o.status || ')' else '' end)::text as reference,
    ov.effective_value as debit,
    0.00::numeric(12,2) as credit,
    o.created_at
  from public.orders o
  join public.v_order_value ov on ov.order_id = o.id
  where o.status <> 'Cancelled'

  union all

  select
    p.customer_id,
    p.paid_on as entry_date,
    4 as sort_order,
    p.id as entry_id,
    'payment'::text as entry_type,
    coalesce(nullif(btrim(p.reference), ''), upper(p.mode) || ' Payment #' || p.id)::text as reference,
    0.00::numeric(12,2) as debit,
    p.amount as credit,
    p.created_at
  from public.payments p
)
select
  e.customer_id,
  e.entry_date,
  e.sort_order,
  e.entry_id,
  e.entry_type,
  e.reference,
  e.debit,
  e.credit,
  round(
    sum(e.debit - e.credit) over (
      partition by e.customer_id
      order by e.entry_date asc, e.sort_order asc, e.entry_id asc
      rows between unbounded preceding and current row
    ),
    2
  )::numeric(12,2) as running_balance,
  e.created_at
from entries e
where app.current_role() in ('owner', 'accountant');

revoke all on public.v_customer_ledger from public, anon;
grant select on public.v_customer_ledger to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Ageing Function & View (oldest-unpaid FIFO for unallocated payments)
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
  open_items as (
    -- Positive opening balance is the oldest brought-forward item (aged > 30 days)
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
      o.customer_id,
      o.delivery_date as item_date,
      2 as sort_order,
      o.id as item_id,
      greatest(ov.effective_value - coalesce(oa.allocated_amount, 0.00), 0.00)::numeric(12,2) as open_amt
    from public.orders o
    join public.v_order_value ov on ov.order_id = o.id
    left join order_alloc_as_of oa on oa.order_id = o.id
    where o.status = 'Delivered'
      and o.delivery_date <= v_as_of
      and greatest(ov.effective_value - coalesce(oa.allocated_amount, 0.00), 0.00) > 0
  ),
  customer_totals as (
    select
      c.id as customer_id,
      c.name as customer_name,
      round(
        c.opening_bal
        + coalesce((
            select sum(ov.effective_value)
            from public.orders o
            join public.v_order_value ov on ov.order_id = o.id
            where o.customer_id = c.id
              and o.status = 'Delivered'
              and o.delivery_date <= v_as_of
          ), 0.00)
        - coalesce((
            select sum(p.amount)
            from public.payments p
            where p.customer_id = c.id
              and p.paid_on <= v_as_of
          ), 0.00),
        2
      )::numeric(12,2) as net_balance
    from public.customers c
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
  order by cp.customer_id;
end;
$$;

revoke all on function public.customer_ageing_as_of(date) from public, anon;
grant execute on function public.customer_ageing_as_of(date) to authenticated;

create or replace view public.v_customer_ageing
with (security_invoker = true) as
select a.*
from (
  select (now() at time zone 'Asia/Kolkata')::date as as_of
  where app.current_role() in ('owner', 'accountant')
) d
cross join lateral public.customer_ageing_as_of(d.as_of) a;

revoke all on public.v_customer_ageing from public, anon;
grant select on public.v_customer_ageing to authenticated;

create or replace view public.v_credit_report
with (security_invoker = true) as
select
  b.customer_id,
  b.customer_name,
  b.customer_type,
  b.route_id,
  b.credit_limit,
  b.balance,
  (b.balance - b.credit_limit)::numeric(12,2) as over_limit_by
from public.v_customer_balance b
where b.credit_limit > 0
  and b.balance > b.credit_limit
  and app.current_role() in ('owner', 'accountant');

revoke all on public.v_credit_report from public, anon;
grant select on public.v_credit_report to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Business RPCs (SECURITY DEFINER, SET search_path = '', app.current_role())
-- ---------------------------------------------------------------------------

create or replace function public.check_credit(
  p_customer_id bigint,
  p_extra_amount numeric default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_balance numeric(12,2);
  v_limit numeric(12,2);
  v_extra numeric(12,2);
  v_would_exceed boolean;
begin
  if app.current_role() not in ('owner', 'accountant', 'sales') then
    raise exception 'forbidden: authenticated ERP role required' using errcode = '42501';
  end if;

  select s.balance, s.credit_limit
  into v_balance, v_limit
  from app.customer_balance_summary() s
  where s.customer_id = p_customer_id;

  if not found then
    raise exception 'customer not found';
  end if;

  v_extra := round(coalesce(p_extra_amount, 0), 2);
  v_would_exceed := (v_limit > 0 and (v_balance + v_extra) > v_limit);

  return jsonb_build_object(
    'would_exceed', v_would_exceed,
    'balance', v_balance,
    'limit', v_limit
  );
end;
$$;

revoke all on function public.check_credit(bigint, numeric) from public, anon;
grant execute on function public.check_credit(bigint, numeric) to authenticated;

create or replace function public.record_payment(
  p_customer_id bigint,
  p_amount numeric,
  p_mode text,
  p_paid_on date default null,
  p_reference text default null,
  p_allocations jsonb default '[]'::jsonb,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_existing_id bigint;
  v_amount numeric(12,2);
  v_paid_on date;
  v_allocations jsonb;
  v_alloc_sum numeric(12,2) := 0;
  v_handed_over boolean;
  v_payment_id bigint;
  v_alloc record;
  v_alloc_amt numeric(12,2);
  v_order public.orders%rowtype;
  v_effective_value numeric(12,2);
  v_already_allocated numeric(12,2);
  v_outstanding numeric(12,2);
begin
  v_role := app.current_role();
  if v_role not in ('owner', 'accountant', 'sales') then
    raise exception 'forbidden: authenticated ERP role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.payments
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_mode is null or p_mode not in ('cash', 'bank', 'UPI') then
    raise exception 'mode must be cash, bank, or UPI';
  end if;

  if v_role = 'sales' and p_mode <> 'cash' then
    raise exception 'forbidden: sales role may only record cash payments' using errcode = '42501';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be greater than zero';
  end if;
  v_amount := round(p_amount, 2);

  if not exists (select 1 from public.customers where id = p_customer_id) then
    raise exception 'customer not found';
  end if;

  v_paid_on := coalesce(p_paid_on, (now() at time zone 'Asia/Kolkata')::date);
  v_allocations := coalesce(p_allocations, '[]'::jsonb);
  if jsonb_typeof(v_allocations) <> 'array' then
    raise exception 'allocations must be a JSON array';
  end if;

  v_handed_over := not (v_role = 'sales' and p_mode = 'cash');

  insert into public.payments (
    customer_id,
    paid_on,
    amount,
    mode,
    reference,
    received_by,
    handed_over,
    handed_over_at,
    handed_over_by,
    client_request_id
  )
  values (
    p_customer_id,
    v_paid_on,
    v_amount,
    p_mode,
    nullif(btrim(coalesce(p_reference, '')), ''),
    auth.uid(),
    v_handed_over,
    case when v_handed_over then now() else null end,
    case when v_handed_over then auth.uid() else null end,
    p_client_request_id
  )
  returning id into v_payment_id;

  for v_alloc in
    select order_id, pos_sale_id, amount
    from jsonb_to_recordset(v_allocations) as x(order_id bigint, pos_sale_id bigint, amount numeric)
  loop
    if v_alloc.amount is null or v_alloc.amount <= 0 then
      raise exception 'each allocation requires amount > 0';
    end if;

    v_alloc_amt := round(v_alloc.amount, 2);
    v_alloc_sum := v_alloc_sum + v_alloc_amt;

    if v_alloc_sum > v_amount then
      raise exception 'allocations total (%) exceeds payment amount (%)', v_alloc_sum, v_amount;
    end if;

    if (v_alloc.order_id is null) = (v_alloc.pos_sale_id is null) then
      raise exception 'each allocation must specify exactly one of order_id or pos_sale_id';
    end if;

    if v_alloc.order_id is not null then
      select * into v_order
      from public.orders
      where id = v_alloc.order_id
      for update;

      if not found then
        raise exception 'order % not found', v_alloc.order_id;
      end if;

      if v_order.customer_id <> p_customer_id then
        raise exception 'order % does not belong to customer %', v_alloc.order_id, p_customer_id;
      end if;

      if v_order.status = 'Cancelled' then
        raise exception 'cannot allocate payment to cancelled order %', v_alloc.order_id;
      end if;

      select ov.effective_value
      into v_effective_value
      from public.v_order_value ov
      where ov.order_id = v_alloc.order_id;

      select coalesce(sum(pa.amount), 0)
      into v_already_allocated
      from public.payment_allocations pa
      where pa.order_id = v_alloc.order_id;

      v_outstanding := greatest(coalesce(v_effective_value, 0) - v_already_allocated, 0);
      if v_alloc_amt > v_outstanding then
        raise exception 'allocation (%) exceeds order % outstanding (%)', v_alloc_amt, v_alloc.order_id, v_outstanding;
      end if;

      insert into public.payment_allocations (payment_id, order_id, amount)
      values (v_payment_id, v_alloc.order_id, v_alloc_amt);
    else
      raise exception 'POS sales are not enabled in this migration';
    end if;
  end loop;

  return v_payment_id;
end;
$$;

revoke all on function public.record_payment(bigint, numeric, text, date, text, jsonb, uuid) from public, anon;
grant execute on function public.record_payment(bigint, numeric, text, date, text, jsonb, uuid) to authenticated;

create or replace function public.allocate_payment(
  p_payment_id bigint,
  p_allocations jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_already_allocated numeric(12,2);
  v_remaining numeric(12,2);
  v_alloc_sum numeric(12,2) := 0;
  v_alloc record;
  v_alloc_amt numeric(12,2);
  v_order public.orders%rowtype;
  v_effective_value numeric(12,2);
  v_target_allocated numeric(12,2);
  v_outstanding numeric(12,2);
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  select * into v_payment
  from public.payments
  where id = p_payment_id
  for update;

  if not found then
    raise exception 'payment not found';
  end if;

  if p_allocations is null or jsonb_typeof(p_allocations) <> 'array' or jsonb_array_length(p_allocations) = 0 then
    raise exception 'allocations must be a non-empty JSON array';
  end if;

  select coalesce(sum(pa.amount), 0)
  into v_already_allocated
  from public.payment_allocations pa
  where pa.payment_id = p_payment_id;

  v_remaining := v_payment.amount - v_already_allocated;

  for v_alloc in
    select order_id, pos_sale_id, amount
    from jsonb_to_recordset(p_allocations) as x(order_id bigint, pos_sale_id bigint, amount numeric)
  loop
    if v_alloc.amount is null or v_alloc.amount <= 0 then
      raise exception 'each allocation requires amount > 0';
    end if;

    v_alloc_amt := round(v_alloc.amount, 2);
    v_alloc_sum := v_alloc_sum + v_alloc_amt;

    if v_alloc_sum > v_remaining then
      raise exception 'allocations total (%) exceeds unallocated payment amount (%)', v_alloc_sum, v_remaining;
    end if;

    if (v_alloc.order_id is null) = (v_alloc.pos_sale_id is null) then
      raise exception 'each allocation must specify exactly one of order_id or pos_sale_id';
    end if;

    if v_alloc.order_id is not null then
      select * into v_order
      from public.orders
      where id = v_alloc.order_id
      for update;

      if not found then
        raise exception 'order % not found', v_alloc.order_id;
      end if;

      if v_order.customer_id <> v_payment.customer_id then
        raise exception 'order % does not belong to customer %', v_alloc.order_id, v_payment.customer_id;
      end if;

      if v_order.status = 'Cancelled' then
        raise exception 'cannot allocate payment to cancelled order %', v_alloc.order_id;
      end if;

      select ov.effective_value
      into v_effective_value
      from public.v_order_value ov
      where ov.order_id = v_alloc.order_id;

      select coalesce(sum(pa.amount), 0)
      into v_target_allocated
      from public.payment_allocations pa
      where pa.order_id = v_alloc.order_id;

      v_outstanding := greatest(coalesce(v_effective_value, 0) - v_target_allocated, 0);
      if v_alloc_amt > v_outstanding then
        raise exception 'allocation (%) exceeds order % outstanding (%)', v_alloc_amt, v_alloc.order_id, v_outstanding;
      end if;

      insert into public.payment_allocations (payment_id, order_id, amount)
      values (p_payment_id, v_alloc.order_id, v_alloc_amt);
    else
      raise exception 'POS sales are not enabled in this migration';
    end if;
  end loop;
end;
$$;

revoke all on function public.allocate_payment(bigint, jsonb) from public, anon;
grant execute on function public.allocate_payment(bigint, jsonb) to authenticated;

create or replace function public.receive_cash_handover(
  p_payment_ids bigint[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated integer;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_payment_ids is null or coalesce(array_length(p_payment_ids, 1), 0) = 0 then
    return 0;
  end if;

  if exists (
    select 1
    from public.payments p
    where p.id = any(p_payment_ids)
      and p.mode <> 'cash'
  ) then
    raise exception 'only cash payments can be marked handed over';
  end if;

  update public.payments
  set handed_over = true,
      handed_over_at = now(),
      handed_over_by = auth.uid()
  where id = any(p_payment_ids)
    and mode = 'cash'
    and handed_over = false;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.receive_cash_handover(bigint[]) from public, anon;
grant execute on function public.receive_cash_handover(bigint[]) to authenticated;

create or replace function public.set_opening_balance(
  p_customer_id bigint,
  p_amount numeric,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text;
  v_old_bal numeric(12,2);
  v_new_bal numeric(12,2);
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'reason is mandatory for opening balance changes';
  end if;

  if p_amount is null then
    raise exception 'amount is required';
  end if;
  v_new_bal := round(p_amount, 2);

  select opening_bal into v_old_bal
  from public.customers
  where id = p_customer_id
  for update;

  if not found then
    raise exception 'customer not found';
  end if;

  update public.customers
  set opening_bal = v_new_bal
  where id = p_customer_id;

  insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
  values (
    auth.uid(),
    'UPDATE',
    'customers',
    p_customer_id::text,
    jsonb_build_object(
      'opening_bal', jsonb_build_object('old', v_old_bal, 'new', v_new_bal),
      'reason', v_reason
    ),
    now()
  );
end;
$$;

revoke all on function public.set_opening_balance(bigint, numeric, text) from public, anon;
grant execute on function public.set_opening_balance(bigint, numeric, text) to authenticated;
