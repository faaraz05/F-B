-- Week 2 Database Migration: Recipes, Raw Materials, Suppliers, Purchases,
-- Immutable Stock Movement Ledgers, Views, RPCs, RLS, and Audit Triggers

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------

create table public.recipes (
  id bigint generated always as identity primary key,
  product_id bigint not null unique references public.products(id),
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.raw_materials (
  id bigint generated always as identity primary key,
  name text not null unique,
  unit text not null,
  reorder_level numeric(12,3) not null default 0 check (reorder_level >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recipe_items (
  id bigint generated always as identity primary key,
  recipe_id bigint not null references public.recipes(id) on delete cascade,
  material_id bigint not null references public.raw_materials(id),
  qty_per_100_pieces numeric(12,3) not null check (qty_per_100_pieces > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (recipe_id, material_id)
);

create table public.suppliers (
  id bigint generated always as identity primary key,
  name text not null,
  phone text,
  gst_no text,
  address text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchases (
  id bigint generated always as identity primary key,
  supplier_id bigint not null references public.suppliers(id),
  bill_no text not null,
  purchase_date date not null,
  total numeric(12,2) not null default 0 check (total >= 0),
  notes text,
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.purchase_items (
  id bigint generated always as identity primary key,
  purchase_id bigint not null references public.purchases(id) on delete cascade,
  material_id bigint not null references public.raw_materials(id),
  qty numeric(12,3) not null check (qty > 0),
  rate numeric(12,2) not null check (rate >= 0),
  line_total numeric(12,2) generated always as (round((qty * rate)::numeric, 2)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.raw_material_movements (
  id bigint generated always as identity primary key,
  material_id bigint not null references public.raw_materials(id),
  qty numeric(12,3) not null check (qty <> 0),
  type text not null check (type in ('purchase', 'production_use', 'adjustment', 'wastage', 'void')),
  source_table text not null,
  source_id bigint,
  batch_id bigint,
  reason text,
  client_request_id uuid unique,
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'adjustment' or (reason is not null and btrim(reason) <> ''))
);

create table public.finished_goods_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  qty integer not null check (qty <> 0),
  type text not null check (type in ('production_output', 'adjustment', 'wastage', 'sale', 'delivery', 'return', 'void', 'recycle')),
  source_table text not null,
  source_id bigint,
  batch_id bigint,
  reason text,
  client_request_id uuid unique,
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (type <> 'adjustment' or (reason is not null and btrim(reason) <> ''))
);

-- Indexes
create index idx_recipe_items_recipe_id on public.recipe_items (recipe_id);
create index idx_recipe_items_material_id on public.recipe_items (material_id);
create index idx_purchases_supplier_id on public.purchases (supplier_id);
create index idx_purchases_date on public.purchases (purchase_date desc);
create index idx_purchase_items_purchase_id on public.purchase_items (purchase_id);
create index idx_purchase_items_material_id on public.purchase_items (material_id, created_at desc);
create index idx_rm_movements_material_id on public.raw_material_movements (material_id);
create index idx_fg_movements_product_id on public.finished_goods_movements (product_id);

-- ---------------------------------------------------------------------------
-- 2. updated_at Triggers
-- ---------------------------------------------------------------------------
create trigger trg_recipes_updated_at
  before update on public.recipes
  for each row execute function app.set_updated_at();

create trigger trg_raw_materials_updated_at
  before update on public.raw_materials
  for each row execute function app.set_updated_at();

create trigger trg_recipe_items_updated_at
  before update on public.recipe_items
  for each row execute function app.set_updated_at();

create trigger trg_suppliers_updated_at
  before update on public.suppliers
  for each row execute function app.set_updated_at();

create trigger trg_purchases_updated_at
  before update on public.purchases
  for each row execute function app.set_updated_at();

create trigger trg_purchase_items_updated_at
  before update on public.purchase_items
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Immutable Ledger Enforcement (§6.3) & RPC-Only Direct-Write Revocations (§7.2)
-- ---------------------------------------------------------------------------
create or replace function app.prevent_ledger_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is an immutable ledger; % is not allowed', tg_table_name, tg_op;
end;
$$;

create trigger trg_raw_material_movements_immutable
  before update or delete on public.raw_material_movements
  for each row execute function app.prevent_ledger_mutation();

create trigger trg_finished_goods_movements_immutable
  before update or delete on public.finished_goods_movements
  for each row execute function app.prevent_ledger_mutation();

revoke insert, update, delete, truncate on public.raw_material_movements from public, anon, authenticated;
revoke insert, update, delete, truncate on public.finished_goods_movements from public, anon, authenticated;
revoke insert, update, delete, truncate on public.purchases from public, anon, authenticated;
revoke insert, update, delete, truncate on public.purchase_items from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Stock Views (§5.3) and Helper latest_rate() (§8 rule 6)
-- ---------------------------------------------------------------------------
create or replace view public.v_raw_material_stock
with (security_invoker = true) as
select
  rm.id as material_id,
  rm.name,
  rm.unit,
  rm.reorder_level,
  rm.active,
  coalesce(sum(m.qty), 0)::numeric(12,3) as stock_qty
from public.raw_materials rm
left join public.raw_material_movements m on m.material_id = rm.id
where app.current_role() in ('owner', 'accountant')
group by rm.id, rm.name, rm.unit, rm.reorder_level, rm.active;

create or replace view public.v_finished_goods_stock
with (security_invoker = true) as
select
  p.id as product_id,
  p.name,
  p.recyclable,
  p.shelf_life_days,
  p.active,
  coalesce(sum(m.qty), 0)::integer as stock_qty
from public.products p
left join public.finished_goods_movements m on m.product_id = p.id
where app.current_role() in ('owner', 'accountant')
group by p.id, p.name, p.recyclable, p.shelf_life_days, p.active;

revoke all on public.v_raw_material_stock from public, anon;
grant select on public.v_raw_material_stock to authenticated;

revoke all on public.v_finished_goods_stock from public, anon;
grant select on public.v_finished_goods_stock to authenticated;

create or replace function public.latest_rate(p_material_id bigint)
returns numeric(12,2)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate numeric(12,2);
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  select pi.rate
  into v_rate
  from public.purchase_items pi
  join public.purchases pu on pu.id = pi.purchase_id
  where pi.material_id = p_material_id
  order by pu.purchase_date desc, pi.created_at desc, pi.id desc
  limit 1;

  return v_rate;
end;
$$;

revoke all on function public.latest_rate(bigint) from public, anon;
grant execute on function public.latest_rate(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Activity Log Trigger (§6.5)
-- ---------------------------------------------------------------------------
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

create trigger trg_purchases_log_activity
  after insert or update on public.purchases
  for each row execute function app.log_activity();

create trigger trg_product_prices_log_activity
  after insert on public.product_prices
  for each row execute function app.log_activity();

create trigger trg_customer_prices_log_activity
  after insert or update on public.customer_prices
  for each row execute function app.log_activity();

create trigger trg_rm_adjustments_log_activity
  after insert on public.raw_material_movements
  for each row
  when (new.type = 'adjustment')
  execute function app.log_activity();

create trigger trg_fg_adjustments_log_activity
  after insert on public.finished_goods_movements
  for each row
  when (new.type = 'adjustment')
  execute function app.log_activity();

-- ---------------------------------------------------------------------------
-- 6. Business RPCs (SECURITY DEFINER, explicit search_path, app.current_role())
-- ---------------------------------------------------------------------------

create or replace function public.create_purchase(
  p_supplier_id bigint,
  p_bill_no text,
  p_purchase_date date,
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
  v_purchase_id bigint;
  v_total numeric(12,2) := 0;
  v_item record;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select id into v_existing_id
    from public.purchases
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  if p_bill_no is null or btrim(p_bill_no) = '' then
    raise exception 'bill_no is required';
  end if;

  if p_purchase_date is null then
    raise exception 'purchase_date is required';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'items must be a non-empty array';
  end if;

  select coalesce(sum(round((qty * rate)::numeric, 2)), 0)
  into v_total
  from jsonb_to_recordset(p_items) as x(material_id bigint, qty numeric, rate numeric);

  insert into public.purchases (
    supplier_id,
    bill_no,
    purchase_date,
    total,
    notes,
    client_request_id,
    created_by
  )
  values (
    p_supplier_id,
    btrim(p_bill_no),
    p_purchase_date,
    v_total,
    p_notes,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_purchase_id;

  for v_item in
    select material_id, qty, rate
    from jsonb_to_recordset(p_items) as x(material_id bigint, qty numeric, rate numeric)
  loop
    if v_item.material_id is null or v_item.qty is null or v_item.qty <= 0 or v_item.rate is null or v_item.rate < 0 then
      raise exception 'each purchase item requires material_id, qty > 0, and rate >= 0';
    end if;

    insert into public.purchase_items (purchase_id, material_id, qty, rate)
    values (v_purchase_id, v_item.material_id, v_item.qty, v_item.rate);

    insert into public.raw_material_movements (
      material_id,
      qty,
      type,
      source_table,
      source_id,
      user_id
    )
    values (
      v_item.material_id,
      v_item.qty,
      'purchase',
      'purchases',
      v_purchase_id,
      auth.uid()
    );
  end loop;

  return v_purchase_id;
end;
$$;

revoke all on function public.create_purchase(bigint, text, date, jsonb, text, uuid) from public, anon;
grant execute on function public.create_purchase(bigint, text, date, jsonb, text, uuid) to authenticated;

create or replace function public.adjust_stock(
  p_kind text,
  p_item_id bigint,
  p_qty numeric,
  p_reason text,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_movement_id bigint;
  v_reason text;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  v_reason := btrim(coalesce(p_reason, ''));
  if v_reason = '' then
    raise exception 'reason is mandatory for stock adjustments';
  end if;

  if p_qty is null or p_qty = 0 then
    raise exception 'qty must be non-zero';
  end if;

  if p_kind = 'raw_material' then
    if p_client_request_id is not null then
      select id into v_existing_id
      from public.raw_material_movements
      where client_request_id = p_client_request_id;

      if v_existing_id is not null then
        return v_existing_id;
      end if;
    end if;

    insert into public.raw_material_movements (
      material_id,
      qty,
      type,
      source_table,
      reason,
      client_request_id,
      user_id
    )
    values (
      p_item_id,
      round(p_qty, 3),
      'adjustment',
      case when v_reason = 'opening stock' then 'opening_stock' else 'manual_adjustment' end,
      v_reason,
      p_client_request_id,
      auth.uid()
    )
    returning id into v_movement_id;

    return v_movement_id;
  elsif p_kind = 'finished_goods' then
    if p_qty <> trunc(p_qty) then
      raise exception 'finished goods qty must be a whole integer';
    end if;

    if p_client_request_id is not null then
      select id into v_existing_id
      from public.finished_goods_movements
      where client_request_id = p_client_request_id;

      if v_existing_id is not null then
        return v_existing_id;
      end if;
    end if;

    insert into public.finished_goods_movements (
      product_id,
      qty,
      type,
      source_table,
      reason,
      client_request_id,
      user_id
    )
    values (
      p_item_id,
      p_qty::integer,
      'adjustment',
      'manual_adjustment',
      v_reason,
      p_client_request_id,
      auth.uid()
    )
    returning id into v_movement_id;

    return v_movement_id;
  else
    raise exception 'kind must be raw_material or finished_goods';
  end if;
end;
$$;

revoke all on function public.adjust_stock(text, bigint, numeric, text, uuid) from public, anon;
grant execute on function public.adjust_stock(text, bigint, numeric, text, uuid) to authenticated;

create or replace function public.set_opening_stock(
  p_material_id bigint,
  p_qty numeric,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'opening stock qty must be greater than zero';
  end if;

  return public.adjust_stock(
    'raw_material',
    p_material_id,
    p_qty,
    'opening stock',
    p_client_request_id
  );
end;
$$;

revoke all on function public.set_opening_stock(bigint, numeric, uuid) from public, anon;
grant execute on function public.set_opening_stock(bigint, numeric, uuid) to authenticated;

create or replace function public.change_price(
  p_product_id bigint,
  p_price numeric
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_price_id bigint;
  v_rounded numeric(12,2);
begin
  if app.current_role() <> 'owner' then
    raise exception 'forbidden: owner role required' using errcode = '42501';
  end if;

  if p_price is null or p_price < 0 then
    raise exception 'price must be non-negative';
  end if;

  v_rounded := round(p_price, 2);

  update public.products
  set price = v_rounded
  where id = p_product_id;

  if not found then
    raise exception 'product not found';
  end if;

  insert into public.product_prices (product_id, price, changed_by)
  values (p_product_id, v_rounded, auth.uid())
  returning id into v_price_id;

  return v_price_id;
end;
$$;

revoke all on function public.change_price(bigint, numeric) from public, anon;
grant execute on function public.change_price(bigint, numeric) to authenticated;

create or replace function public.set_customer_price(
  p_customer_id bigint,
  p_product_id bigint,
  p_price numeric,
  p_active boolean default true
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cp_id bigint;
  v_rounded numeric(12,2);
begin
  if app.current_role() <> 'owner' then
    raise exception 'forbidden: owner role required' using errcode = '42501';
  end if;

  if p_price is null or p_price < 0 then
    raise exception 'price must be non-negative';
  end if;

  v_rounded := round(p_price, 2);

  insert into public.customer_prices (customer_id, product_id, price, active)
  values (p_customer_id, p_product_id, v_rounded, coalesce(p_active, true))
  on conflict (customer_id, product_id) do update
    set price = excluded.price,
        active = excluded.active
  returning id into v_cp_id;

  return v_cp_id;
end;
$$;

revoke all on function public.set_customer_price(bigint, bigint, numeric, boolean) from public, anon;
grant execute on function public.set_customer_price(bigint, bigint, numeric, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Row Level Security Policies (§7.2)
-- ---------------------------------------------------------------------------
alter table public.recipes enable row level security;
alter table public.recipe_items enable row level security;
alter table public.raw_materials enable row level security;
alter table public.suppliers enable row level security;
alter table public.purchases enable row level security;
alter table public.purchase_items enable row level security;
alter table public.raw_material_movements enable row level security;
alter table public.finished_goods_movements enable row level security;

-- recipes: owner R/W, accountant R, sales R
create policy recipes_select_authenticated
  on public.recipes for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy recipes_insert_owner
  on public.recipes for insert to authenticated
  with check (app.current_role() = 'owner');

create policy recipes_update_owner
  on public.recipes for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy recipes_delete_owner
  on public.recipes for delete to authenticated
  using (app.current_role() = 'owner');

-- recipe_items: owner R/W, accountant R, sales R
create policy recipe_items_select_authenticated
  on public.recipe_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant', 'sales'));

create policy recipe_items_insert_owner
  on public.recipe_items for insert to authenticated
  with check (app.current_role() = 'owner');

create policy recipe_items_update_owner
  on public.recipe_items for update to authenticated
  using (app.current_role() = 'owner')
  with check (app.current_role() = 'owner');

create policy recipe_items_delete_owner
  on public.recipe_items for delete to authenticated
  using (app.current_role() = 'owner');

-- raw_materials: owner R/W, accountant R/W, sales -
create policy raw_materials_select_owner_accountant
  on public.raw_materials for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy raw_materials_insert_owner_accountant
  on public.raw_materials for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant'));

create policy raw_materials_update_owner_accountant
  on public.raw_materials for update to authenticated
  using (app.current_role() in ('owner', 'accountant'))
  with check (app.current_role() in ('owner', 'accountant'));

create policy raw_materials_delete_owner_accountant
  on public.raw_materials for delete to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- suppliers: owner R/W, accountant R/W, sales -
create policy suppliers_select_owner_accountant
  on public.suppliers for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy suppliers_insert_owner_accountant
  on public.suppliers for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant'));

create policy suppliers_update_owner_accountant
  on public.suppliers for update to authenticated
  using (app.current_role() in ('owner', 'accountant'))
  with check (app.current_role() in ('owner', 'accountant'));

create policy suppliers_delete_owner_accountant
  on public.suppliers for delete to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- purchases & purchase_items: owner/accountant SELECT only (writes via create_purchase RPC)
create policy purchases_select_owner_accountant
  on public.purchases for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy purchase_items_select_owner_accountant
  on public.purchase_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- movements: owner/accountant SELECT only (immutable; writes via RPCs only)
create policy raw_material_movements_select_owner_accountant
  on public.raw_material_movements for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy finished_goods_movements_select_owner_accountant
  on public.finished_goods_movements for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));
