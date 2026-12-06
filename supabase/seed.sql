-- LOCAL DEVELOPMENT ONLY.
-- Do NOT run this seed file against staging or production databases.
-- Seeds one Owner, one Accountant, and one Sales user (plus linked employees
-- and profiles) with fake local passwords, and the 5 starting products.

do $$
declare
  v_seed record;
  v_user_id uuid;
  v_employee_id bigint;
begin
  for v_seed in
    select *
    from (
      values
        (
          '00000000-0000-0000-0000-000000000001'::uuid,
          'owner@kairali.local',
          'DevOwnerPass123!',
          'Local Owner',
          'Owner',
          '9000000001',
          'owner'
        ),
        (
          '00000000-0000-0000-0000-000000000002'::uuid,
          'accountant@kairali.local',
          'DevAccountantPass123!',
          'Local Accountant',
          'Accountant',
          '9000000002',
          'accountant'
        ),
        (
          '00000000-0000-0000-0000-000000000003'::uuid,
          'sales@kairali.local',
          'DevSalesPass123!',
          'Local Sales',
          'Sales',
          '9000000003',
          'sales'
        )
    ) as t(seed_uid, email, raw_password, full_name, job_title, phone, role_name)
  loop
    select id into v_user_id
    from auth.users
    where email = v_seed.email
    limit 1;

    if v_user_id is null then
      v_user_id := v_seed.seed_uid;

      insert into auth.users (
        id,
        instance_id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        created_at,
        updated_at,
        confirmation_token,
        email_change,
        email_change_token_new,
        recovery_token
      )
      values (
        v_user_id,
        '00000000-0000-0000-0000-000000000000',
        'authenticated',
        'authenticated',
        v_seed.email,
        extensions.crypt(v_seed.raw_password, extensions.gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        '{}'::jsonb,
        now(),
        now(),
        '',
        '',
        '',
        ''
      );

      insert into auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
      )
      values (
        gen_random_uuid(),
        v_user_id,
        jsonb_build_object(
          'sub', v_user_id::text,
          'email', v_seed.email,
          'email_verified', true,
          'phone_verified', false
        ),
        'email',
        v_user_id::text,
        now(),
        now(),
        now()
      );
    end if;

    select employee_id into v_employee_id
    from public.profiles
    where user_id = v_user_id;

    if v_employee_id is null then
      insert into public.employees (name, job_title, phone, active)
      values (v_seed.full_name, v_seed.job_title, v_seed.phone, true)
      returning id into v_employee_id;

      insert into public.profiles (user_id, employee_id, role, active)
      values (v_user_id, v_employee_id, v_seed.role_name, true);
    end if;
  end loop;
end
$$;

-- Five starting products (pieces only, no pack sizes) for local dev
insert into public.products (name, price, recyclable, shelf_life_days, active)
values
  ('Ghee Chapathi', 8.00, false, 2, true),
  ('Chapathi', 6.00, true, 2, true),
  ('Appam', 7.00, false, 1, true),
  ('Idiyappam', 7.00, false, 1, true),
  ('Porotta', 12.00, false, 2, true)
on conflict (name) do nothing;
