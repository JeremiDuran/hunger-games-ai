-- Least privilege for new objects, safe profile names, and objects that so far only existed in the hosted project.

-- ==========================================
-- 1. NEW OBJECTS START PRIVATE
-- ==========================================
-- Supabase grants everything on new objects in public to anon and authenticated. From here on, a migration has to grant
-- what the Data API needs. (Objects created in the dashboard belong to supabase_admin and keep the old behaviour.)
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;
-- PUBLIC gets EXECUTE from a global default, which only a global revoke can remove.
alter default privileges for role postgres revoke execute on functions from public;

revoke execute on function
  public.set_profiles_updated_at(), public.validate_game_state_update(), public.validate_tribute_state_mutation()
  from public, anon, authenticated;

-- ==========================================
-- 2. ROW LEVEL SECURITY ON EVERY NEW TABLE
-- ==========================================
-- An error here stops the CREATE TABLE. The earlier version only logged it and left the table open.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table record;
begin
  for v_table in
    select object_identity
    from pg_event_trigger_ddl_commands()
    where schema_name = 'public' and object_type in ('table', 'partitioned table')
  loop
    execute format('alter table %s enable row level security', v_table.object_identity);
  end loop;
end;
$$;

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

-- ==========================================
-- 3. PROFILES
-- ==========================================
-- The sign-up metadata comes from the browser, and an error in this trigger would block the sign-up.
-- So an unusable name is replaced instead of refused.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := btrim(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'username', ''), '[[:space:][:cntrl:]]+', ' ', 'g'
  ));
begin
  if char_length(v_username) not between 3 and 30 then
    v_username := 'Gamemaker-' || left(new.id::text, 8);
  end if;

  insert into public.profiles (id, username) values (new.id, v_username)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Accounts from before the trigger existed.
insert into public.profiles (id, username)
select u.id, 'Gamemaker-' || left(u.id::text, 8)
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

alter table public.profiles
  alter column username set not null,
  -- Never shown or set anywhere in the app.
  drop column avatar_url,
  add constraint profiles_username_check check (
    char_length(username) between 3 and 30
    and username = btrim(username)
    and username !~ '[[:cntrl:]]'
  );

revoke all on public.profiles from anon, authenticated;
grant select, update (username) on public.profiles to authenticated;
