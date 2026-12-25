-- Playing needs an account, so guests (anonymous users) no longer exist.

-- ==========================================
-- 1. GUESTS AND THEIR CLEAN-UP
-- ==========================================
-- Their profiles and games go with them by cascade. This cannot be undone.
delete from auth.users where is_anonymous;

select cron.unschedule('purge-inactive-guests');
drop function public.purge_inactive_guests(integer);

-- ==========================================
-- 2. NO NEW GUESTS
-- ==========================================
-- Same as before, except for the first check. Anonymous sign-ins are switched off in the settings of the project, which
-- are not in git: this keeps guests out even if someone switches them on again.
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
  if new.is_anonymous then
    raise exception 'Anonymous users are not allowed';
  end if;

  if char_length(v_username) not between 3 and 30 then
    v_username := 'Gamemaker-' || left(new.id::text, 8);
  end if;

  insert into public.profiles (id, username) values (new.id, v_username)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ==========================================
-- 3. RULES WITHOUT THE GUEST EXCEPTION
-- ==========================================
alter policy "Users can organise their own games" on public.games
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users can delete their own trashed games" on public.games
  using ((select auth.uid()) = user_id and deleted_at is not null);

alter policy "Registered users can manage their own presets" on public.user_presets
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
alter policy "Registered users can manage their own presets" on public.user_presets
  rename to "Users can manage their own presets";

-- The browser forgets a session after 30 days without use (src/lib/supabase/cookies.ts), so nobody can use it any more.
-- Each one holds an IP address and a browser name.
-- SECURITY DEFINER because only the owner role may delete from auth.sessions.
create or replace function public.purge_expired_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from auth.sessions
  where greatest(created_at, updated_at, refreshed_at at time zone 'utc') < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;
