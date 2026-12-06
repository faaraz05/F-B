-- Allow Owner and Accountant to read and edit recipes & recipe_items;
-- remove Sales access to recipes per PRD/feature authorization rules.

drop policy if exists recipes_select_authenticated on public.recipes;
drop policy if exists recipes_insert_owner on public.recipes;
drop policy if exists recipes_update_owner on public.recipes;
drop policy if exists recipes_delete_owner on public.recipes;

create policy recipes_select_owner_accountant
  on public.recipes for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy recipes_insert_owner_accountant
  on public.recipes for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant'));

create policy recipes_update_owner_accountant
  on public.recipes for update to authenticated
  using (app.current_role() in ('owner', 'accountant'))
  with check (app.current_role() in ('owner', 'accountant'));

create policy recipes_delete_owner_accountant
  on public.recipes for delete to authenticated
  using (app.current_role() in ('owner', 'accountant'));

drop policy if exists recipe_items_select_authenticated on public.recipe_items;
drop policy if exists recipe_items_insert_owner on public.recipe_items;
drop policy if exists recipe_items_update_owner on public.recipe_items;
drop policy if exists recipe_items_delete_owner on public.recipe_items;

create policy recipe_items_select_owner_accountant
  on public.recipe_items for select to authenticated
  using (app.current_role() in ('owner', 'accountant'));

create policy recipe_items_insert_owner_accountant
  on public.recipe_items for insert to authenticated
  with check (app.current_role() in ('owner', 'accountant'));

create policy recipe_items_update_owner_accountant
  on public.recipe_items for update to authenticated
  using (app.current_role() in ('owner', 'accountant'))
  with check (app.current_role() in ('owner', 'accountant'));

create policy recipe_items_delete_owner_accountant
  on public.recipe_items for delete to authenticated
  using (app.current_role() in ('owner', 'accountant'));
