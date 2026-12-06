-- Week 3 Database Migration: Production Plans, Batches, Recycling, Views, RPCs, RLS

-- ---------------------------------------------------------------------------
-- 1. Sequence
-- ---------------------------------------------------------------------------
create sequence if not exists public.batch_no_seq start with 1 increment by 1;
revoke all on sequence public.batch_no_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------

create table public.production_plans (
  id bigint generated always as identity primary key,
  plan_date date not null unique,
  notes text,
  day_closed_at timestamptz,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.production_plan_items (
  id bigint generated always as identity primary key,
  plan_id bigint not null references public.production_plans(id) on delete cascade,
  product_id bigint not null references public.products(id),
  ordered_qty integer not null default 0 check (ordered_qty >= 0),
  planned_qty integer not null default 0 check (planned_qty >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, product_id)
);

create table public.production_batches (
  id bigint generated always as identity primary key,
  batch_no text not null unique,
  production_date date not null,
  expiry_date date not null,
  product_id bigint not null references public.products(id),
  qty_produced integer not null check (qty_produced > 0),
  wastage_qty integer not null default 0 check (wastage_qty >= 0),
  wastage_reason text,
  recycled_used numeric(12,3) not null default 0 check (recycled_used >= 0),
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.batch_materials (
  id bigint generated always as identity primary key,
  batch_id bigint not null references public.production_batches(id) on delete cascade,
  material_id bigint not null references public.raw_materials(id),
  planned_qty numeric(12,3) not null check (planned_qty >= 0),
  qty_used numeric(12,3) not null check (qty_used >= 0),
  is_overridden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, material_id)
);

create table public.recycle_entries (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  qty_returned numeric(12,3) not null check (qty_returned > 0),
  loss_pct numeric(5,2) not null check (loss_pct >= 20 and loss_pct <= 30),
  loss_qty numeric(12,3) not null check (loss_qty >= 0),
  usable_qty numeric(12,3) not null check (usable_qty >= 0),
  loss_value numeric(12,2) not null default 0 check (loss_value >= 0),
  entry_date date not null default current_date,
  source text not null,
  source_id bigint,
  client_request_id uuid unique,
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.recycled_stock_movements (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id),
  qty numeric(12,3) not null check (qty <> 0),
  source_table text not null,
  source_id bigint,
  user_id uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index idx_production_plans_date on public.production_plans (plan_date desc);
create index idx_production_plan_items_plan_id on public.production_plan_items (plan_id);
create index idx_production_batches_date on public.production_batches (production_date desc);
create index idx_production_batches_product_id on public.production_batches (product_id);
create index idx_batch_materials_batch_id on public.batch_materials (batch_id);
create index idx_recycle_entries_date on public.recycle_entries (entry_date desc);
create index idx_recycle_entries_product_id on public.recycle_entries (product_id);
create index idx_recycled_stock_movements_product_id on public.recycled_stock_movements (product_id);

-- ---------------------------------------------------------------------------
-- 3. updated_at Triggers
-- ---------------------------------------------------------------------------
create trigger trg_production_plans_updated_at
  before update on public.production_plans
  for each row execute function app.set_updated_at();

create trigger trg_production_plan_items_updated_at
  before update on public.production_plan_items
  for each row execute function app.set_updated_at();

create trigger trg_production_batches_updated_at
  before update on public.production_batches
  for each row execute function app.set_updated_at();

create trigger trg_batch_materials_updated_at
  before update on public.batch_materials
  for each row execute function app.set_updated_at();

create trigger trg_recycle_entries_updated_at
  before update on public.recycle_entries
  for each row execute function app.set_updated_at();

create trigger trg_recycled_stock_movements_updated_at
  before update on public.recycled_stock_movements
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4. Immutable Ledger Enforcement & Audit Triggers
-- ---------------------------------------------------------------------------
create trigger trg_recycled_stock_movements_immutable
  before update or delete on public.recycled_stock_movements
  for each row execute function app.prevent_ledger_mutation();

create trigger trg_production_batches_log_activity
  after insert or update on public.production_batches
  for each row execute function app.log_activity();

create trigger trg_recycle_entries_log_activity
  after insert on public.recycle_entries
  for each row execute function app.log_activity();

-- ---------------------------------------------------------------------------
-- 5. Row Level Security & Direct-Write Revocations (§7.2)
-- ---------------------------------------------------------------------------
alter table public.production_plans enable row level security;
alter table public.production_plan_items enable row level security;
alter table public.production_batches enable row level security;
alter table public.batch_materials enable row level security;
alter table public.recycle_entries enable row level security;
alter table public.recycled_stock_movements enable row level security;

revoke insert, update, delete, truncate on public.production_plans from public, anon, authenticated;
revoke insert, update, delete, truncate on public.production_plan_items from public, anon, authenticated;
revoke insert, update, delete, truncate on public.production_batches from public, anon, authenticated;
revoke insert, update, delete, truncate on public.batch_materials from public, anon, authenticated;
revoke insert, update, delete, truncate on public.recycle_entries from public, anon, authenticated;
revoke insert, update, delete, truncate on public.recycled_stock_movements from public, anon, authenticated;

create policy production_plans_select_owner_accountant
  on public.production_plans for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy production_plan_items_select_owner_accountant
  on public.production_plan_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy production_batches_select_owner_accountant
  on public.production_batches for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy batch_materials_select_owner_accountant
  on public.batch_materials for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy recycle_entries_select_owner_accountant
  on public.recycle_entries for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy recycled_stock_movements_select_owner_accountant
  on public.recycled_stock_movements for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

-- ---------------------------------------------------------------------------
-- 6. Views (owner & accountant only, security_invoker = true)
-- ---------------------------------------------------------------------------

create or replace view public.v_recycled_stock
with (security_invoker = true) as
select
  p.id as product_id,
  p.name,
  p.recyclable,
  p.active,
  coalesce(sum(m.qty), 0)::numeric(12,3) as stock_qty
from public.products p
left join public.recycled_stock_movements m on m.product_id = p.id
where app.current_role() in ('owner', 'accountant')
group by p.id, p.name, p.recyclable, p.active;

create or replace view public.v_product_cost
with (security_invoker = true) as
select
  p.id as product_id,
  p.name as product_name,
  p.price as selling_price,
  round(
    coalesce(
      sum(
        ri.qty_per_100_pieces * coalesce(
          case
            when app.current_role() in ('owner', 'accountant')
              then public.latest_rate(ri.material_id)
            else 0
          end,
          0
        )
      ),
      0
    ),
    2
  )::numeric(12,2) as cost_per_100_pieces,
  round(
    coalesce(
      sum(
        ri.qty_per_100_pieces * coalesce(
          case
            when app.current_role() in ('owner', 'accountant')
              then public.latest_rate(ri.material_id)
            else 0
          end,
          0
        )
      ),
      0
    ) / 100.0,
    4
  )::numeric(12,4) as cost_per_piece
from public.products p
left join public.recipes r on r.product_id = p.id and r.active = true
left join public.recipe_items ri on ri.recipe_id = r.id
where app.current_role() in ('owner', 'accountant')
group by p.id, p.name, p.price;

create or replace view public.v_wastage_report
with (security_invoker = true) as
with fg_wastage as (
  select
    coalesce(
      pb.production_date,
      del.delivered_on,
      (fgm.created_at at time zone 'Asia/Kolkata')::date
    ) as report_date,
    fgm.product_id,
    sum(-fgm.qty)::numeric(12,3) as wastage_qty
  from public.finished_goods_movements fgm
  left join public.production_batches pb
    on fgm.source_table = 'production_batches' and pb.id = fgm.source_id
  left join public.delivery_items di
    on fgm.source_table = 'delivery_items' and di.id = fgm.source_id
  left join public.deliveries del
    on del.id = di.delivery_id
  where fgm.type = 'wastage'
    and app.current_role() in ('owner', 'accountant')
  group by 1, 2
),
rec_loss as (
  select
    re.entry_date as report_date,
    re.product_id,
    sum(re.loss_qty)::numeric(12,3) as recycle_loss_qty,
    sum(re.loss_value)::numeric(12,2) as recycle_loss_value
  from public.recycle_entries re
  where app.current_role() in ('owner', 'accountant')
  group by 1, 2
),
combined as (
  select
    coalesce(fw.report_date, rl.report_date) as report_date,
    coalesce(fw.product_id, rl.product_id) as product_id,
    coalesce(fw.wastage_qty, 0)::numeric(12,3) as wastage_qty,
    coalesce(rl.recycle_loss_qty, 0)::numeric(12,3) as recycle_loss_qty,
    coalesce(rl.recycle_loss_value, 0)::numeric(12,2) as recycle_loss_value
  from fg_wastage fw
  full outer join rec_loss rl
    on rl.report_date = fw.report_date and rl.product_id = fw.product_id
)
select
  c.report_date,
  c.product_id,
  p.name as product_name,
  c.wastage_qty,
  round(c.wastage_qty * coalesce(pc.cost_per_piece, 0), 2)::numeric(12,2) as wastage_value,
  c.recycle_loss_qty,
  c.recycle_loss_value,
  (c.wastage_qty + c.recycle_loss_qty)::numeric(12,3) as total_loss_qty,
  (round(c.wastage_qty * coalesce(pc.cost_per_piece, 0), 2) + c.recycle_loss_value)::numeric(12,2) as total_loss_value
from combined c
join public.products p on p.id = c.product_id
left join public.v_product_cost pc on pc.product_id = c.product_id
where app.current_role() in ('owner', 'accountant');

revoke all on public.v_recycled_stock from public, anon;
grant select on public.v_recycled_stock to authenticated;

revoke all on public.v_product_cost from public, anon;
grant select on public.v_product_cost to authenticated;

revoke all on public.v_wastage_report from public, anon;
grant select on public.v_wastage_report to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Internal Recycling Helper (usable by recycle_stock & confirm_delivery)
-- ---------------------------------------------------------------------------
create or replace function app.create_recycle_entry(
  p_product_id bigint,
  p_qty numeric,
  p_loss_pct numeric default 25,
  p_entry_date date default current_date,
  p_source text default 'closing_stock',
  p_source_id bigint default null,
  p_client_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_id bigint;
  v_recyclable boolean;
  v_loss_pct numeric(5,2);
  v_qty numeric(12,3);
  v_loss_qty numeric(12,3);
  v_usable_qty numeric(12,3);
  v_cost_per_piece numeric;
  v_loss_value numeric(12,2);
  v_entry_date date;
  v_recycle_id bigint;
begin
  if p_client_request_id is not null then
    select id into v_existing_id
    from public.recycle_entries
    where client_request_id = p_client_request_id;

    if v_existing_id is not null then
      return v_existing_id;
    end if;
  end if;

  select recyclable into v_recyclable
  from public.products
  where id = p_product_id;

  if not found then
    raise exception 'product not found';
  end if;

  if not v_recyclable then
    raise exception 'product % is not recyclable', p_product_id;
  end if;

  if p_qty is null or p_qty <= 0 then
    raise exception 'qty must be greater than zero';
  end if;

  v_qty := round(p_qty, 3);

  if p_loss_pct is null or p_loss_pct < 20 or p_loss_pct > 30 then
    raise exception 'loss_pct must be between 20 and 30';
  end if;

  v_loss_pct := round(p_loss_pct, 2);
  v_entry_date := coalesce(p_entry_date, current_date);

  if p_source = 'closing_stock' and v_qty <> trunc(v_qty) then
    raise exception 'closing stock recycle qty must be a whole integer';
  end if;

  v_loss_qty := round((v_qty * v_loss_pct) / 100.0, 3);
  v_usable_qty := round(v_qty - v_loss_qty, 3);

  select coalesce(
    sum(
      (ri.qty_per_100_pieces / 100.0) * coalesce(
        (
          select pi.rate
          from public.purchase_items pi
          join public.purchases pu on pu.id = pi.purchase_id
          where pi.material_id = ri.material_id
          order by pu.purchase_date desc, pi.created_at desc, pi.id desc
          limit 1
        ),
        0
      )
    ),
    0
  )
  into v_cost_per_piece
  from public.recipes r
  join public.recipe_items ri on ri.recipe_id = r.id
  where r.product_id = p_product_id
    and r.active = true;

  v_loss_value := round(v_loss_qty * v_cost_per_piece, 2);

  insert into public.recycle_entries (
    product_id,
    qty_returned,
    loss_pct,
    loss_qty,
    usable_qty,
    loss_value,
    entry_date,
    source,
    source_id,
    client_request_id,
    user_id
  )
  values (
    p_product_id,
    v_qty,
    v_loss_pct,
    v_loss_qty,
    v_usable_qty,
    v_loss_value,
    v_entry_date,
    coalesce(nullif(btrim(p_source), ''), 'closing_stock'),
    p_source_id,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_recycle_id;

  if p_source = 'closing_stock' then
    insert into public.finished_goods_movements (
      product_id,
      qty,
      type,
      source_table,
      source_id,
      user_id
    )
    values (
      p_product_id,
      -(v_qty::integer),
      'recycle',
      'recycle_entries',
      v_recycle_id,
      auth.uid()
    );

    update public.production_plans
    set day_closed_at = now()
    where plan_date = v_entry_date;
  end if;

  if v_usable_qty > 0 then
    insert into public.recycled_stock_movements (
      product_id,
      qty,
      source_table,
      source_id,
      user_id
    )
    values (
      p_product_id,
      v_usable_qty,
      'recycle_entries',
      v_recycle_id,
      auth.uid()
    );
  end if;

  return v_recycle_id;
end;
$$;

revoke all on function app.create_recycle_entry(bigint, numeric, numeric, date, text, bigint, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 8. Business RPCs (SECURITY DEFINER, owner & accountant only)
-- ---------------------------------------------------------------------------

create or replace function public.create_production_plan(
  p_plan_date date
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_id bigint;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_plan_date is null then
    raise exception 'plan_date is required';
  end if;

  insert into public.production_plans (plan_date, created_by)
  values (p_plan_date, auth.uid())
  on conflict (plan_date) do update
    set updated_at = now()
  returning id into v_plan_id;

  insert into public.production_plan_items (plan_id, product_id, ordered_qty, planned_qty)
  select
    v_plan_id,
    s.product_id,
    sum(s.total_qty)::integer,
    sum(s.total_qty)::integer
  from public.v_daily_order_summary s
  where s.delivery_date = p_plan_date
  group by s.product_id
  on conflict (plan_id, product_id) do update
    set ordered_qty = excluded.ordered_qty;

  -- D-02: Orders move New -> Pending when included in a production plan
  update public.orders
  set status = 'Pending'
  where delivery_date = p_plan_date
    and status = 'New';

  return v_plan_id;
end;
$$;

revoke all on function public.create_production_plan(date) from public, anon;
grant execute on function public.create_production_plan(date) to authenticated;

create or replace function public.update_production_plan_item(
  p_plan_id bigint,
  p_product_id bigint,
  p_planned_qty integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_planned_qty is null or p_planned_qty < 0 then
    raise exception 'planned_qty must be >= 0';
  end if;

  if not exists (select 1 from public.production_plans where id = p_plan_id) then
    raise exception 'production plan not found';
  end if;

  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'product not found';
  end if;

  insert into public.production_plan_items (plan_id, product_id, ordered_qty, planned_qty)
  values (p_plan_id, p_product_id, 0, p_planned_qty)
  on conflict (plan_id, product_id) do update
    set planned_qty = excluded.planned_qty;
end;
$$;

revoke all on function public.update_production_plan_item(bigint, bigint, integer) from public, anon;
grant execute on function public.update_production_plan_item(bigint, bigint, integer) to authenticated;

create or replace function public.record_batch(
  p_product_id bigint,
  p_production_date date,
  p_qty_produced integer,
  p_wastage_qty integer default 0,
  p_wastage_reason text default null,
  p_overrides jsonb default '[]'::jsonb,
  p_recycled_used numeric default 0,
  p_allow_negative boolean default false,
  p_negative_reason text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.production_batches%rowtype;
  v_product public.products%rowtype;
  v_recipe_id bigint;
  v_expiry_date date;
  v_batch_no text;
  v_batch_id bigint;
  v_wastage_qty integer;
  v_wastage_reason text;
  v_recycled_used numeric(12,3);
  v_recycled_avail numeric(12,3);
  v_negative_reason text;
  v_overrides jsonb;
  v_mat record;
  v_current_stock numeric(12,3);
  v_remaining jsonb;
begin
  if app.current_role() not in ('owner', 'accountant') then
    raise exception 'forbidden: owner or accountant role required' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select * into v_existing
    from public.production_batches
    where client_request_id = p_client_request_id;

    if found then
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'material_id', rm.id,
            'name', rm.name,
            'unit', rm.unit,
            'stock_qty', coalesce(s.stock_qty, 0)
          )
          order by rm.id
        ),
        '[]'::jsonb
      )
      into v_remaining
      from public.batch_materials bm
      join public.raw_materials rm on rm.id = bm.material_id
      left join public.v_raw_material_stock s on s.material_id = rm.id
      where bm.batch_id = v_existing.id;

      return jsonb_build_object(
        'batch_id', v_existing.id,
        'batch_no', v_existing.batch_no,
        'expiry_date', v_existing.expiry_date,
        'remaining_materials', v_remaining
      );
    end if;
  end if;

  if p_production_date is null then
    raise exception 'production_date is required';
  end if;

  if p_qty_produced is null or p_qty_produced <= 0 then
    raise exception 'qty_produced must be greater than zero';
  end if;

  v_wastage_qty := coalesce(p_wastage_qty, 0);
  if v_wastage_qty < 0 then
    raise exception 'wastage_qty must be >= 0';
  end if;
  v_wastage_reason := nullif(btrim(coalesce(p_wastage_reason, '')), '');

  v_recycled_used := round(coalesce(p_recycled_used, 0), 3);
  if v_recycled_used < 0 then
    raise exception 'recycled_used must be >= 0';
  end if;

  v_overrides := coalesce(p_overrides, '[]'::jsonb);
  if jsonb_typeof(v_overrides) <> 'array' then
    raise exception 'overrides must be a JSON array';
  end if;

  v_negative_reason := nullif(btrim(coalesce(p_negative_reason, '')), '');

  select * into v_product
  from public.products
  where id = p_product_id;

  if not found then
    raise exception 'product not found';
  end if;

  if v_recycled_used > 0 then
    if not v_product.recyclable then
      raise exception 'recycled stock can only be used for recyclable products';
    end if;

    select coalesce(sum(qty), 0)::numeric(12,3)
    into v_recycled_avail
    from public.recycled_stock_movements
    where product_id = p_product_id;

    if v_recycled_avail < v_recycled_used then
      raise exception 'insufficient recycled stock (available %, requested %)', v_recycled_avail, v_recycled_used;
    end if;
  end if;

  select id into v_recipe_id
  from public.recipes
  where product_id = p_product_id
    and active = true;

  if not found then
    raise exception 'active recipe not found for product %', p_product_id;
  end if;

  v_expiry_date := p_production_date + v_product.shelf_life_days;

  -- Validate overrides and raw material stock levels before writing
  for v_mat in
    with override_rows as (
      select
        x.material_id,
        round(coalesce(x.qty_used, x.qty), 3) as qty_used
      from jsonb_to_recordset(v_overrides) as x(material_id bigint, qty_used numeric, qty numeric)
    ),
    recipe_rows as (
      select
        ri.material_id,
        round((ri.qty_per_100_pieces * p_qty_produced) / 100.0, 3) as planned_qty
      from public.recipe_items ri
      where ri.recipe_id = v_recipe_id
    )
    select
      coalesce(rr.material_id, ov.material_id) as material_id,
      coalesce(rr.planned_qty, 0)::numeric(12,3) as planned_qty,
      coalesce(ov.qty_used, rr.planned_qty)::numeric(12,3) as qty_used,
      (ov.material_id is not null and ov.qty_used is distinct from coalesce(rr.planned_qty, 0)) as is_overridden
    from recipe_rows rr
    full outer join override_rows ov on ov.material_id = rr.material_id
  loop
    if v_mat.material_id is null or v_mat.qty_used is null or v_mat.qty_used < 0 then
      raise exception 'material override requires valid material_id and qty_used >= 0';
    end if;

    if v_mat.qty_used > 0 then
      select coalesce(sum(qty), 0)::numeric(12,3)
      into v_current_stock
      from public.raw_material_movements
      where material_id = v_mat.material_id;

      if (v_current_stock - v_mat.qty_used) < 0 then
        if not coalesce(p_allow_negative, false) or v_negative_reason is null then
          raise exception 'insufficient raw material stock for material % (available %, required %)',
            v_mat.material_id, v_current_stock, v_mat.qty_used;
        end if;
      end if;
    end if;
  end loop;

  v_batch_no := 'B-' || to_char(p_production_date, 'YYYYMMDD') || '-' || lpad(nextval('public.batch_no_seq')::text, 4, '0');

  insert into public.production_batches (
    batch_no,
    production_date,
    expiry_date,
    product_id,
    qty_produced,
    wastage_qty,
    wastage_reason,
    recycled_used,
    client_request_id,
    created_by
  )
  values (
    v_batch_no,
    p_production_date,
    v_expiry_date,
    p_product_id,
    p_qty_produced,
    v_wastage_qty,
    v_wastage_reason,
    v_recycled_used,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_batch_id;

  -- Record batch_materials, deduct raw_material_movements, and log overrides
  for v_mat in
    with override_rows as (
      select
        x.material_id,
        round(coalesce(x.qty_used, x.qty), 3) as qty_used
      from jsonb_to_recordset(v_overrides) as x(material_id bigint, qty_used numeric, qty numeric)
    ),
    recipe_rows as (
      select
        ri.material_id,
        round((ri.qty_per_100_pieces * p_qty_produced) / 100.0, 3) as planned_qty
      from public.recipe_items ri
      where ri.recipe_id = v_recipe_id
    )
    select
      coalesce(rr.material_id, ov.material_id) as material_id,
      coalesce(rr.planned_qty, 0)::numeric(12,3) as planned_qty,
      coalesce(ov.qty_used, rr.planned_qty)::numeric(12,3) as qty_used,
      (ov.material_id is not null and ov.qty_used is distinct from coalesce(rr.planned_qty, 0)) as is_overridden
    from recipe_rows rr
    full outer join override_rows ov on ov.material_id = rr.material_id
  loop
    insert into public.batch_materials (batch_id, material_id, planned_qty, qty_used, is_overridden)
    values (v_batch_id, v_mat.material_id, v_mat.planned_qty, v_mat.qty_used, v_mat.is_overridden);

    if v_mat.qty_used > 0 then
      select coalesce(sum(qty), 0)::numeric(12,3)
      into v_current_stock
      from public.raw_material_movements
      where material_id = v_mat.material_id;

      insert into public.raw_material_movements (
        material_id,
        qty,
        type,
        source_table,
        source_id,
        batch_id,
        reason,
        user_id
      )
      values (
        v_mat.material_id,
        -v_mat.qty_used,
        'production_use',
        'production_batches',
        v_batch_id,
        v_batch_id,
        case when (v_current_stock - v_mat.qty_used) < 0 then v_negative_reason else null end,
        auth.uid()
      );
    end if;

    if v_mat.is_overridden then
      insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
      values (
        auth.uid(),
        'OVERRIDE',
        'batch_materials',
        v_batch_id::text,
        jsonb_build_object(
          'batch_id', v_batch_id,
          'material_id', v_mat.material_id,
          'planned_qty', v_mat.planned_qty,
          'qty_used', v_mat.qty_used
        ),
        now()
      );
    end if;
  end loop;

  -- Add finished goods production output
  insert into public.finished_goods_movements (
    product_id,
    qty,
    type,
    source_table,
    source_id,
    batch_id,
    user_id
  )
  values (
    p_product_id,
    p_qty_produced,
    'production_output',
    'production_batches',
    v_batch_id,
    v_batch_id,
    auth.uid()
  );

  -- Record wastage if wastage_qty > 0
  if v_wastage_qty > 0 then
    insert into public.finished_goods_movements (
      product_id,
      qty,
      type,
      source_table,
      source_id,
      batch_id,
      reason,
      user_id
    )
    values (
      p_product_id,
      -v_wastage_qty,
      'wastage',
      'production_batches',
      v_batch_id,
      v_batch_id,
      v_wastage_reason,
      auth.uid()
    );
  end if;

  -- Deduct recycled stock if recycled_used > 0
  if v_recycled_used > 0 then
    insert into public.recycled_stock_movements (
      product_id,
      qty,
      source_table,
      source_id,
      user_id
    )
    values (
      p_product_id,
      -v_recycled_used,
      'production_batches',
      v_batch_id,
      auth.uid()
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'material_id', rm.id,
        'name', rm.name,
        'unit', rm.unit,
        'stock_qty', coalesce(s.stock_qty, 0)
      )
      order by rm.id
    ),
    '[]'::jsonb
  )
  into v_remaining
  from public.batch_materials bm
  join public.raw_materials rm on rm.id = bm.material_id
  left join public.v_raw_material_stock s on s.material_id = rm.id
  where bm.batch_id = v_batch_id;

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'batch_no', v_batch_no,
    'expiry_date', v_expiry_date,
    'remaining_materials', v_remaining
  );
end;
$$;

revoke all on function public.record_batch(bigint, date, integer, integer, text, jsonb, numeric, boolean, text, uuid) from public, anon;
grant execute on function public.record_batch(bigint, date, integer, integer, text, jsonb, numeric, boolean, text, uuid) to authenticated;

create or replace function public.recycle_stock(
  p_product_id bigint,
  p_qty numeric,
  p_loss_pct numeric default 25,
  p_entry_date date default current_date,
  p_source text default 'closing_stock',
  p_source_id bigint default null,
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

  return app.create_recycle_entry(
    p_product_id,
    p_qty,
    p_loss_pct,
    p_entry_date,
    p_source,
    p_source_id,
    p_client_request_id
  );
end;
$$;

revoke all on function public.recycle_stock(bigint, numeric, numeric, date, text, bigint, uuid) from public, anon;
grant execute on function public.recycle_stock(bigint, numeric, numeric, date, text, bigint, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Update confirm_delivery so recyclable returns enter recycled stock
-- ---------------------------------------------------------------------------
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

        perform app.create_recycle_entry(
          v_oi.product_id,
          v_returned,
          25.00,
          v_delivery.delivered_on,
          'delivery_return',
          v_di.id,
          null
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
