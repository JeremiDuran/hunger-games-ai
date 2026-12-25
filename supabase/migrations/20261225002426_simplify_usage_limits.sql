-- The limits that only guests had are gone: one share of the AI requests for all guests together, and one unfinished game
-- at a time. The app must be updated together with this migration, because it calls `claim_ai_request` differently.

-- ==========================================
-- 1. PERMISSION TO CALL THE AI
-- ==========================================
drop function public.claim_ai_request(uuid, boolean, uuid, integer, integer, integer, integer, integer);

-- Asks for permission before one AI request, so parallel requests cannot pass a limit together. `status` is one of:
--   granted  the caller may send one request and then fills in the row `claim_id`
--   saved    this event already has its text
--   busy     another request is writing the text of this event
--   limited  the player, the event or the whole app have used their allowance
-- p_event_id is null for the Cornucopia of a game that does not exist yet.
create function public.claim_ai_request(
  p_user_id uuid,
  p_event_id uuid,
  p_user_hourly integer,
  p_user_daily integer,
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
  if num_nulls(p_user_id, p_user_hourly, p_user_daily, p_app_daily, p_event_attempts) > 0 then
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
    or (select count(*) from public.usage_ledger l
      where l.kind in ('cornucopia', 'narrative')
        and l.created_at > now() - interval '1 day') >= p_app_daily
    or (select count(*) from public.usage_ledger l where l.event_id = p_event_id) >= p_event_attempts
  then
    return query select 'limited', null::bigint;
    return;
  end if;

  return query
    insert into public.usage_ledger as l (user_id, kind, event_id)
    values (p_user_id, case when p_event_id is null then 'cornucopia' else 'narrative' end, p_event_id)
    returning 'granted', l.id;
end;
$$;

revoke execute on function public.claim_ai_request(uuid, uuid, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.claim_ai_request(uuid, uuid, integer, integer, integer, integer)
  to service_role;

alter table public.usage_ledger drop column is_guest;

-- ==========================================
-- 2. LIMITS ON NEW GAMES
-- ==========================================
-- Raises an error when the player may not create another game. The app calls it before it asks the AI for a text, and
-- `create_game` calls it again. PTxxx error codes make the Data API answer with HTTP status xxx.
-- p_limits: max_daily and max_stored (each null for no limit).
create or replace function public.check_game_limits(p_user_id uuid, p_limits jsonb)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_user_id is null or (p_limits ?& array['max_daily', 'max_stored']) is not true then
    raise exception 'The player and every limit must be given';
  end if;

  if (select count(*) from public.usage_ledger
      where user_id = p_user_id and kind = 'game' and created_at > now() - interval '1 day')
     >= (p_limits ->> 'max_daily')::integer then
    raise exception 'Daily game limit reached' using errcode = 'PT429';
  end if;

  if (select count(*) from public.games where user_id = p_user_id) >= (p_limits ->> 'max_stored')::integer then
    raise exception 'Too many stored games' using errcode = 'PT507';
  end if;
end;
$$;

-- Same as before, without replacing an unfinished game.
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
