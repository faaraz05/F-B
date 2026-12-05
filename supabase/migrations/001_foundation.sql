-- Week 1 Database Foundation
-- Schema, master/access/audit tables, app.current_role(), updated_at trigger, RLS policies

-- ---------------------------------------------------------------------------
-- 1. Private application schema for helper functions
-- ---------------------------------------------------------------------------
create schema if not exists app;

-- ---------------------------------------------------------------------------
-- 2. Trigger helper for updated_at
-- ---------------------------------------------------------------------------
create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Tables (Week 1 foundation only)
-- ---------------------------------------------------------------------------

create table public.employees (
  id bigint generated always as identity primary key,
  name text not null,
  job_title text,
  phone text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  employee_id bigint unique references public.employees(id),
  role text not null check (role in ('owner', 'accountant', 'sales')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.routes (
  id bigint generated always as identity primary key,
  name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customers (
  id bigint generated always as identity primary key,
  name text not null,
  type text not null check (type in ('retailer', 'hotel', 'canteen', 'distributor')),
  contact text,
  delivery_address text,
  route_id bigint references public.routes(id),
  gst_no text,
  payment_terms text,
  credit_limit numeric(12,2) not null default 0 check (credit_limit >= 0),
  opening_bal numeric(12,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id bigint generated always as identity primary key,
  name text not null unique,
  price numeric(12,2) not null check (price >= 0),
  recyclable boolean not null default false,
  shelf_life_days integer not null check (shelf_life_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customer_prices (
  id bigint generated always as identity primary key,
  customer_id bigint not null references public.customers(id),
  product_id bigint not null references public.products(id),
  price numeric(12,2) not null check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, product_id)
);

create table public.product_prices (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  price numeric(12,2) not null check (price >= 0),
  effective_from timestamptz not null default now(),
  changed_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.activity_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) default auth.uid(),
  action text not null,
  entity text not null,
  entity_id text not null,
  changes jsonb,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful FK indexes
create index idx_profiles_user_id on public.profiles (user_id);
create index idx_customers_route_id on public.customers (route_id);
create index idx_customer_prices_customer_id on public.customer_prices (customer_id);
create index idx_customer_prices_product_id on public.customer_prices (product_id);
create index idx_product_prices_product_id on public.product_prices (product_id);
create index idx_activity_log_at on public.activity_log (at desc);

-- ---------------------------------------------------------------------------
-- 4. updated_at triggers
-- ---------------------------------------------------------------------------
create trigger trg_employees_updated_at
  before update on public.employees
  for each row execute function app.set_updated_at();

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function app.set_updated_at();

create trigger trg_routes_updated_at
  before update on public.routes
  for each row execute function app.set_updated_at();

create trigger trg_customers_updated_at
  before update on public.customers
  for each row execute function app.set_updated_at();

create trigger trg_products_updated_at
  before update on public.products
  for each row execute function app.set_updated_at();

create trigger trg_customer_prices_updated_at
  before update on public.customer_prices
  for each row execute function app.set_updated_at();

create trigger trg_product_prices_updated_at
  before update on public.product_prices
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. activity_log append-only enforcement (no UPDATE/DELETE for anyone)
-- ---------------------------------------------------------------------------
create or replace function app.prevent_activity_log_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'activity_log is append-only; % is not allowed', tg_op;
end;
$$;

create trigger trg_activity_log_immutable
  before update or delete on public.activity_log
  for each row execute function app.prevent_activity_log_mutation();

revoke update, delete, truncate on public.activity_log from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. app.current_role(): reads caller role from public.profiles (not JWT)
-- ---------------------------------------------------------------------------
create or replace function app.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.user_id = auth.uid()
    and p.active = true
  limit 1;
$$;

grant usage on schema app to anon, authenticated;
revoke all on function app.current_role() from public;
grant execute on function app.current_role() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 7. Row Level Security (enable on every table, default deny)
-- ---------------------------------------------------------------------------
alter table public.employees enable row level security;
alter table public.profiles enable row level security;
alter table public.routes enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.customer_prices enable row level security;
alter table public.product_prices enable row level security;
alter table public.activity_log enable row level security;

-- routes: owner R/W, accountant R, sales R/W
create policy routes_select_authenticated
  on public.routes for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy routes_insert_owner_sales
  on public.routes for insert to authenticated
  with check (app.current_role() in ('owner', 'sales'));

create policy routes_update_owner_sales
  on public.routes for update to authenticated
  using (app.current_role() in ('owner', 'sales'))
  with check (app.current_role() in ('owner', 'sales'));

create policy routes_delete_owner_sales
  on public.routes for delete to authenticated
  using (app.current_role() in ('owner', 'sales'));

-- customers: owner R/W, accountant R, sales R/W
create policy customers_select_authenticated
  on public.customers for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy customers_insert_owner_sales
  on public.customers for insert to authenticated
  with check (app.current_role() in ('owner', 'sales'));

create policy customers_update_owner_sales
  on public.customers for update to authenticated
  using (app.current_role() in ('owner', 'sales'))
  with check (app.current_role() in ('owner', 'sales'));

create policy customers_delete_owner_sales
  on public.customers for delete to authenticated
  using (app.current_role() in ('owner', 'sales'));

-- products: owner R/W, accountant R, sales R
create policy products_select_authenticated
  on public.products for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy products_insert_owner
  on public.products for insert to authenticated
  with check (app.current_role() = 'owner');

create policy products_update_owner
  on public.products for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy products_delete_owner
  on public.products for delete to authenticated
  using (app.current_role() = 'owner');

-- product_prices: owner R/W, accountant R, sales R
create policy product_prices_select_authenticated
  on public.product_prices for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy product_prices_insert_owner
  on public.product_prices for insert to authenticated
  with check (app.current_role() = 'owner');

create policy product_prices_update_owner
  on public.product_prices for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy product_prices_delete_owner
  on public.product_prices for delete to authenticated
  using (app.current_role() = 'owner');

-- customer_prices: owner R/W, accountant R, sales R
create policy customer_prices_select_authenticated
  on public.customer_prices for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy customer_prices_insert_owner
  on public.customer_prices for insert to authenticated
  with check (app.current_role() = 'owner');

create policy customer_prices_update_owner
  on public.customer_prices for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy customer_prices_delete_owner
  on public.customer_prices for delete to authenticated
  using (app.current_role() = 'owner');

-- employees: owner R/W, accountant -, sales -
create policy employees_select_owner
  on public.employees for select to authenticated
  using (app.current_role() = 'owner');

create policy employees_insert_owner
  on public.employees for insert to authenticated
  with check (app.current_role() = 'owner');

create policy employees_update_owner
  on public.employees for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy employees_delete_owner
  on public.employees for delete to authenticated
  using (app.current_role() = 'owner');

-- profiles: owner R/W, accountant -, sales -
create policy profiles_select_owner
  on public.profiles for select to authenticated
  using (app.current_role() = 'owner');

create policy profiles_insert_owner
  on public.profiles for insert to authenticated
  with check (app.current_role() = 'owner');

create policy profiles_update_owner
  on public.profiles for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy profiles_delete_owner
  on public.profiles for delete to authenticated
  using (app.current_role() = 'owner');

-- activity_log: insert-only (authenticated active users), owner-readable, no update/delete
create policy activity_log_select_owner
  on public.activity_log for select to authenticated
  using (app.current_role() = 'owner');

create policy activity_log_insert_authenticated
  on public.activity_log for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant', 'sales'));
