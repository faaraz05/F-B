-- LOCAL DEVELOPMENT ONLY.
-- Do NOT run this seed file against staging or production databases.
-- Creates one initial Owner user (email: owner@kairali.local) with its
-- linked employee and profile rows for local testing.

do $$
declare
  v_owner_user_id uuid := '00000000-0000-0000-0000-000000000001';
  v_employee_id bigint;
begin
  if not exists (
    select 1 from auth.users where email = 'owner@kairali.local'
  ) then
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
      v_owner_user_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'owner@kairali.local',
      extensions.crypt('DevOwnerPass123!', extensions.gen_salt('bf')),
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
      v_owner_user_id,
      jsonb_build_object(
        'sub', v_owner_user_id::text,
        'email', 'owner@kairali.local',
        'email_verified', true,
        'phone_verified', false
      ),
      'email',
      v_owner_user_id::text,
      now(),
      now(),
      now()
    );
  else
    select id into v_owner_user_id
    from auth.users
    where email = 'owner@kairali.local'
    limit 1;
  end if;

  select employee_id into v_employee_id
  from public.profiles
  where user_id = v_owner_user_id;

  if v_employee_id is null then
    insert into public.employees (name, job_title, phone, active)
    values ('Local Owner', 'Owner', '9000000000', true)
    returning id into v_employee_id;

    insert into public.profiles (user_id, employee_id, role, active)
    values (v_owner_user_id, v_employee_id, 'owner', true);
  end if;
end
$$;
