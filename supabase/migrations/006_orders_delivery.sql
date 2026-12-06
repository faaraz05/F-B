-- Week 3 Database Migration: Orders, Templates, Deliveries, Views, RPCs, RLS, Audit Triggers

-- ---------------------------------------------------------------------------
-- 0. Internal RPC idempotency registry (for multi-line RPCs like confirm_delivery)
-- ---------------------------------------------------------------------------
create table if not exists app.rpc_requests (
  client_request_id uuid primary key,
  rpc_name text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table public.orders (
  id bigint generated always as identity primary key,
  customer_id bigint not null references public.customers(id),
  order_date date not null default current_date,
  delivery_date date not null,
  route_id bigint references public.routes(id),
  status text not null default 'New' check (status in ('New', 'Pending', 'Delivered', 'Cancelled')),
  cancel_reason text,
  notes text,
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'Cancelled' or (cancel_reason is not null and btrim(cancel_reason) <> ''))
);

create table public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  product_id bigint not null references public.products(id),
  qty integer not null check (qty > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, product_id)
);

create table public.order_templates (
  id bigint generated always as identity primary key,
  name text not null,
  customer_id bigint not null references public.customers(id),
  route_id bigint references public.routes(id),
  notes text,
  active boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_template_items (
  id bigint generated always as identity primary key,
  template_id bigint not null references public.order_templates(id) on delete cascade,
  product_id bigint not null references public.products(id),
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (template_id, product_id)
);

create table public.deliveries (
  id bigint generated always as identity primary key,
  driver_id uuid not null references auth.users(id),
  route_id bigint references public.routes(id),
  delivered_on date not null default current_date,
  status text not null default 'Pending' check (status in ('Pending', 'Completed')),
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.delivery_items (
  id bigint generated always as identity primary key,
  delivery_id bigint not null references public.deliveries(id) on delete cascade,
  order_item_id bigint not null unique references public.order_items(id),
  delivered integer not null default 0 check (delivered >= 0),
  returned integer not null default 0 check (returned >= 0),
  reason text,
  over_delivered boolean not null default false,
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index idx_orders_customer_id on public.orders (customer_id);
create index idx_orders_delivery_date on public.orders (delivery_date);
create index idx_orders_route_id on public.orders (route_id);
create index idx_orders_status on public.orders (status);
create index idx_order_items_order_id on public.order_items (order_id);
create index idx_order_items_product_id on public.order_items (product_id);
create index idx_order_templates_customer_id on public.order_templates (customer_id);
create index idx_order_template_items_template_id on public.order_template_items (template_id);
create index idx_deliveries_driver_id on public.deliveries (driver_id);
create index idx_deliveries_delivered_on on public.deliveries (delivered_on);
create index idx_delivery_items_delivery_id on public.delivery_items (delivery_id);

-- ---------------------------------------------------------------------------
-- 2. updated_at Triggers
-- ---------------------------------------------------------------------------
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function app.set_updated_at();

create trigger trg_order_items_updated_at
  before update on public.order_items
  for each row execute function app.set_updated_at();

create trigger trg_order_templates_updated_at
  before update on public.order_templates
  for each row execute function app.set_updated_at();

create trigger trg_order_template_items_updated_at
  before update on public.order_template_items
  for each row execute function app.set_updated_at();

create trigger trg_deliveries_updated_at
  before update on public.deliveries
  for each row execute function app.set_updated_at();

create trigger trg_delivery_items_updated_at
  before update on public.delivery_items
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Activity Log Triggers (§6.5)
-- ---------------------------------------------------------------------------
create trigger trg_orders_log_activity
  after insert or update on public.orders
  for each row execute function app.log_activity();

create trigger trg_order_items_log_activity
  after update on public.order_items
  for each row execute function app.log_activity();

create trigger trg_deliveries_log_activity
  after insert or update on public.deliveries
  for each row execute function app.log_activity();

create trigger trg_delivery_items_confirm_log_activity
  after update on public.delivery_items
  for each row
  when (new.confirmed_at is not null and old.confirmed_at is distinct from new.confirmed_at)
  execute function app.log_activity();

-- ---------------------------------------------------------------------------
-- 4. Row Level Security & Direct-Write Revocations (§7.2)
-- ---------------------------------------------------------------------------
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_templates enable row level security;
alter table public.order_template_items enable row level security;
alter table public.deliveries enable row level security;
alter table public.delivery_items enable row level security;

revoke insert, update, delete, truncate on public.orders from public, anon, authenticated;
revoke insert, update, delete, truncate on public.order_items from public, anon, authenticated;
revoke insert, update, delete, truncate on public.order_templates from public, anon, authenticated;
revoke insert, update, delete, truncate on public.order_template_items from public, anon, authenticated;
revoke insert, update, delete, truncate on public.deliveries from public, anon, authenticated;
revoke insert, update, delete, truncate on public.delivery_items from public, anon, authenticated;

create policy orders_select_authenticated
  on public.orders for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy order_items_select_authenticated
  on public.order_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy order_templates_select_authenticated
  on public.order_templates for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy order_template_items_select_authenticated
  on public.order_template_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy deliveries_select_authenticated
  on public.deliveries for select to authenticated
  using (
    app.current_role() in ('owner', 'accountant')
    or (app.current_role() = 'sales' and driver_id = auth.uid())
  );

create policy delivery_items_select_authenticated
  on public.delivery_items for select to authenticated
  using (
    app.current_role() in ('owner', 'accountant')
    or (
      app.current_role() = 'sales'
      and exists (
        select 1
        from public.deliveries d
        where d.id = delivery_id
          and d.driver_id = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 5. Views (security_invoker = true)
-- ---------------------------------------------------------------------------

create or replace view public.v_order_value
with (security_invoker = true) as
select
  o.id as order_id,
  o.customer_id,
  o.status,
  round(coalesce(sum(oi.qty * oi.unit_price), 0), 2)::numeric(12,2) as ordered_value,
  case
    when o.status = 'Cancelled' then 0.00::numeric(12,2)
    else round(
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
    )::numeric(12,2)
  end as effective_value
from public.orders o
left join public.order_items oi on oi.order_id = o.id
left join public.delivery_items di on di.order_item_id = oi.id
where app.current_role() in ('owner', 'accountant', 'sales')
group by o.id, o.customer_id, o.status;

create or replace view public.v_daily_order_summary
with (security_invoker = true) as
select
  o.delivery_date,
  o.route_id,
  r.name as route_name,
  oi.product_id,
  p.name as product_name,
  coalesce(sum(oi.qty), 0)::integer as total_qty
from public.orders o
join public.order_items oi on oi.order_id = o.id
left join public.routes r on r.id = o.route_id
join public.products p on p.id = oi.product_id
where o.status <> 'Cancelled'
  and app.current_role() in ('owner', 'accountant', 'sales')
group by o.delivery_date, o.route_id, r.name, oi.product_id, p.name;

revoke all on public.v_order_value from public, anon;
grant select on public.v_order_value to authenticated;

revoke all on public.v_daily_order_summary from public, anon;
grant select on public.v_daily_order_summary to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Business RPCs (SECURITY DEFINER, SET search_path = '', app.current_role())
-- ---------------------------------------------------------------------------

create or replace function public.create_order(
  p_customer_id bigint,
  p_delivery_date date,
  p_route_id bigint,
  p_items jsonb,
  p_notes text default null,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_order_id bigint;
  v_cust_route_id bigint;
  v_route_id bigint;
  v_item record;
  v_unit_price numeric(12,2);
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.orders
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_delivery_date is null then
    raise exception 'delivery_date is required';
  end if;

  select route_id into v_cust_route_id
  from public.customers
  where id = p_customer_id;

  if not found then
    raise exception 'customer not found';
  end if;

  v_route_id := coalesce(p_route_id, v_cust_route_id);

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items must be a non-empty array';
  end if;

  insert into public.orders (
    customer_id,
    delivery_date,
    route_id,
    status,
    notes,
    client_request_id,
    created_by
  )
  values (
    p_customer_id,
    p_delivery_date,
    v_route_id,
    'New',
    p_notes,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_order_id;

  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    if v_item.product_id is null or v_item.qty is null or v_item.qty <= 0 then
      raise exception 'each order item requires product_id and qty > 0';
    end if;

    v_unit_price := null;

    select cp.price into v_unit_price
    from public.customer_prices cp
    where cp.customer_id = p_customer_id
      and cp.product_id = v_item.product_id
      and cp.active = true;

    if v_unit_price is null then
      select p.price into v_unit_price
      from public.products p
      where p.id = v_item.product_id;

      if not found then
        raise exception 'product % not found', v_item.product_id;
      end if;
    end if;

    insert into public.order_items (order_id, product_id, qty, unit_price)
    values (v_order_id, v_item.product_id, v_item.qty, v_unit_price);
  end loop;

  return v_order_id;
end;
$$;

revoke all on function public.create_order(bigint, date, bigint, jsonb, text, uuid) from public, anon;
grant execute on function public.create_order(bigint, date, bigint, jsonb, text, uuid) to authenticated;

create or replace function public.edit_order(
  p_order_id bigint,
  p_delivery_date date,
  p_route_id bigint,
  p_items jsonb,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_plan_warning boolean := false;
  v_item record;
  v_existing_item public.order_items%rowtype;
  v_unit_price numeric(12,2);
  v_old_items jsonb;
  v_new_items jsonb;
  v_incoming_product_ids bigint[];
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order not found';
  end if;

  if v_order.status in ('Delivered', 'Cancelled') then
    raise exception 'cannot edit order with status %', v_order.status;
  end if;

  if v_order.status = 'Pending' then
    if exists (
      select 1
      from public.delivery_items di
      join public.order_items oi on oi.id = di.order_item_id
      where oi.order_id = p_order_id
        and di.confirmed_at is not null
    ) then
      raise exception 'cannot edit order after delivery confirmation has started';
    end if;
  end if;

  if p_delivery_date is null then
    raise exception 'delivery_date is required';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items must be a non-empty array';
  end if;

  -- Validate incoming items and ensure no duplicate product_ids
  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    if v_item.product_id is null or v_item.qty is null or v_item.qty <= 0 then
      raise exception 'each order item requires product_id and qty > 0';
    end if;
  end loop;

  select array_agg(product_id)
  into v_incoming_product_ids
  from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer);

  if (select count(distinct pid) from unnest(v_incoming_product_ids) as pid) <> array_length(v_incoming_product_ids, 1) then
    raise exception 'duplicate product_id in items';
  end if;

  -- Check if production plan exists for old or new delivery_date
  if to_regclass('public.production_plans') is not null then
    execute 'select exists (select 1 from public.production_plans where plan_date in ($1, $2))'
      into v_plan_warning
      using v_order.delivery_date, p_delivery_date;
  end if;

  -- Snapshot old items for audit log
  select coalesce(
    jsonb_agg(jsonb_build_object('product_id', oi.product_id, 'qty', oi.qty, 'unit_price', oi.unit_price) order by oi.product_id),
    '[]'::jsonb
  )
  into v_old_items
  from public.order_items oi
  where oi.order_id = p_order_id;

  -- Update order header
  update public.orders
  set delivery_date = p_delivery_date,
      route_id = p_route_id,
      notes = p_notes
  where id = p_order_id;

  -- Remove unconfirmed delivery_items and order_items for removed products
  delete from public.delivery_items di
  using public.order_items oi
  where di.order_item_id = oi.id
    and oi.order_id = p_order_id
    and not (oi.product_id = any(v_incoming_product_ids))
    and di.confirmed_at is null;

  delete from public.order_items oi
  where oi.order_id = p_order_id
    and not (oi.product_id = any(v_incoming_product_ids));

  -- Upsert order_items preserving existing order_item IDs and unit prices
  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    select * into v_existing_item
    from public.order_items
    where order_id = p_order_id
      and product_id = v_item.product_id;

    if found then
      if v_existing_item.qty <> v_item.qty then
        update public.order_items
        set qty = v_item.qty
        where id = v_existing_item.id;
      end if;
    else
      v_unit_price := null;
      select cp.price into v_unit_price
      from public.customer_prices cp
      where cp.customer_id = v_order.customer_id
        and cp.product_id = v_item.product_id
        and cp.active = true;

      if v_unit_price is null then
        select p.price into v_unit_price
        from public.products p
        where p.id = v_item.product_id;

        if not found then
          raise exception 'product % not found', v_item.product_id;
        end if;
      end if;

      insert into public.order_items (order_id, product_id, qty, unit_price)
      values (p_order_id, v_item.product_id, v_item.qty, v_unit_price);
    end if;
  end loop;

  -- Snapshot new items and log item-level changes to activity_log on orders
  select coalesce(
    jsonb_agg(jsonb_build_object('product_id', oi.product_id, 'qty', oi.qty, 'unit_price', oi.unit_price) order by oi.product_id),
    '[]'::jsonb
  )
  into v_new_items
  from public.order_items oi
  where oi.order_id = p_order_id;

  if v_old_items is distinct from v_new_items then
    insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
    values (
      auth.uid(),
      'UPDATE',
      'orders',
      p_order_id::text,
      jsonb_build_object(
        'items', jsonb_build_object('old', v_old_items, 'new', v_new_items),
        'plan_warning', v_plan_warning
      ),
      now()
    );
  end if;

  return jsonb_build_object(
    'order_id', p_order_id,
    'plan_warning', v_plan_warning
  );
end;
$$;

revoke all on function public.edit_order(bigint, date, bigint, jsonb, text) from public, anon;
grant execute on function public.edit_order(bigint, date, bigint, jsonb, text) to authenticated;

create or replace function public.cancel_order(
  p_order_id bigint,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_reason text;
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'cancel reason is mandatory';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'order not found';
  end if;

  if v_order.status not in ('New', 'Pending') then
    raise exception 'cannot cancel order with status %', v_order.status;
  end if;

  if exists (
    select 1
    from public.delivery_items di
    join public.order_items oi on oi.id = di.order_item_id
    where oi.order_id = p_order_id
      and di.confirmed_at is not null
  ) then
    raise exception 'cannot cancel order after delivery confirmation has started';
  end if;

  delete from public.delivery_items di
  using public.order_items oi
  where di.order_item_id = oi.id
    and oi.order_id = p_order_id
    and di.confirmed_at is null;

  update public.orders
  set status = 'Cancelled',
      cancel_reason = v_reason
  where id = p_order_id;
end;
$$;

revoke all on function public.cancel_order(bigint, text) from public, anon;
grant execute on function public.cancel_order(bigint, text) to authenticated;

create or replace function public.save_order_template(
  p_name text,
  p_customer_id bigint,
  p_route_id bigint,
  p_items jsonb,
  p_notes text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_cust_route_id bigint;
  v_template_id bigint;
  v_item record;
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  v_name := btrim(coalesce(p_name, ''));
  if v_name = '' then
    raise exception 'template name is required';
  end if;

  select route_id into v_cust_route_id
  from public.customers
  where id = p_customer_id;

  if not found then
    raise exception 'customer not found';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items must be a non-empty array';
  end if;

  insert into public.order_templates (
    name,
    customer_id,
    route_id,
    notes,
    active,
    created_by
  )
  values (
    v_name,
    p_customer_id,
    coalesce(p_route_id, v_cust_route_id),
    p_notes,
    true,
    auth.uid()
  )
  returning id into v_template_id;

  for v_item in
    select product_id, qty
    from jsonb_to_recordset(p_items) as x(product_id bigint, qty integer)
  loop
    if v_item.product_id is null or v_item.qty is null or v_item.qty <= 0 then
      raise exception 'each template item requires product_id and qty > 0';
    end if;

    insert into public.order_template_items (template_id, product_id, qty)
    values (v_template_id, v_item.product_id, v_item.qty);
  end loop;

  return v_template_id;
end;
$$;

revoke all on function public.save_order_template(text, bigint, bigint, jsonb, text) from public, anon;
grant execute on function public.save_order_template(text, bigint, bigint, jsonb, text) to authenticated;

create or replace function public.repeat_order(
  p_source_type text,
  p_source_id bigint,
  p_new_delivery_date date,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_customer_id bigint;
  v_route_id bigint;
  v_notes text;
  v_active boolean;
  v_items jsonb;
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.orders
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_source_type = 'order' then
    select customer_id, route_id, notes
    into v_customer_id, v_route_id, v_notes
    from public.orders
    where id = p_source_id;

    if not found then
      raise exception 'source order not found';
    end if;

    select jsonb_agg(jsonb_build_object('product_id', oi.product_id, 'qty', oi.qty) order by oi.id)
    into v_items
    from public.order_items oi
    where oi.order_id = p_source_id;
  elsif p_source_type = 'template' then
    select customer_id, route_id, notes, active
    into v_customer_id, v_route_id, v_notes, v_active
    from public.order_templates
    where id = p_source_id;

    if not found then
      raise exception 'order template not found';
    end if;

    if not v_active then
      raise exception 'order template is inactive';
    end if;

    select jsonb_agg(jsonb_build_object('product_id', ti.product_id, 'qty', ti.qty) order by ti.id)
    into v_items
    from public.order_template_items ti
    where ti.template_id = p_source_id;
  else
    raise exception 'source_type must be order or template';
  end if;

  return public.create_order(
    v_customer_id,
    p_new_delivery_date,
    v_route_id,
    v_items,
    v_notes,
    p_client_request_id
  );
end;
$$;

revoke all on function public.repeat_order(text, bigint, date, uuid) from public, anon;
grant execute on function public.repeat_order(text, bigint, date, uuid) to authenticated;

create or replace function public.create_delivery(
  p_route_id bigint,
  p_driver_id uuid,
  p_delivered_on date,
  p_order_item_ids bigint[],
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_delivery_id bigint;
  v_item_ids bigint[];
  v_bad_status text;
  v_found_count integer;
begin
  if app.current_role() not in ('owner', 'sales') then
    raise exception 'forbidden: owner or sales role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.deliveries
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_driver_id is null then
    raise exception 'driver_id is required';
  end if;

  if p_delivered_on is null then
    raise exception 'delivered_on is required';
  end if;

  if p_order_item_ids is null or coalesce(array_length(p_order_item_ids, 1), 0) = 0 then
    raise exception 'order_item_ids must be non-empty';
  end if;

  select array_agg(distinct x)
  into v_item_ids
  from unnest(p_order_item_ids) as x
  where x is not null;

  select count(*)
  into v_found_count
  from public.order_items oi
  where oi.id = any(v_item_ids);

  if v_found_count <> array_length(v_item_ids, 1) then
    raise exception 'one or more order_item_ids not found';
  end if;

  select o.status into v_bad_status
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where oi.id = any(v_item_ids)
    and o.status not in ('New', 'Pending')
  limit 1;

  if v_bad_status is not null then
    raise exception 'cannot assign order items with order status %', v_bad_status;
  end if;

  if exists (
    select 1
    from public.delivery_items di
    where di.order_item_id = any(v_item_ids)
  ) then
    raise exception 'one or more order items are already assigned to a delivery';
  end if;

  insert into public.deliveries (
    driver_id,
    route_id,
    delivered_on,
    status,
    client_request_id,
    created_by
  )
  values (
    p_driver_id,
    p_route_id,
    p_delivered_on,
    'Pending',
    p_client_request_id,
    auth.uid()
  )
  returning id into v_delivery_id;

  insert into public.delivery_items (delivery_id, order_item_id)
  select v_delivery_id, id
  from unnest(v_item_ids) as id;

  update public.orders
  set status = 'Pending'
  where id in (
    select distinct oi.order_id
    from public.order_items oi
    where oi.id = any(v_item_ids)
  )
    and status = 'New';

  return v_delivery_id;
end;
$$;

revoke all on function public.create_delivery(bigint, uuid, date, bigint[], uuid) from public, anon;
grant execute on function public.create_delivery(bigint, uuid, date, bigint[], uuid) to authenticated;

create or replace function public.confirm_delivery(
  p_delivery_id bigint,
  p_lines jsonb,
  p_client_request_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_delivery public.deliveries%rowtype;
  v_line record;
  v_di public.delivery_items%rowtype;
  v_oi public.order_items%rowtype;
  v_product public.products%rowtype;
  v_reason text;
  v_delivered integer;
  v_returned integer;
  v_over_delivered boolean;
  v_order_id bigint;
  v_spanned_order_ids bigint[] := '{}';
begin
  v_role := app.current_role();
  if v_role not in ('owner', 'accountant', 'sales') then
    raise exception 'forbidden: authenticated ERP role required' using errcode = '42501';
  end if;

  select * into v_delivery
  from public.deliveries
  where id = p_delivery_id
  for update;

  if not found then
    raise exception 'delivery not found';
  end if;

  if v_role = 'sales' and v_delivery.driver_id is distinct from auth.uid() then
    raise exception 'forbidden: sales can only confirm own deliveries' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    if exists (
      select 1
      from app.rpc_requests
      where client_request_id = p_client_request_id
    ) then
      return;
    end if;
  end if;

  if v_delivery.status = 'Completed' then
    if p_client_request_id is not null then
      insert into app.rpc_requests (client_request_id, rpc_name)
      values (p_client_request_id, 'confirm_delivery')
      on conflict (client_request_id) do nothing;
    end if;
    return;
  end if;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'lines must be a non-empty array';
  end if;

  for v_line in
    select delivery_item_id, order_item_id, delivered, returned, reason, over_delivered
    from jsonb_to_recordset(p_lines) as x(
      delivery_item_id bigint,
      order_item_id bigint,
      delivered integer,
      returned integer,
      reason text,
      over_delivered boolean
    )
  loop
    v_delivered := v_line.delivered;
    v_returned := coalesce(v_line.returned, 0);
    v_reason := nullif(btrim(coalesce(v_line.reason, '')), '');
    v_over_delivered := coalesce(v_line.over_delivered, false);

    if v_delivered is null or v_delivered < 0 or v_returned < 0 then
      raise exception 'delivered must be >= 0 and returned must be >= 0';
    end if;

    if v_line.delivery_item_id is not null then
      select * into v_di
      from public.delivery_items
      where id = v_line.delivery_item_id
        and delivery_id = p_delivery_id
      for update;
    elsif v_line.order_item_id is not null then
      select * into v_di
      from public.delivery_items
      where order_item_id = v_line.order_item_id
        and delivery_id = p_delivery_id
      for update;
    else
      raise exception 'each line requires delivery_item_id or order_item_id';
    end if;

    if not found then
      raise exception 'delivery item not found for delivery %', p_delivery_id;
    end if;

    -- Idempotent per already-confirmed line
    if v_di.confirmed_at is not null then
      continue;
    end if;

    select * into v_oi
    from public.order_items
    where id = v_di.order_item_id
    for update;

    select * into v_product
    from public.products
    where id = v_oi.product_id;

    if v_delivered > v_oi.qty or (v_delivered + v_returned) > v_oi.qty then
      if not v_over_delivered then
        raise exception 'over_delivered flag is required when delivered (%) + returned (%) exceeds ordered qty (%)',
          v_delivered, v_returned, v_oi.qty;
      end if;

      update public.order_items
      set qty = greatest(v_oi.qty, v_delivered, v_delivered + v_returned)
      where id = v_oi.id;
    end if;

    if v_returned > 0 and not v_product.recyclable and v_reason is null then
      raise exception 'reason is mandatory for returned non-recyclable goods';
    end if;

    if v_delivered > 0 then
      insert into public.finished_goods_movements (
        product_id,
        qty,
        type,
        source_table,
        source_id,
        user_id
      )
      values (
        v_oi.product_id,
        -v_delivered,
        'delivery',
        'delivery_items',
        v_di.id,
        auth.uid()
      );
    end if;

    if v_returned > 0 then
      if v_product.recyclable then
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
          v_oi.product_id,
          -v_returned,
          'recycle',
          'delivery_items',
          v_di.id,
          v_reason,
          auth.uid()
        );
      else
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
          v_oi.product_id,
          -v_returned,
          'wastage',
          'delivery_items',
          v_di.id,
          v_reason,
          auth.uid()
        );
      end if;
    end if;

    update public.delivery_items
    set delivered = v_delivered,
        returned = v_returned,
        reason = v_reason,
        over_delivered = v_over_delivered,
        confirmed_at = now(),
        confirmed_by = auth.uid()
    where id = v_di.id;

    v_spanned_order_ids := array_append(v_spanned_order_ids, v_oi.order_id);
  end loop;

  -- Mark each spanned order Delivered only when ALL its order_items are confirmed
  for v_order_id in
    select distinct oid
    from unnest(v_spanned_order_ids) as oid
  loop
    if not exists (
      select 1
      from public.order_items oi
      left join public.delivery_items di on di.order_item_id = oi.id
      where oi.order_id = v_order_id
        and di.confirmed_at is null
    ) then
      update public.orders
      set status = 'Delivered'
      where id = v_order_id
        and status in ('New', 'Pending');
    end if;
  end loop;

  -- Mark delivery Completed when all its delivery_items are confirmed
  if not exists (
    select 1
    from public.delivery_items di
    where di.delivery_id = p_delivery_id
      and di.confirmed_at is null
  ) then
    update public.deliveries
    set status = 'Completed'
    where id = p_delivery_id;
  end if;

  if p_client_request_id is not null then
    insert into app.rpc_requests (client_request_id, rpc_name)
    values (p_client_request_id, 'confirm_delivery')
    on conflict (client_request_id) do nothing;
  end if;
end;
$$;

revoke all on function public.confirm_delivery(bigint, jsonb, uuid) from public, anon;
grant execute on function public.confirm_delivery(bigint, jsonb, uuid) to authenticated;
