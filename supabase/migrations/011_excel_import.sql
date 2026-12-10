-- Week 5 Database Migration (Part 2): One-Time Excel Import
-- PRD §4.12; Architecture §4.2, §6.4, §7.2
--
-- Table:
--   - public.import_batches (owner-only RLS, direct writes revoked)
--
-- Owner-only RPCs (SECURITY DEFINER, SET search_path = ''):
--   - public.import_customers(p_rows jsonb, p_mode text default 'skip', p_client_request_id uuid default null)
--   - public.import_products(p_rows jsonb, p_mode text default 'skip', p_client_request_id uuid default null)
--   - public.import_suppliers(p_rows jsonb, p_mode text default 'skip', p_client_request_id uuid default null)
--   - public.import_employees(p_rows jsonb, p_mode text default 'skip', p_client_request_id uuid default null)
--   - public.import_raw_materials(p_rows jsonb, p_mode text default 'skip', p_client_request_id uuid default null)

-- ---------------------------------------------------------------------------
-- 1. Import Batch Tracking Table
-- ---------------------------------------------------------------------------
create table public.import_batches (
  id bigint generated always as identity primary key,
  sheet_name text not null check (sheet_name in ('customers', 'products', 'suppliers', 'employees', 'raw_materials')),
  mode text not null check (mode in ('skip', 'update')),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  updated_count integer not null default 0 check (updated_count >= 0),
  skipped_count integer not null default 0 check (skipped_count >= 0),
  client_request_id uuid unique,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_import_batches_created_at
  on public.import_batches (created_at desc);

create trigger trg_import_batches_updated_at
  before update on public.import_batches
  for each row execute function app.set_updated_at();

alter table public.import_batches enable row level security;

revoke insert, update, delete, truncate on public.import_batches from public, anon, authenticated;

create policy import_batches_select_owner
  on public.import_batches for select to authenticated
  using (app.current_role() = 'owner');

-- ---------------------------------------------------------------------------
-- 2. Internal Import Helpers (role check, idempotency, summary audit log)
-- ---------------------------------------------------------------------------
create or replace function app.import_check_and_prepare(
  p_sheet_name text,
  p_rows jsonb,
  p_mode text,
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text;
  v_existing public.import_batches%rowtype;
begin
  if app.current_role() <> 'owner' then
    raise exception 'forbidden: owner role required' using errcode = '42501';
  end if;

  v_mode := lower(btrim(coalesce(p_mode, '')));
  if v_mode not in ('skip', 'update') then
    raise exception 'mode must be skip or update';
  end if;

  if p_client_request_id is not null then
    select * into v_existing
    from public.import_batches
    where client_request_id = p_client_request_id;

    if found then
      if v_existing.sheet_name <> p_sheet_name then
        raise exception 'client_request_id already used for %', v_existing.sheet_name;
      end if;

      return jsonb_build_object(
        'batch_id', v_existing.id,
        'sheet_name', v_existing.sheet_name,
        'mode', v_existing.mode,
        'inserted', v_existing.inserted_count,
        'updated', v_existing.updated_count,
        'skipped', v_existing.skipped_count
      );
    end if;
  end if;

  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'rows must be a non-empty JSON array';
  end if;

  return null;
end;
$$;

revoke all on function app.import_check_and_prepare(text, jsonb, text, uuid) from public, anon, authenticated;

create or replace function app.import_finalize_batch(
  p_sheet_name text,
  p_mode text,
  p_inserted integer,
  p_updated integer,
  p_skipped integer,
  p_client_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode text;
  v_batch_id bigint;
begin
  v_mode := lower(btrim(p_mode));

  insert into public.import_batches (
    sheet_name,
    mode,
    inserted_count,
    updated_count,
    skipped_count,
    client_request_id,
    created_by
  )
  values (
    p_sheet_name,
    v_mode,
    p_inserted,
    p_updated,
    p_skipped,
    p_client_request_id,
    auth.uid()
  )
  returning id into v_batch_id;

  -- Write ONE summary row to activity_log with counts only (no personal data dumps)
  insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
  values (
    auth.uid(),
    'IMPORT',
    'import_batches',
    v_batch_id::text,
    jsonb_build_object(
      'sheet_name', p_sheet_name,
      'mode', v_mode,
      'inserted', p_inserted,
      'updated', p_updated,
      'skipped', p_skipped
    ),
    now()
  );

  return jsonb_build_object(
    'batch_id', v_batch_id,
    'sheet_name', p_sheet_name,
    'mode', v_mode,
    'inserted', p_inserted,
    'updated', p_updated,
    'skipped', p_skipped
  );
end;
$$;

revoke all on function app.import_finalize_batch(text, text, integer, integer, integer, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. RPC: public.import_customers
-- ---------------------------------------------------------------------------
create or replace function public.import_customers(
  p_rows jsonb,
  p_mode text default 'skip',
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_mode text;
  v_idx integer := 0;
  v_elem jsonb;
  v_name text;
  v_type text;
  v_contact text;
  v_delivery_address text;
  v_route_id bigint;
  v_route_name text;
  v_gst_no text;
  v_payment_terms text;
  v_credit_limit numeric(12,2);
  v_opening_bal numeric(12,2);
  v_active boolean;
  v_existing public.customers%rowtype;
  v_cust_id bigint;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  v_cached := app.import_check_and_prepare('customers', p_rows, p_mode, p_client_request_id);
  if v_cached is not null then
    return v_cached;
  end if;
  v_mode := lower(btrim(p_mode));

  for v_elem in select value from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'row %: expected JSON object', v_idx;
    end if;

    v_name := nullif(btrim(coalesce(v_elem ->> 'name', '')), '');
    if v_name is null then
      raise exception 'row %: customer name is required', v_idx;
    end if;

    v_type := lower(btrim(coalesce(v_elem ->> 'type', '')));
    if v_type not in ('retailer', 'hotel', 'canteen', 'distributor') then
      raise exception 'row %: invalid customer type "%"; must be retailer, hotel, canteen, or distributor', v_idx, coalesce(v_elem ->> 'type', '');
    end if;

    v_contact := nullif(btrim(coalesce(v_elem ->> 'contact', '')), '');
    v_delivery_address := nullif(btrim(coalesce(v_elem ->> 'delivery_address', '')), '');
    v_gst_no := nullif(btrim(coalesce(v_elem ->> 'gst_no', '')), '');
    v_payment_terms := nullif(btrim(coalesce(v_elem ->> 'payment_terms', '')), '');

    v_route_id := null;
    if nullif(btrim(coalesce(v_elem ->> 'route_id', '')), '') is not null then
      v_route_id := (v_elem ->> 'route_id')::bigint;
      if not exists (select 1 from public.routes r where r.id = v_route_id) then
        raise exception 'row %: route_id % not found', v_idx, v_route_id;
      end if;
    else
      v_route_name := nullif(btrim(coalesce(v_elem ->> 'route_name', '')), '');
      if v_route_name is not null then
        select r.id into v_route_id
        from public.routes r
        where lower(btrim(r.name)) = lower(v_route_name)
        limit 1;

        if v_route_id is null then
          raise exception 'row %: route "%" not found', v_idx, v_route_name;
        end if;
      end if;
    end if;

    v_credit_limit := round(coalesce(nullif(btrim(coalesce(v_elem ->> 'credit_limit', '')), '')::numeric, 0.00), 2);
    if v_credit_limit < 0 then
      raise exception 'row %: credit_limit must be >= 0', v_idx;
    end if;

    v_opening_bal := round(coalesce(nullif(btrim(coalesce(v_elem ->> 'opening_bal', '')), '')::numeric, 0.00), 2);
    v_active := coalesce(nullif(btrim(coalesce(v_elem ->> 'active', '')), '')::boolean, true);

    select * into v_existing
    from public.customers c
    where lower(btrim(c.name)) = lower(v_name)
      and coalesce(btrim(c.contact), '') = coalesce(v_contact, '')
    order by c.id asc
    limit 1;

    if not found then
      insert into public.customers (
        name,
        type,
        contact,
        delivery_address,
        route_id,
        gst_no,
        payment_terms,
        credit_limit,
        opening_bal,
        active
      )
      values (
        v_name,
        v_type,
        v_contact,
        v_delivery_address,
        v_route_id,
        v_gst_no,
        v_payment_terms,
        v_credit_limit,
        v_opening_bal,
        v_active
      )
      returning id into v_cust_id;

      if v_opening_bal <> 0 then
        insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
        values (
          auth.uid(),
          'UPDATE',
          'customers',
          v_cust_id::text,
          jsonb_build_object(
            'opening_bal', jsonb_build_object('old', 0.00, 'new', v_opening_bal),
            'reason', 'one-time Excel import'
          ),
          now()
        );
      end if;

      v_inserted := v_inserted + 1;
    elsif v_mode = 'skip' then
      v_skipped := v_skipped + 1;
    else
      update public.customers
      set name = v_name,
          type = v_type,
          delivery_address = case when v_elem ? 'delivery_address' then v_delivery_address else v_existing.delivery_address end,
          route_id = case when (v_elem ? 'route_id' or v_elem ? 'route_name') then v_route_id else v_existing.route_id end,
          gst_no = case when v_elem ? 'gst_no' then v_gst_no else v_existing.gst_no end,
          payment_terms = case when v_elem ? 'payment_terms' then v_payment_terms else v_existing.payment_terms end,
          credit_limit = case when v_elem ? 'credit_limit' then v_credit_limit else v_existing.credit_limit end,
          opening_bal = case when v_elem ? 'opening_bal' then v_opening_bal else v_existing.opening_bal end,
          active = case when v_elem ? 'active' then v_active else v_existing.active end
      where id = v_existing.id;

      if (v_elem ? 'opening_bal') and v_opening_bal <> 0 and v_opening_bal is distinct from v_existing.opening_bal then
        insert into public.activity_log (user_id, action, entity, entity_id, changes, at)
        values (
          auth.uid(),
          'UPDATE',
          'customers',
          v_existing.id::text,
          jsonb_build_object(
            'opening_bal', jsonb_build_object('old', v_existing.opening_bal, 'new', v_opening_bal),
            'reason', 'one-time Excel import'
          ),
          now()
        );
      end if;

      v_updated := v_updated + 1;
    end if;
  end loop;

  return app.import_finalize_batch('customers', v_mode, v_inserted, v_updated, v_skipped, p_client_request_id);
end;
$$;

revoke all on function public.import_customers(jsonb, text, uuid) from public, anon;
grant execute on function public.import_customers(jsonb, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. RPC: public.import_products
-- ---------------------------------------------------------------------------
create or replace function public.import_products(
  p_rows jsonb,
  p_mode text default 'skip',
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_mode text;
  v_idx integer := 0;
  v_elem jsonb;
  v_name text;
  v_price numeric(12,2);
  v_recyclable boolean;
  v_shelf_life_days integer;
  v_active boolean;
  v_existing public.products%rowtype;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  v_cached := app.import_check_and_prepare('products', p_rows, p_mode, p_client_request_id);
  if v_cached is not null then
    return v_cached;
  end if;
  v_mode := lower(btrim(p_mode));

  for v_elem in select value from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'row %: expected JSON object', v_idx;
    end if;

    v_name := nullif(btrim(coalesce(v_elem ->> 'name', '')), '');
    if v_name is null then
      raise exception 'row %: product name is required', v_idx;
    end if;

    if nullif(btrim(coalesce(v_elem ->> 'price', '')), '') is null then
      raise exception 'row %: price is required', v_idx;
    end if;
    v_price := round((v_elem ->> 'price')::numeric, 2);
    if v_price < 0 then
      raise exception 'row %: price must be >= 0', v_idx;
    end if;

    if nullif(btrim(coalesce(v_elem ->> 'shelf_life_days', '')), '') is null then
      raise exception 'row %: shelf_life_days is required', v_idx;
    end if;
    v_shelf_life_days := (v_elem ->> 'shelf_life_days')::integer;
    if v_shelf_life_days <= 0 then
      raise exception 'row %: shelf_life_days must be > 0', v_idx;
    end if;

    v_recyclable := coalesce(nullif(btrim(coalesce(v_elem ->> 'recyclable', '')), '')::boolean, false);
    v_active := coalesce(nullif(btrim(coalesce(v_elem ->> 'active', '')), '')::boolean, true);

    select * into v_existing
    from public.products p
    where lower(btrim(p.name)) = lower(v_name)
    order by p.id asc
    limit 1;

    if not found then
      insert into public.products (name, price, recyclable, shelf_life_days, active)
      values (v_name, v_price, v_recyclable, v_shelf_life_days, v_active);

      v_inserted := v_inserted + 1;
    elsif v_mode = 'skip' then
      v_skipped := v_skipped + 1;
    else
      update public.products
      set name = v_name,
          price = v_price,
          recyclable = case when v_elem ? 'recyclable' then v_recyclable else v_existing.recyclable end,
          shelf_life_days = v_shelf_life_days,
          active = case when v_elem ? 'active' then v_active else v_existing.active end
      where id = v_existing.id;

      v_updated := v_updated + 1;
    end if;
  end loop;

  return app.import_finalize_batch('products', v_mode, v_inserted, v_updated, v_skipped, p_client_request_id);
end;
$$;

revoke all on function public.import_products(jsonb, text, uuid) from public, anon;
grant execute on function public.import_products(jsonb, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RPC: public.import_suppliers
-- ---------------------------------------------------------------------------
create or replace function public.import_suppliers(
  p_rows jsonb,
  p_mode text default 'skip',
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_mode text;
  v_idx integer := 0;
  v_elem jsonb;
  v_name text;
  v_phone text;
  v_gst_no text;
  v_address text;
  v_active boolean;
  v_existing public.suppliers%rowtype;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  v_cached := app.import_check_and_prepare('suppliers', p_rows, p_mode, p_client_request_id);
  if v_cached is not null then
    return v_cached;
  end if;
  v_mode := lower(btrim(p_mode));

  for v_elem in select value from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'row %: expected JSON object', v_idx;
    end if;

    v_name := nullif(btrim(coalesce(v_elem ->> 'name', '')), '');
    if v_name is null then
      raise exception 'row %: supplier name is required', v_idx;
    end if;

    v_phone := nullif(btrim(coalesce(v_elem ->> 'phone', '')), '');
    v_gst_no := nullif(btrim(coalesce(v_elem ->> 'gst_no', '')), '');
    v_address := nullif(btrim(coalesce(v_elem ->> 'address', '')), '');
    v_active := coalesce(nullif(btrim(coalesce(v_elem ->> 'active', '')), '')::boolean, true);

    select * into v_existing
    from public.suppliers s
    where lower(btrim(s.name)) = lower(v_name)
    order by s.id asc
    limit 1;

    if not found then
      insert into public.suppliers (name, phone, gst_no, address, active)
      values (v_name, v_phone, v_gst_no, v_address, v_active);

      v_inserted := v_inserted + 1;
    elsif v_mode = 'skip' then
      v_skipped := v_skipped + 1;
    else
      update public.suppliers
      set name = v_name,
          phone = case when v_elem ? 'phone' then v_phone else v_existing.phone end,
          gst_no = case when v_elem ? 'gst_no' then v_gst_no else v_existing.gst_no end,
          address = case when v_elem ? 'address' then v_address else v_existing.address end,
          active = case when v_elem ? 'active' then v_active else v_existing.active end
      where id = v_existing.id;

      v_updated := v_updated + 1;
    end if;
  end loop;

  return app.import_finalize_batch('suppliers', v_mode, v_inserted, v_updated, v_skipped, p_client_request_id);
end;
$$;

revoke all on function public.import_suppliers(jsonb, text, uuid) from public, anon;
grant execute on function public.import_suppliers(jsonb, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. RPC: public.import_employees (employee records only; NO logins/profiles)
-- ---------------------------------------------------------------------------
create or replace function public.import_employees(
  p_rows jsonb,
  p_mode text default 'skip',
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_mode text;
  v_idx integer := 0;
  v_elem jsonb;
  v_name text;
  v_job_title text;
  v_phone text;
  v_active boolean;
  v_existing public.employees%rowtype;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  v_cached := app.import_check_and_prepare('employees', p_rows, p_mode, p_client_request_id);
  if v_cached is not null then
    return v_cached;
  end if;
  v_mode := lower(btrim(p_mode));

  for v_elem in select value from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'row %: expected JSON object', v_idx;
    end if;

    v_name := nullif(btrim(coalesce(v_elem ->> 'name', '')), '');
    if v_name is null then
      raise exception 'row %: employee name is required', v_idx;
    end if;

    v_job_title := nullif(btrim(coalesce(v_elem ->> 'job_title', '')), '');
    v_phone := nullif(btrim(coalesce(v_elem ->> 'phone', '')), '');
    v_active := coalesce(nullif(btrim(coalesce(v_elem ->> 'active', '')), '')::boolean, true);

    select * into v_existing
    from public.employees e
    where lower(btrim(e.name)) = lower(v_name)
      and coalesce(btrim(e.phone), '') = coalesce(v_phone, '')
    order by e.id asc
    limit 1;

    if not found then
      insert into public.employees (name, job_title, phone, active)
      values (v_name, v_job_title, v_phone, v_active);

      v_inserted := v_inserted + 1;
    elsif v_mode = 'skip' then
      v_skipped := v_skipped + 1;
    else
      update public.employees
      set name = v_name,
          job_title = case when v_elem ? 'job_title' then v_job_title else v_existing.job_title end,
          active = case when v_elem ? 'active' then v_active else v_existing.active end
      where id = v_existing.id;

      v_updated := v_updated + 1;
    end if;
  end loop;

  return app.import_finalize_batch('employees', v_mode, v_inserted, v_updated, v_skipped, p_client_request_id);
end;
$$;

revoke all on function public.import_employees(jsonb, text, uuid) from public, anon;
grant execute on function public.import_employees(jsonb, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPC: public.import_raw_materials
-- ---------------------------------------------------------------------------
create or replace function public.import_raw_materials(
  p_rows jsonb,
  p_mode text default 'skip',
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_mode text;
  v_idx integer := 0;
  v_elem jsonb;
  v_name text;
  v_unit text;
  v_reorder_level numeric(12,3);
  v_opening_stock numeric(12,3);
  v_active boolean;
  v_existing public.raw_materials%rowtype;
  v_mat_id bigint;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  v_cached := app.import_check_and_prepare('raw_materials', p_rows, p_mode, p_client_request_id);
  if v_cached is not null then
    return v_cached;
  end if;
  v_mode := lower(btrim(p_mode));

  for v_elem in select value from jsonb_array_elements(p_rows)
  loop
    v_idx := v_idx + 1;
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'row %: expected JSON object', v_idx;
    end if;

    v_name := nullif(btrim(coalesce(v_elem ->> 'name', '')), '');
    if v_name is null then
      raise exception 'row %: raw material name is required', v_idx;
    end if;

    v_unit := nullif(btrim(coalesce(v_elem ->> 'unit', '')), '');
    if v_unit is null then
      raise exception 'row %: unit is required', v_idx;
    end if;

    v_reorder_level := round(coalesce(nullif(btrim(coalesce(v_elem ->> 'reorder_level', '')), '')::numeric, 0.000), 3);
    if v_reorder_level < 0 then
      raise exception 'row %: reorder_level must be >= 0', v_idx;
    end if;

    v_opening_stock := round(coalesce(nullif(btrim(coalesce(v_elem ->> 'opening_stock', '')), '')::numeric, 0.000), 3);
    if v_opening_stock < 0 then
      raise exception 'row %: opening_stock must be >= 0', v_idx;
    end if;

    v_active := coalesce(nullif(btrim(coalesce(v_elem ->> 'active', '')), '')::boolean, true);

    select * into v_existing
    from public.raw_materials rm
    where lower(btrim(rm.name)) = lower(v_name)
    order by rm.id asc
    limit 1;

    if not found then
      insert into public.raw_materials (name, unit, reorder_level, active)
      values (v_name, v_unit, v_reorder_level, v_active)
      returning id into v_mat_id;

      if v_opening_stock > 0 then
        insert into public.raw_material_movements (
          material_id,
          qty,
          type,
          source_table,
          reason,
          user_id
        )
        values (
          v_mat_id,
          v_opening_stock,
          'adjustment',
          'opening_stock',
          'opening stock',
          auth.uid()
        );
      end if;

      v_inserted := v_inserted + 1;
    elsif v_mode = 'skip' then
      v_skipped := v_skipped + 1;
    else
      update public.raw_materials
      set name = v_name,
          unit = v_unit,
          reorder_level = case when v_elem ? 'reorder_level' then v_reorder_level else v_existing.reorder_level end,
          active = case when v_elem ? 'active' then v_active else v_existing.active end
      where id = v_existing.id;

      v_updated := v_updated + 1;
    end if;
  end loop;

  return app.import_finalize_batch('raw_materials', v_mode, v_inserted, v_updated, v_skipped, p_client_request_id);
end;
$$;

revoke all on function public.import_raw_materials(jsonb, text, uuid) from public, anon;
grant execute on function public.import_raw_materials(jsonb, text, uuid) to authenticated;
