-- Findings of the second security audit: guests get their own share of the AI allowance, game limits can be checked
-- before the AI is asked, functions refuse missing arguments, and players can export what is stored about them.

-- ==========================================
-- 1. USAGE LEDGER
-- ==========================================
alter table public.usage_ledger
  -- Kept in the row, because `user_id` becomes null when the guest is deleted.
  add column is_guest boolean not null default false,
  drop constraint usage_ledger_kind_check,
  add constraint usage_ledger_kind_check check (kind in ('game', 'cornucopia', 'narrative', 'export'));

comment on table public.usage_ledger is
  'Games created, AI requests and account exports, for limits and cost control. Server only. Rows are deleted after 30 days.';

-- ==========================================
-- 2. PERMISSION TO CALL THE AI
-- ==========================================
drop function public.claim_ai_request(uuid, uuid, integer, integer, integer, integer);

-- Asks for permission before one AI request, so parallel requests cannot pass a limit together. `status` is one of:
--   granted  the caller may send one request and then fills in the row `claim_id`
--   saved    this event already has its text
--   busy     another request is writing the text of this event
--   limited  the player, the event, all guests together or the whole app have used their allowance
-- p_event_id is null for the Cornucopia of a game that does not exist yet.
create function public.claim_ai_request(
  p_user_id uuid,
  p_is_guest boolean,
  p_event_id uuid,
  p_user_hourly integer,
  p_user_daily integer,
  p_guests_daily integer,
  p_app_daily integer,
  p_event_attempts integer
)
returns table (status text, claim_id bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_saved_text text;
begin
  -- A comparison with null is never true, so a missing limit would count as no limit.
  if num_nulls(p_user_id, p_is_guest, p_user_hourly, p_user_daily, p_guests_daily, p_app_daily, p_event_attempts) > 0 then
    raise exception 'Only p_event_id may be null';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('usage_ledger.ai', 0));

  if p_event_id is not null then
    select e.narrative_text into v_saved_text
    from public.game_phase_events e
    join public.games g on g.id = e.game_id
    where e.id = p_event_id and g.user_id = p_user_id;

    if not found then
      raise exception 'Event not found' using errcode = 'PT404';
    end if;

    if v_saved_text <> '' then
      return query select 'saved', null::bigint;
      return;
    end if;

    -- A request that never reported back stops counting as busy after two minutes.
    if exists (
      select 1 from public.usage_ledger l
      where l.event_id = p_event_id and l.finished_at is null and l.created_at > now() - interval '2 minutes'
    ) then
      return query select 'busy', null::bigint;
      return;
    end if;
  end if;

  if (select count(*) from public.usage_ledger l
      where l.user_id = p_user_id and l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 hour') >= p_user_hourly
    or (select count(*) from public.usage_ledger l
      where l.user_id = p_user_id and l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 day') >= p_user_daily
    -- Anyone can become a new guest at any time, so all guests share one limit and leave the rest to accounts.
    or (p_is_guest and (select count(*) from public.usage_ledger l
      where l.is_guest and l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 day') >= p_guests_daily)
    or (select count(*) from public.usage_ledger l
      where l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 day') >= p_app_daily
    or (select count(*) from public.usage_ledger l where l.event_id = p_event_id) >= p_event_attempts
  then
    return query select 'limited', null::bigint;
    return;
  end if;

  return query
    insert into public.usage_ledger as l (user_id, is_guest, kind, event_id)
    values (p_user_id, p_is_guest, case when p_event_id is null then 'cornucopia' else 'narrative' end, p_event_id)
    returning 'granted', l.id;
end;
$$;

revoke execute on function public.claim_ai_request(uuid, boolean, uuid, integer, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_ai_request(uuid, boolean, uuid, integer, integer, integer, integer, integer)
  to service_role;

-- ==========================================
-- 3. LIMITS ON NEW GAMES
-- ==========================================
-- Raises an error when the player may not create another game. The app calls it before it asks the AI for a text, and
-- `create_game` calls it again. PTxxx error codes make the Data API answer with HTTP status xxx.
-- p_limits: max_daily, max_stored and max_unfinished (each null for no limit), and replace_unfinished.
create function public.check_game_limits(p_user_id uuid, p_limits jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_replace_unfinished boolean := coalesce((p_limits ->> 'replace_unfinished')::boolean, false);
begin
  if p_user_id is null
    or (p_limits ?& array['max_daily', 'max_stored', 'max_unfinished', 'replace_unfinished']) is not true then
    raise exception 'The player and every limit must be given';
  end if;

  if (select count(*) from public.usage_ledger
      where user_id = p_user_id and kind = 'game' and created_at > now() - interval '1 day')
     >= (p_limits ->> 'max_daily')::integer then
    raise exception 'Daily game limit reached' using errcode = 'PT429';
  end if;

  if not v_replace_unfinished
    and (select count(*) from public.games where user_id = p_user_id and status <> 'finished' and deleted_at is null)
      >= (p_limits ->> 'max_unfinished')::integer then
    raise exception 'An unfinished game already exists' using errcode = 'PT423';
  end if;

  if (select count(*) from public.games
      where user_id = p_user_id
        and not (v_replace_unfinished and status <> 'finished' and deleted_at is null))
     >= (p_limits ->> 'max_stored')::integer then
    raise exception 'Too many stored games' using errcode = 'PT507';
  end if;
end;
$$;

revoke execute on function public.check_game_limits(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.check_game_limits(uuid, jsonb) to service_role;

create or replace function public.create_game(
  p_user_id uuid,
  p_game jsonb,
  p_roster jsonb,
  p_phase jsonb,
  p_events jsonb,
  p_tributes jsonb,
  p_alliances jsonb,
  p_new_npcs jsonb,
  p_is_finished boolean,
  p_winner_id uuid,
  p_limits jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game_id uuid := (p_game ->> 'id')::uuid;
begin
  -- Makes parallel requests of one player wait for each other, so they cannot pass a limit together.
  perform pg_advisory_xact_lock(hashtextextended('create_game:' || p_user_id::text, 0));
  perform public.check_game_limits(p_user_id, p_limits);

  if (p_limits ->> 'replace_unfinished')::boolean then
    delete from public.games where user_id = p_user_id and status <> 'finished' and deleted_at is null;
  end if;

  insert into public.games (
    id, user_id, title, arena_name, arena_description, settings, tribute_count, status, rematch_of
  )
  select
    v_game_id, p_user_id, r.title, r.arena_name, r.arena_description, r.settings,
    jsonb_array_length(p_roster), 'setup',
    -- A rematch may only point at one of the same user's games.
    (select g.id from public.games g where g.id = r.rematch_of and g.user_id = p_user_id)
  from jsonb_to_record(p_game) as r(
    title text, arena_name text, arena_description text, settings jsonb, rematch_of uuid
  );

  insert into public.tributes (
    id, game_id, name, district, gender, personality, physical_aspect, avatar_url, stats
  )
  select
    r.id, v_game_id, r.name, r.district, r.gender, r.personality, r.physical_aspect, r.avatar_url, r.stats
  from jsonb_to_recordset(p_roster) as r(
    id uuid, name text, district integer, gender public.tribute_gender,
    personality text, physical_aspect text, avatar_url text, stats jsonb
  );

  update public.games set status = 'in_progress' where id = v_game_id;

  perform public.commit_game_phase(
    p_user_id, v_game_id, p_phase, p_events, p_tributes, p_alliances, p_new_npcs, p_is_finished, p_winner_id
  );

  insert into public.usage_ledger (user_id, kind, finished_at, outcome) values (p_user_id, 'game', now(), 'saved');

  return v_game_id;
end;
$$;

-- ==========================================
-- 4. SAVING A PHASE
-- ==========================================
-- Same as before, except for the checks at the start.
create or replace function public.commit_game_phase(
  p_user_id uuid,
  p_game_id uuid,
  p_phase jsonb,
  p_events jsonb,
  p_tributes jsonb,
  p_alliances jsonb,
  p_new_npcs jsonb,
  p_is_finished boolean,
  p_winner_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game public.games;
  v_phase_id uuid := (p_phase ->> 'id')::uuid;
  v_phase_order integer := (p_phase ->> 'phase_order')::integer;
  v_updated integer;
begin
  -- Null rows would silently save a phase without its events or its deaths.
  if num_nulls(p_events, p_tributes, p_alliances, p_new_npcs, p_is_finished) > 0 then
    raise exception 'Only p_winner_id may be null';
  end if;

  -- The lock makes a second tab or a double click wait here, then fail the phase_order check below.
  select * into v_game
  from public.games
  where id = p_game_id and user_id = p_user_id and deleted_at is null
  for update;

  if not found then
    raise exception 'Game not found' using errcode = 'PT404';
  end if;

  if v_game.status <> 'in_progress' or v_phase_order is distinct from v_game.phase_count + 1 then
    raise exception 'Game has already moved on' using errcode = 'PT409';
  end if;

  if p_winner_id is not null
    and not exists (select 1 from public.tributes where id = p_winner_id and game_id = p_game_id) then
    raise exception 'The winner is not a tribute of this game';
  end if;

  insert into public.game_phases (id, game_id, day_number, phase_type, phase_order, fallen_tribute_ids, status)
  select v_phase_id, p_game_id, r.day_number, r.phase_type, v_phase_order, coalesce(r.fallen_tribute_ids, '{}'), 'completed'
  from jsonb_to_record(p_phase) as r(day_number integer, phase_type text, fallen_tribute_ids uuid[]);

  insert into public.game_phase_events (
    id, phase_id, game_id, event_order, event_category, outcome_type,
    tribute_ids, killer_ids, victim_ids, narrative_text, state_delta, thematic_context
  )
  select
    coalesce(r.id, gen_random_uuid()), v_phase_id, p_game_id, r.event_order, r.event_category, r.outcome_type,
    coalesce(r.tribute_ids, '{}'), r.killer_ids, r.victim_ids, coalesce(r.narrative_text, ''),
    coalesce(r.state_delta, '{}'::jsonb), r.thematic_context
  from jsonb_to_recordset(p_events) as r(
    id uuid, event_order integer, event_category text, outcome_type text,
    tribute_ids uuid[], killer_ids uuid[], victim_ids uuid[], narrative_text text,
    state_delta jsonb, thematic_context jsonb
  );

  update public.tributes t
  set status = r.status,
      kill_count = r.kill_count,
      death_phase_id = r.death_phase_id,
      placement = r.placement,
      inventory = r.inventory,
      stats = r.stats
  from jsonb_to_recordset(p_tributes) as r(
    id uuid, status public.tribute_status, kill_count integer, death_phase_id uuid,
    placement integer, inventory jsonb, stats jsonb
  )
  where t.id = r.id and t.game_id = p_game_id;

  get diagnostics v_updated = row_count;
  if v_updated <> jsonb_array_length(p_tributes) then
    raise exception 'Expected to update % tributes but matched %', jsonb_array_length(p_tributes), v_updated;
  end if;

  insert into public.game_alliances as a (
    id, game_id, tribute_ids, status, formed_phase_id, dissolved_phase_id, betrayed_by_tribute_id
  )
  select
    coalesce(r.id, gen_random_uuid()), p_game_id, r.tribute_ids, r.status,
    r.formed_phase_id, r.dissolved_phase_id, r.betrayed_by_tribute_id
  from jsonb_to_recordset(p_alliances) as r(
    id uuid, tribute_ids uuid[], status text, formed_phase_id uuid,
    dissolved_phase_id uuid, betrayed_by_tribute_id uuid
  )
  on conflict (id) do update
  set tribute_ids = excluded.tribute_ids,
      status = excluded.status,
      formed_phase_id = excluded.formed_phase_id,
      dissolved_phase_id = excluded.dissolved_phase_id,
      betrayed_by_tribute_id = excluded.betrayed_by_tribute_id
  where a.game_id = excluded.game_id;

  -- Last, because finishing the game locks its tributes.
  update public.games
  set current_day = (p_phase ->> 'day_number')::integer,
      current_phase_type = p_phase ->> 'phase_type',
      phase_count = v_phase_order,
      alive_count = (
        select count(*) from public.tributes where game_id = p_game_id and status = 'alive'
      ),
      runtime_npcs = runtime_npcs || p_new_npcs,
      last_played_at = now(),
      status = case when p_is_finished then 'finished' else 'in_progress' end::public.game_status,
      winner_id = p_winner_id,
      ended_at = case when p_is_finished then now() end
  where id = p_game_id;
end;
$$;

-- ==========================================
-- 5. WHAT PLAYERS MAY READ AND CHANGE
-- ==========================================
-- The archive and the trash are for accounts. A guest who could trash or delete games would get around the limit of
-- one unfinished game.
alter policy "Users can organise their own games" on public.games
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
  );

alter policy "Users can delete their own trashed games" on public.games
  using (
    (select auth.uid()) = user_id
    and deleted_at is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
  );

-- Same rule as before. The list of the player's games is read once per query instead of once per row, and it can use
-- the indexes on game_id.
alter policy "Users can view tributes of their games" on public.tributes
  using (game_id = any (array(select id from public.games where user_id = (select auth.uid()))));
alter policy "Users can view phases of their games" on public.game_phases
  using (game_id = any (array(select id from public.games where user_id = (select auth.uid()))));
alter policy "Users can view events of their games" on public.game_phase_events
  using (game_id = any (array(select id from public.games where user_id = (select auth.uid()))));
alter policy "Users can view alliances of their games" on public.game_alliances
  using (game_id = any (array(select id from public.games where user_id = (select auth.uid()))));

-- Accounts can rename a game directly through the Data API, and the title becomes part of the AI prompt.
alter table public.games
  add constraint games_title_text_check check (title = btrim(title) and title !~ '[[:cntrl:]]');

-- ==========================================
-- 6. ACCOUNT EXPORT
-- ==========================================
-- What the server keeps about an account outside the tables that the player can read.
-- SECURITY DEFINER because only the owner role may read the auth schema.
create function public.get_account_records(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'createdAt', u.created_at,
    'emailConfirmedAt', u.email_confirmed_at,
    'lastSignInAt', u.last_sign_in_at,
    'sessions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'startedAt', s.created_at,
          'lastUsedAt', greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc'),
          'ipAddress', host(s.ip),
          'browser', s.user_agent
        ) order by s.created_at
      )
      from auth.sessions s where s.user_id = u.id
    ), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_agg(to_jsonb(l) - 'user_id' order by l.created_at)
      from public.usage_ledger l where l.user_id = u.id
    ), '[]'::jsonb)
  )
  from auth.users u
  where u.id = p_user_id;
$$;

revoke execute on function public.get_account_records(uuid) from public, anon, authenticated;
grant execute on function public.get_account_records(uuid) to service_role;

-- Records one export and returns true, or returns false when the player has used up the daily allowance.
create function public.claim_account_export(p_user_id uuid, p_daily integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if num_nulls(p_user_id, p_daily) > 0 then
    raise exception 'No argument may be null';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('account_export:' || p_user_id::text, 0));

  if (select count(*) from public.usage_ledger
      where user_id = p_user_id and kind = 'export' and created_at > now() - interval '1 day') >= p_daily then
    return false;
  end if;

  insert into public.usage_ledger (user_id, kind, finished_at, outcome) values (p_user_id, 'export', now(), 'saved');
  return true;
end;
$$;

revoke execute on function public.claim_account_export(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_account_export(uuid, integer) to service_role;

-- ==========================================
-- 7. RETENTION
-- ==========================================
create or replace function public.purge_inactive_guests(p_inactive_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := now() - make_interval(days => p_inactive_days);
  v_deleted integer;
begin
  if p_inactive_days is null or p_inactive_days < 7 then
    raise exception 'Guests must be kept for at least 7 days';
  end if;

  delete from auth.users
  where id in (
    select u.id
    from auth.users u
    where u.is_anonymous
      and greatest(u.created_at, u.last_sign_in_at) < v_cutoff
      and not exists (
        select 1 from auth.sessions s
        where s.user_id = u.id
          and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') >= v_cutoff
      )
      and not exists (
        select 1 from public.games g where g.user_id = u.id and g.last_played_at >= v_cutoff
      )
    -- Keeps each run short. The next one continues.
    limit 500
  )
  -- Checked again on the locked row: the guest may have become an account since the list was made.
  and is_anonymous;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- The browser forgets an account's session after 30 days without use (src/lib/supabase/cookies.ts), so nobody can use
-- it any more. Each one holds an IP address and a browser name. A guest's session is kept: it is their only way in.
-- SECURITY DEFINER because only the owner role may delete from auth.sessions.
create function public.purge_expired_sessions()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from auth.sessions s
  using auth.users u
  where u.id = s.user_id
    and not u.is_anonymous
    and greatest(s.created_at, s.updated_at, s.refreshed_at at time zone 'utc') < now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke execute on function public.purge_expired_sessions() from public, anon, authenticated;
grant execute on function public.purge_expired_sessions() to service_role;

select cron.schedule('purge-expired-sessions', '47 4 * * *', 'select public.purge_expired_sessions()');
