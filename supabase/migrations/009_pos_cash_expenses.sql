-- Week 4 Database Migration (Part 2): POS Counter Sales, Cash Closings,
-- Expenses, Channel/Cash Summary Views, RPCs, RLS, and Ledger/Ageing Updates

-- ---------------------------------------------------------------------------
-- 1. Sequence
-- ---------------------------------------------------------------------------
create sequence if not exists public.pos_bill_no_seq start with 1 increment by 1;
revoke all on sequence public.pos_bill_no_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

create table public.pos_sales (
  id bigint generated always as identity primary key,
  bill_no text not null unique,
  sale_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  customer_id bigint references public.customers(id),
  total numeric(12,2) not null check (total >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  credit_amount numeric(12,2) not null default 0 check (credit_amount >= 0),
  pay_status text not null check (pay_status in ('paid', 'partial', 'unpaid', 'void')),
  voided_at timestamptz,
  voided_on date,
  voided_by uuid references auth.users(id),
  void_reason text,
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    pay_status <> 'void'
    or (void_reason is not null and btrim(void_reason) <> '' and voided_on is not null)
  )
);

create table public.pos_sale_items (
  id bigint generated always as identity primary key,
  sale_id bigint not null references public.pos_sales(id) on delete cascade,
  product_id bigint not null references public.products(id),
  qty integer not null check (qty > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.pos_payments (
  id bigint generated always as identity primary key,
  sale_id bigint not null references public.pos_sales(id) on delete cascade,
  mode text not null check (mode in ('cash', 'UPI')),
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cash_closings (
  id bigint generated always as identity primary key,
  closing_date date not null unique,
  opening_float numeric(12,2) not null check (opening_float >= 0),
  float_change_reason text,
  expected_cash numeric(12,2) not null,
  actual_cash numeric(12,2) not null check (actual_cash >= 0),
  diff numeric(12,2) not null,
  closed_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.expense_categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.expense_categories (name, active)
values
  ('Wages', true),
  ('Gas', true),
  ('Transport', true),
  ('Rent', true)
on conflict (name) do nothing;

create table public.expenses (
  id bigint generated always as identity primary key,
  category_id bigint not null references public.expense_categories(id),
  amount numeric(12,2) not null check (amount > 0),
  payment_mode text not null default 'cash' check (payment_mode in ('cash', 'UPI', 'bank')),
  spent_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  note text,
  user_id uuid not null default auth.uid() references auth.users(id),
  client_request_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Link payment_allocations.pos_sale_id -> pos_sales(id)
alter table public.payment_allocations
  add constraint payment_allocations_pos_sale_id_fkey
  foreign key (pos_sale_id) references public.pos_sales(id);

-- Indexes
create index idx_pos_sales_sale_date on public.pos_sales (sale_date desc);
create index idx_pos_sales_customer_id on public.pos_sales (customer_id) where customer_id is not null;
create index idx_pos_sales_voided_on on public.pos_sales (voided_on) where voided_on is not null;
create index idx_pos_sales_pay_status on public.pos_sales (pay_status);
create index idx_pos_sale_items_sale_id on public.pos_sale_items (sale_id);
create index idx_pos_sale_items_product_id on public.pos_sale_items (product_id);
create index idx_pos_payments_sale_id on public.pos_payments (sale_id);
create index idx_cash_closings_date on public.cash_closings (closing_date desc);
create index idx_expenses_spent_on on public.expenses (spent_on desc);
create index idx_expenses_category_id on public.expenses (category_id);

-- ---------------------------------------------------------------------------
-- 3. updated_at, Immutability (D-05), and Audit Triggers
-- ---------------------------------------------------------------------------
create trigger trg_pos_sales_updated_at
  before update on public.pos_sales
  for each row execute function app.set_updated_at();

create trigger trg_pos_sale_items_updated_at
  before update on public.pos_sale_items
  for each row execute function app.set_updated_at();

create trigger trg_pos_payments_updated_at
  before update on public.pos_payments
  for each row execute function app.set_updated_at();

create trigger trg_cash_closings_updated_at
  before update on public.cash_closings
  for each row execute function app.set_updated_at();

create trigger trg_expense_categories_updated_at
  before update on public.expense_categories
  for each row execute function app.set_updated_at();

create trigger trg_expenses_updated_at
  before update on public.expenses
  for each row execute function app.set_updated_at();

-- D-05: A closed day's cash_closings row is never changed or deleted
create or replace function app.prevent_cash_closing_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'cash_closings is immutable; % is not allowed', tg_op;
end;
$$;

create trigger trg_cash_closings_immutable
  before update or delete on public.cash_closings
  for each row execute function app.prevent_cash_closing_mutation();

-- Enhance app.log_activity() so pos_sales void logs original_sale_date (D-05)
create or replace function app.log_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changes jsonb := '{}'::jsonb;
  v_old jsonb;
  v_new jsonb;
  v_key text;
begin
  if tg_op = 'INSERT' then
    if tg_table_name = 'purchases' then
      v_changes := jsonb_build_object(
        'supplier_id', new.supplier_id,
        'bill_no', new.bill_no,
        'purchase_date', new.purchase_date,
        'total', new.total
      );
    elsif tg_table_name = 'product_prices' then
      v_changes := jsonb_build_object(
        'product_id', new.product_id,
        'price', new.price
      );
    elsif tg_table_name = 'customer_prices' then
      v_changes := jsonb_build_object(
        'customer_id', new.customer_id,
        'product_id', new.product_id,
        'price', new.price,
        'active', new.active
      );
    elsif tg_table_name = 'raw_material_movements' then
      v_changes := jsonb_build_object(
        'material_id', new.material_id,
        'qty', new.qty,
        'type', new.type,
        'reason', new.reason
      );
    elsif tg_table_name = 'finished_goods_movements' then
      v_changes := jsonb_build_object(
        'product_id', new.product_id,
        'qty', new.qty,
        'type', new.type,
        'reason', new.reason
      );
    else
      v_changes := to_jsonb(new) - 'created_at' - 'updated_at';
    end if;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old) - 'created_at' - 'updated_at';
    v_new := to_jsonb(new) - 'created_at' - 'updated_at';
    for v_key in select jsonb_object_keys(v_new)
    loop
      if (v_old -> v_key) is distinct from (v_new -> v_key) then
        v_changes := v_changes || jsonb_build_object(
          v_key,
          jsonb_build_object('old', v_old -> v_key, 'new', v_new -> v_key)
        );
      end if;
    end loop;

    if tg_table_name = 'pos_sales' and (v_new ->> 'pay_status') = 'void' then
      v_changes := v_changes || jsonb_build_object('original_sale_date', v_old -> 'sale_date');
    end if;
  end if;

  insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce(new.id, old.id)::text,
    v_changes,
    now()
  );

  return null;
end;
$$;

create trigger trg_pos_sales_log_activity
  after insert or update on public.pos_sales
  for each row execute function app.log_activity();

create trigger trg_cash_closings_log_activity
  after insert on public.cash_closings
  for each row execute function app.log_activity();

create trigger trg_expenses_log_activity
  after insert or update on public.expenses
  for each row execute function app.log_activity();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security & Direct-Write Revocations (§7.2)
-- ---------------------------------------------------------------------------
alter table public.pos_sales enable row level security;
alter table public.pos_sale_items enable row level security;
alter table public.pos_payments enable row level security;
alter table public.cash_closings enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses enable row level security;

revoke insert, update, delete, truncate on public.pos_sales from public, anon, authenticated;
revoke insert, update, delete, truncate on public.pos_sale_items from public, anon, authenticated;
revoke insert, update, delete, truncate on public.pos_payments from public, anon, authenticated;
revoke insert, update, delete, truncate on public.cash_closings from public, anon, authenticated;
revoke insert, update, delete, truncate on public.expenses from public, anon, authenticated;

-- Owner & Accountant ONLY; Sales has zero access
create policy pos_sales_select_owner_accountant
  on public.pos_sales for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy pos_sale_items_select_owner_accountant
  on public.pos_sale_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy pos_payments_select_owner_accountant
  on public.pos_payments for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy cash_closings_select_owner_accountant
  on public.cash_closings for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy expenses_select_owner_accountant
  on public.expenses for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- expense_categories: R/W for owner & accountant
create policy expense_categories_select_owner_accountant
  on public.expense_categories for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy expense_categories_insert_owner_accountant
  on public.expense_categories for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant'));

create policy expense_categories_update_owner_accountant
  on public.expense_categories for update to authenticated
  using (app.current_role() in ('owner', 'accountant'))
  with check (app.current_role() in ('owner', 'accountant'));

create policy expense_categories_delete_owner_accountant
  on public.expense_categories for delete to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- ---------------------------------------------------------------------------
-- 5. Update 008 Helpers, Views, and Payment RPCs for POS Credit Sales
-- ---------------------------------------------------------------------------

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
  pos_credits as (
    select
      ps.customer_id,
      round(coalesce(sum(ps.credit_amount), 0), 2)::numeric(12,2) as pos_credit_sales
    from public.pos_sales ps
    where ps.customer_id is not null
      and ps.pay_status <> 'void'
    group by ps.customer_id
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
    coalesce(pc.pos_credit_sales, 0.00)::numeric(12,2) as pos_credit_sales,
    coalesce(pd.payments_total, 0.00)::numeric(12,2) as payments_total,
    round(
      c.opening_bal
      + coalesce(do_val.delivered_order_value, 0.00)
      + coalesce(pc.pos_credit_sales, 0.00)
      - coalesce(pd.payments_total, 0.00),
      2
    )::numeric(12,2) as balance
  from public.customers c
  left join delivered_orders do_val on do_val.customer_id = c.id
  left join pos_credits pc on pc.customer_id = c.id
  left join paid pd on pd.customer_id = c.id;
end;
$$;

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
    select ps.customer_id, ps.sale_date as txn_date
    from public.pos_sales ps
    where ps.customer_id is not null
      and ps.pay_status <> 'void'
      and ps.credit_amount > 0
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
    ps.customer_id,
    ps.sale_date as entry_date,
    3 as sort_order,
    ps.id as entry_id,
    'pos_sale'::text as entry_type,
    ps.bill_no as reference,
    ps.credit_amount as debit,
    0.00::numeric(12,2) as credit,
    ps.created_at
  from public.pos_sales ps
  where ps.customer_id is not null
    and ps.pay_status <> 'void'
    and ps.credit_amount > 0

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

    union all

    select
      ps.customer_id,
      ps.sale_date as item_date,
      3 as sort_order,
      ps.id as item_id,
      greatest(ps.credit_amount - coalesce(psa.allocated_amount, 0.00), 0.00)::numeric(12,2) as open_amt
    from public.pos_sales ps
    left join pos_alloc_as_of psa on psa.pos_sale_id = ps.id
    where ps.customer_id is not null
      and ps.pay_status <> 'void'
      and ps.credit_amount > 0
      and ps.sale_date <= v_as_of
      and greatest(ps.credit_amount - coalesce(psa.allocated_amount, 0.00), 0.00) > 0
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
        + coalesce((
            select sum(ps.credit_amount)
            from public.pos_sales ps
            where ps.customer_id = c.id
              and ps.pay_status <> 'void'
              and ps.sale_date <= v_as_of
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
  v_pos_sale public.pos_sales%rowtype;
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
      select * into v_pos_sale
      from public.pos_sales
      where id = v_alloc.pos_sale_id
      for update;

      if not found then
        raise exception 'POS sale % not found', v_alloc.pos_sale_id;
      end if;

      if v_pos_sale.customer_id is distinct from p_customer_id then
        raise exception 'POS sale % does not belong to customer %', v_alloc.pos_sale_id, p_customer_id;
      end if;

      if v_pos_sale.pay_status = 'void' then
        raise exception 'cannot allocate payment to voided POS sale %', v_alloc.pos_sale_id;
      end if;

      select coalesce(sum(pa.amount), 0)
      into v_already_allocated
      from public.payment_allocations pa
      where pa.pos_sale_id = v_alloc.pos_sale_id;

      v_outstanding := greatest(v_pos_sale.credit_amount - v_already_allocated, 0);
      if v_alloc_amt > v_outstanding then
        raise exception 'allocation (%) exceeds POS sale % outstanding (%)', v_alloc_amt, v_alloc.pos_sale_id, v_outstanding;
      end if;

      insert into public.payment_allocations (payment_id, pos_sale_id, amount)
      values (v_payment_id, v_alloc.pos_sale_id, v_alloc_amt);
    end if;
  end loop;

  return v_payment_id;
end;
$$;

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
  v_pos_sale public.pos_sales%rowtype;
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
      select * into v_pos_sale
      from public.pos_sales
      where id = v_alloc.pos_sale_id
      for update;

      if not found then
        raise exception 'POS sale % not found', v_alloc.pos_sale_id;
      end if;

      if v_pos_sale.customer_id is distinct from v_payment.customer_id then
        raise exception 'POS sale % does not belong to customer %', v_alloc.pos_sale_id, v_payment.customer_id;
      end if;

      if v_pos_sale.pay_status = 'void' then
        raise exception 'cannot allocate payment to voided POS sale %', v_alloc.pos_sale_id;
      end if;

      select coalesce(sum(pa.amount), 0)
      into v_target_allocated
      from public.payment_allocations pa
      where pa.pos_sale_id = v_alloc.pos_sale_id;

      v_outstanding := greatest(v_pos_sale.credit_amount - v_target_allocated, 0);
      if v_alloc_amt > v_outstanding then
        raise exception 'allocation (%) exceeds POS sale % outstanding (%)', v_alloc_amt, v_alloc.pos_sale_id, v_outstanding;
      end if;

      insert into public.payment_allocations (payment_id, pos_sale_id, amount)
      values (p_payment_id, v_alloc.pos_sale_id, v_alloc_amt);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Day Cash Summary & Sales Channel Views (owner & accountant only)
-- ---------------------------------------------------------------------------

create or replace function public.v_day_cash_summary_for_date(
  p_date date default (now() at time zone 'Asia/Kolkata')::date
)
returns table (
  summary_date date,
  is_closed boolean,
  opening_float numeric(12,2),
  cash_pos_sales numeric(12,2),
  upi_pos_sales numeric(12,2),
  handed_over_cash_collections numeric(12,2),
  cash_expenses numeric(12,2),
  cash_voids_on_date numeric(12,2),
  upi_voids_on_date numeric(12,2),
  expected_cash numeric(12,2),
  actual_cash numeric(12,2),
  diff numeric(12,2),
  float_change_reason text,
  closed_by uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_date date;
  v_closing public.cash_closings%rowtype;
  v_has_closing boolean := false;
  v_opening_float numeric(12,2);
  v_cash_pos_sales numeric(12,2);
  v_upi_pos_sales numeric(12,2);
  v_handed_over_cash numeric(12,2);
  v_cash_expenses numeric(12,2);
  v_cash_voids numeric(12,2);
  v_upi_voids numeric(12,2);
  v_expected_cash numeric(12,2);
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);

  select * into v_closing
  from public.cash_closings cc
  where cc.closing_date = v_date;
  v_has_closing := found;

  if v_has_closing then
    v_opening_float := v_closing.opening_float;
  else
    select coalesce(
      (
        select cc2.actual_cash
        from public.cash_closings cc2
        where cc2.closing_date < v_date
        order by cc2.closing_date desc
        limit 1
      ),
      0.00
    )
    into v_opening_float;
  end if;

  select
    round(coalesce(sum(case when pp.mode = 'cash' then pp.amount else 0 end), 0), 2)::numeric(12,2),
    round(coalesce(sum(case when pp.mode = 'UPI' then pp.amount else 0 end), 0), 2)::numeric(12,2)
  into v_cash_pos_sales, v_upi_pos_sales
  from public.pos_payments pp
  join public.pos_sales ps on ps.id = pp.sale_id
  where ps.sale_date = v_date;

  -- D-07: Only cash collections handed over at the counter count in drawer cash.
  -- When collected directly by owner/accountant (received_by = handed_over_by),
  -- paid_on determines the cash day; when collected by sales and handed over later
  -- via receive_cash_handover, the handover date (IST) determines the cash day.
  select round(coalesce(sum(p.amount), 0), 2)::numeric(12,2)
  into v_handed_over_cash
  from public.payments p
  where p.mode = 'cash'
    and p.handed_over = true
    and (
      case
        when p.received_by is distinct from p.handed_over_by
          then (p.handed_over_at at time zone 'Asia/Kolkata')::date
        else p.paid_on
      end
    ) = v_date;

  -- D-09: Only cash expenses reduce expected cash
  select round(coalesce(sum(e.amount), 0), 2)::numeric(12,2)
  into v_cash_expenses
  from public.expenses e
  where e.payment_mode = 'cash'
    and e.spent_on = v_date;

  -- D-05: Cash/UPI refunds from voided bills are posted on voided_on
  select
    round(coalesce(sum(case when pp.mode = 'cash' then pp.amount else 0 end), 0), 2)::numeric(12,2),
    round(coalesce(sum(case when pp.mode = 'UPI' then pp.amount else 0 end), 0), 2)::numeric(12,2)
  into v_cash_voids, v_upi_voids
  from public.pos_payments pp
  join public.pos_sales ps on ps.id = pp.sale_id
  where ps.pay_status = 'void'
    and ps.voided_on = v_date;

  v_expected_cash := case
    when v_has_closing then v_closing.expected_cash
    else round(v_opening_float + v_cash_pos_sales + v_handed_over_cash - v_cash_expenses - v_cash_voids, 2)::numeric(12,2)
  end;

  return query
  select
    v_date,
    v_has_closing,
    v_opening_float,
    v_cash_pos_sales,
    v_upi_pos_sales,
    v_handed_over_cash,
    v_cash_expenses,
    v_cash_voids,
    v_upi_voids,
    v_expected_cash,
    case when v_has_closing then v_closing.actual_cash else null end,
    case when v_has_closing then v_closing.diff else null end,
    case when v_has_closing then v_closing.float_change_reason else null end,
    case when v_has_closing then v_closing.closed_by else null end;
end;
$$;

revoke all on function public.v_day_cash_summary_for_date(date) from public, anon;
grant execute on function public.v_day_cash_summary_for_date(date) to authenticated;

create or replace view public.v_day_cash_summary
with (security_invoker = true) as
with active_dates as (
  select (now() at time zone 'Asia/Kolkata')::date as d
  where app.current_role() in ('owner', 'accountant')
  union
  select cc.closing_date as d
  from public.cash_closings cc
  where app.current_role() in ('owner', 'accountant')
  union
  select ps.sale_date as d
  from public.pos_sales ps
  where app.current_role() in ('owner', 'accountant')
  union
  select ps.voided_on as d
  from public.pos_sales ps
  where ps.voided_on is not null
    and app.current_role() in ('owner', 'accountant')
  union
  select e.spent_on as d
  from public.expenses e
  where app.current_role() in ('owner', 'accountant')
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
    and app.current_role() in ('owner', 'accountant')
)
select s.*
from active_dates ad
cross join lateral public.v_day_cash_summary_for_date(ad.d) s
order by s.summary_date desc;

revoke all on public.v_day_cash_summary from public, anon;
grant select on public.v_day_cash_summary to authenticated;

create or replace view public.v_sales_summary_by_channel
with (security_invoker = true) as
with order_lines as (
  select
    o.delivery_date as sale_date,
    'order'::text as channel,
    o.customer_id,
    c.name as customer_name,
    o.route_id,
    r.name as route_name,
    oi.product_id,
    pr.name as product_name,
    sum(di.delivered)::integer as qty_sold,
    round(coalesce(sum(di.delivered * oi.unit_price), 0), 2)::numeric(12,2) as gross_amount,
    count(distinct o.id)::bigint as bill_count
  from public.orders o
  join public.order_items oi on oi.order_id = o.id
  join public.delivery_items di on di.order_item_id = oi.id
  join public.customers c on c.id = o.customer_id
  left join public.routes r on r.id = o.route_id
  join public.products pr on pr.id = oi.product_id
  where o.status = 'Delivered'
    and app.current_role() in ('owner', 'accountant')
  group by o.delivery_date, o.customer_id, c.name, o.route_id, r.name, oi.product_id, pr.name
),
pos_lines as (
  select
    ps.sale_date,
    'pos'::text as channel,
    ps.customer_id,
    coalesce(c.name, 'Walk-in')::text as customer_name,
    c.route_id,
    r.name as route_name,
    psi.product_id,
    pr.name as product_name,
    sum(psi.qty)::integer as qty_sold,
    round(coalesce(sum(psi.line_total), 0), 2)::numeric(12,2) as gross_amount,
    count(distinct ps.id)::bigint as bill_count
  from public.pos_sales ps
  join public.pos_sale_items psi on psi.sale_id = ps.id
  left join public.customers c on c.id = ps.customer_id
  left join public.routes r on r.id = c.route_id
  join public.products pr on pr.id = psi.product_id
  where ps.pay_status <> 'void'
    and app.current_role() in ('owner', 'accountant')
  group by ps.sale_date, ps.customer_id, c.name, c.route_id, r.name, psi.product_id, pr.name
)
select * from order_lines
union all
select * from pos_lines;

revoke all on public.v_sales_summary_by_channel from public, anon;
grant select on public.v_sales_summary_by_channel to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Business RPCs (SECURITY DEFINER, owner & accountant only)
-- ---------------------------------------------------------------------------

create or replace function public.create_pos_sale(
  p_customer_id bigint default null,
  p_items jsonb default '[]'::jsonb,
  p_payments jsonb default '[]'::jsonb,
  p_client_request_id uuid default null,
  p_sale_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.pos_sales%rowtype;
  v_sale_date date;
  v_item record;
  v_product public.products%rowtype;
  v_unit_price numeric(12,2);
  v_line_total numeric(12,2);
  v_total numeric(12,2) := 0;
  v_pay record;
  v_pay_amt numeric(12,2);
  v_paid_amount numeric(12,2) := 0;
  v_credit_amount numeric(12,2);
  v_pay_status text;
  v_credit_check jsonb;
  v_credit_warning boolean := false;
  v_bill_no text;
  v_sale_id bigint;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select * into v_existing
    from public.pos_sales
    where client_request_id = p_client_request_id;

    if found then
      if v_existing.customer_id is not null then
        v_credit_check := public.check_credit(v_existing.customer_id, 0);
        v_credit_warning := coalesce((v_credit_check ->> 'would_exceed')::boolean, false);
      end if;

      return jsonb_build_object(
        'sale_id', v_existing.id,
        'bill_no', v_existing.bill_no,
        'total', v_existing.total,
        'paid_amount', v_existing.paid_amount,
        'credit_amount', v_existing.credit_amount,
        'credit_warning', v_credit_warning
      );
    end if;
  end if;

  v_sale_date := coalesce(p_sale_date, (now() at time zone 'Asia/Kolkata')::date);

  if exists (
    select 1 from public.cash_closings where closing_date = v_sale_date
  ) then
    raise exception 'cannot record POS sale on closed date %', v_sale_date;
  end if;

  if p_customer_id is not null then
    if not exists (select 1 from public.customers where id = p_customer_id) then
      raise exception 'customer not found';
    end if;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items must be a non-empty array';
  end if;

  if p_payments is null then
    p_payments := '[]'::jsonb;
  end if;
  if jsonb_typeof(p_payments) <> 'array' then
    raise exception 'payments must be a JSON array';
  end if;

  -- Validate items and compute total
  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    if v_item.product_id is null or v_item.qty is null or v_item.qty <= 0 then
      raise exception 'each POS item requires product_id and qty > 0';
    end if;

    select * into v_product
    from public.products
    where id = v_item.product_id;

    if not found then
      raise exception 'product % not found', v_item.product_id;
    end if;

    v_unit_price := null;
    if p_customer_id is not null then
      select cp.price into v_unit_price
      from public.customer_prices cp
      where cp.customer_id = p_customer_id
        and cp.product_id = v_item.product_id
        and cp.active = true;
    end if;

    if v_unit_price is null then
      v_unit_price := v_product.price;
    end if;

    v_line_total := round((v_item.qty * v_unit_price)::numeric, 2);
    v_total := v_total + v_line_total;
  end loop;

  -- Validate payments
  for v_pay in
    select mode, amount
    from jsonb_to_recordset(p_payments) as x(mode text, amount numeric)
  loop
    if v_pay.mode is null or v_pay.mode not in ('cash', 'UPI') then
      raise exception 'POS payment mode must be cash or UPI';
    end if;

    if v_pay.amount is null or v_pay.amount <= 0 then
      raise exception 'each POS payment requires amount > 0';
    end if;

    v_pay_amt := round(v_pay.amount, 2);
    v_paid_amount := v_paid_amount + v_pay_amt;
  end loop;

  if v_paid_amount > v_total then
    raise exception 'POS payments (%) cannot exceed bill total (%)', v_paid_amount, v_total;
  end if;

  if p_customer_id is null and v_paid_amount <> v_total then
    raise exception 'walk-in POS sale must be paid in full (total %, paid %)', v_total, v_paid_amount;
  end if;

  v_credit_amount := round(v_total - v_paid_amount, 2);

  if v_credit_amount = 0 then
    v_pay_status := 'paid';
  elsif v_paid_amount > 0 then
    v_pay_status := 'partial';
  else
    v_pay_status := 'unpaid';
  end if;

  if p_customer_id is not null then
    v_credit_check := public.check_credit(p_customer_id, v_credit_amount);
    v_credit_warning := coalesce((v_credit_check ->> 'would_exceed')::boolean, false);
  end if;

  v_bill_no := 'POS-' || to_char(v_sale_date, 'YYYYMMDD') || '-' || lpad(nextval('public.pos_bill_no_seq')::text, 4, '0');

  insert into public.pos_sales (
    bill_no,
    sale_date,
    customer_id,
    total,
    paid_amount,
    credit_amount,
    pay_status,
    client_request_id,
    created_by
  )
  values (
    v_bill_no,
    v_sale_date,
    p_customer_id,
    v_total,
    v_paid_amount,
    v_credit_amount,
    v_pay_status,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_sale_id;

  -- Insert sale items and deduct finished goods stock
  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    v_unit_price := null;
    if p_customer_id is not null then
      select cp.price into v_unit_price
      from public.customer_prices cp
      where cp.customer_id = p_customer_id
        and cp.product_id = v_item.product_id
        and cp.active = true;
    end if;

    if v_unit_price is null then
      select p.price into v_unit_price
      from public.products p
      where p.id = v_item.product_id;
    end if;

    v_line_total := round((v_item.qty * v_unit_price)::numeric, 2);

    insert into public.pos_sale_items (sale_id, product_id, qty, unit_price, line_total)
    values (v_sale_id, v_item.product_id, v_item.qty, v_unit_price, v_line_total);

    insert into public.finished_goods_movements (
      product_id,
      qty,
      type,
      source_table,
      source_id,
      user_id
    )
    values (
      v_item.product_id,
      -v_item.qty,
      'sale',
      'pos_sales',
      v_sale_id,
      auth.uid()
    );
  end loop;

  -- Insert POS payment lines
  for v_pay in
    select mode, amount
    from jsonb_to_recordset(p_payments) as x(mode text, amount numeric)
  loop
    insert into public.pos_payments (sale_id, mode, amount)
    values (v_sale_id, v_pay.mode, round(v_pay.amount, 2));
  end loop;

  return jsonb_build_object(
    'sale_id', v_sale_id,
    'bill_no', v_bill_no,
    'total', v_total,
    'paid_amount', v_paid_amount,
    'credit_amount', v_credit_amount,
    'credit_warning', v_credit_warning
  );
end;
$$;

revoke all on function public.create_pos_sale(bigint, jsonb, jsonb, uuid, date) from public, anon;
grant execute on function public.create_pos_sale(bigint, jsonb, jsonb, uuid, date) to authenticated;

create or replace function public.void_pos_sale(
  p_sale_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_reason text;
  v_sale public.pos_sales%rowtype;
  v_today date;
  v_item record;
begin
  v_role := app.current_role();
  if v_role not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'void reason is mandatory';
  end if;

  select * into v_sale
  from public.pos_sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'POS sale not found';
  end if;

  if v_sale.pay_status = 'void' then
    raise exception 'POS sale % is already voided', p_sale_id;
  end if;

  v_today := (now() at time zone 'Asia/Kolkata')::date;

  -- D-05: Accountant can only void bills from the current open day
  if v_role = 'accountant' then
    if v_sale.sale_date <> v_today then
      raise exception 'forbidden: accountant can only void bills from today (%)' , v_today using errcode = '42501';
    end if;

    if exists (
      select 1 from public.cash_closings where closing_date = v_sale.sale_date
    ) then
      raise exception 'forbidden: accountant cannot void a bill from a closed day' using errcode = '42501';
    end if;
  end if;

  -- D-05: Closed cash_closings row is never modified; void is posted on voided_on = today IST
  update public.pos_sales
  set pay_status = 'void',
      voided_at = now(),
      voided_on = v_today,
      voided_by = auth.uid(),
      void_reason = v_reason
  where id = p_sale_id;

  -- Reverse finished goods stock
  for v_item in
    select product_id, qty
    from public.pos_sale_items
    where sale_id = p_sale_id
  loop
    insert into public.finished_goods_movements (
      product_id,
      qty,
      type,
      source_table,
      source_id,
      reason,
      user_id
    )
    values (
      v_item.product_id,
      v_item.qty,
      'void',
      'pos_sales',
      p_sale_id,
      v_reason,
      auth.uid()
    );
  end loop;
end;
$$;

revoke all on function public.void_pos_sale(bigint, text) from public, anon;
grant execute on function public.void_pos_sale(bigint, text) to authenticated;

create or replace function public.close_cash(
  p_closing_date date,
  p_opening_float numeric,
  p_actual_cash numeric,
  p_float_change_reason text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opening_float numeric(12,2);
  v_actual_cash numeric(12,2);
  v_prev_actual numeric(12,2);
  v_reason text;
  v_summary record;
  v_expected_cash numeric(12,2);
  v_diff numeric(12,2);
  v_closing_id bigint;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_closing_date is null then
    raise exception 'closing_date is required';
  end if;

  if p_opening_float is null or p_opening_float < 0 then
    raise exception 'opening_float must be >= 0';
  end if;

  if p_actual_cash is null or p_actual_cash < 0 then
    raise exception 'actual_cash must be >= 0';
  end if;

  v_opening_float := round(p_opening_float, 2);
  v_actual_cash := round(p_actual_cash, 2);
  v_reason := nullif(btrim(coalesce(p_float_change_reason, '')), '');

  if exists (
    select 1 from public.cash_closings where closing_date = p_closing_date
  ) then
    raise exception 'cash closing already exists for %', p_closing_date;
  end if;

  -- D-09: Pre-filled opening float comes from previous closing's actual_cash;
  -- changing it requires a stored reason
  select cc.actual_cash into v_prev_actual
  from public.cash_closings cc
  where cc.closing_date < p_closing_date
  order by cc.closing_date desc
  limit 1;

  if found and v_opening_float is distinct from v_prev_actual and v_reason is null then
    raise exception 'float_change_reason is required when opening_float (%) differs from previous closing actual_cash (%)',
      v_opening_float, v_prev_actual;
  end if;

  select * into v_summary
  from public.v_day_cash_summary_for_date(p_closing_date);

  v_expected_cash := round(
    v_opening_float
    + v_summary.cash_pos_sales
    + v_summary.handed_over_cash_collections
    - v_summary.cash_expenses
    - v_summary.cash_voids_on_date,
    2
  )::numeric(12,2);

  v_diff := round(v_actual_cash - v_expected_cash, 2)::numeric(12,2);

  insert into public.cash_closings (
    closing_date,
    opening_float,
    float_change_reason,
    expected_cash,
    actual_cash,
    diff,
    closed_by
  )
  values (
    p_closing_date,
    v_opening_float,
    v_reason,
    v_expected_cash,
    v_actual_cash,
    v_diff,
    auth.uid()
  )
  returning id into v_closing_id;

  return v_closing_id;
end;
$$;

revoke all on function public.close_cash(date, numeric, numeric, text) from public, anon;
grant execute on function public.close_cash(date, numeric, numeric, text) to authenticated;

create or replace function public.record_expense(
  p_category_id bigint,
  p_amount numeric,
  p_payment_mode text default 'cash',
  p_spent_on date default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_mode text;
  v_amount numeric(12,2);
  v_spent_on date;
  v_expense_id bigint;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.expenses
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if not exists (
    select 1 from public.expense_categories where id = p_category_id and active = true
  ) then
    raise exception 'active expense category not found';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'expense amount must be greater than zero';
  end if;
  v_amount := round(p_amount, 2);

  v_mode := coalesce(p_payment_mode, 'cash');
  if v_mode not in ('cash', 'UPI', 'bank') then
    raise exception 'payment_mode must be cash, UPI, or bank';
  end if;

  v_spent_on := coalesce(p_spent_on, (now() at time zone 'Asia/Kolkata')::date);

  insert into public.expenses (
    category_id,
    amount,
    payment_mode,
    spent_on,
    note,
    user_id,
    client_request_id
  )
  values (
    p_category_id,
    v_amount,
    v_mode,
    v_spent_on,
    nullif(btrim(coalesce(p_note, '')), ''),
    auth.uid(),
    p_client_request_id
  )
  returning id into v_expense_id;

  return v_expense_id;
end;
$$;

revoke all on function public.record_expense(bigint, numeric, text, date, text, uuid) from public, anon;
grant execute on function public.record_expense(bigint, numeric, text, date, text, uuid) to authenticated;
