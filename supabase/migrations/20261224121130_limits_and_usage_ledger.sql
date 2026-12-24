-- Size limits on everything the server stores, limits on how much each player can create, and a record of AI usage.

-- ==========================================
-- 1. SIZE LIMITS
-- ==========================================
-- The app checks the same text limits first (src/lib/schemas/setup.ts). The JSON limits are far above what the engine
-- produces: 49 events per phase and 45 phases at most, about 1 KB for an event and 3 KB for all invented mutts.
alter table public.games
  add constraint games_arena_name_check check (char_length(arena_name) between 3 and 80),
  add constraint games_arena_description_check check (char_length(arena_description) between 10 and 1200),
  add constraint games_settings_size_check check (octet_length(settings::text) <= 32768),
  add constraint games_runtime_npcs_size_check check (octet_length(runtime_npcs::text) <= 32768);

-- The engine ends every game within about 45 phases, so a game that reaches this is broken.
alter table public.game_phases
  add constraint game_phases_phase_order_max_check check (phase_order <= 120);

-- The app asks for names of at least 2 characters. One is allowed here because an older game has such a name.
alter table public.tributes
  add constraint tributes_name_check check (char_length(name) between 1 and 60),
  add constraint tributes_avatar_url_check check (avatar_url like 'https://%' and char_length(avatar_url) <= 512),
  add constraint tributes_json_size_check check (octet_length(stats::text) <= 8192 and octet_length(inventory::text) <= 32768);

alter table public.game_phase_events
  add constraint game_phase_events_narrative_text_check check (char_length(narrative_text) <= 2000),
  add constraint game_phase_events_json_size_check check (
    octet_length(state_delta::text) <= 32768 and octet_length(thematic_context::text) <= 8192
  );

-- ==========================================
-- 2. USAGE LEDGER
-- ==========================================
-- One row per game created and per AI request. Limits count these rows, not games or events, so deleting a game or
-- an account does not hand out a new allowance.
create table public.usage_ledger (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('game', 'cornucopia', 'narrative')),
  event_id uuid references public.game_phase_events(id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text check (outcome in ('saved', 'failed')),
  model text check (char_length(model) <= 200),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0)
);

comment on table public.usage_ledger is
  'Games created and AI requests, for limits and cost control. Server only. Rows are deleted after 30 days.';

create index usage_ledger_user_idx on public.usage_ledger(user_id, created_at desc);
create index usage_ledger_event_idx on public.usage_ledger(event_id) where event_id is not null;
create index usage_ledger_created_at_idx on public.usage_ledger(created_at);

alter table public.usage_ledger enable row level security;
revoke all on public.usage_ledger from anon, authenticated;
grant select, insert, update on public.usage_ledger to service_role;

-- Which model wrote the text. Null means that no AI text is saved.
alter table public.game_phase_events
  add column narrative_model text check (char_length(narrative_model) <= 200);

-- ==========================================
-- 3. PERMISSION TO CALL THE AI
-- ==========================================
-- Asks for permission before one AI request, so parallel requests cannot pass a limit together. `status` is one of:
--   granted  the caller may send one request and then fills in the row `claim_id`
--   saved    this event already has its text
--   busy     another request is writing the text of this event
--   limited  the player, the event or the whole app has used its allowance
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
begin
  perform pg_advisory_xact_lock(hashtextextended('usage_ledger.ai', 0));

  if p_event_id is not null then
    if exists (select 1 from public.game_phase_events e where e.id = p_event_id and e.narrative_text <> '') then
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
      where l.user_id = p_user_id and l.kind <> 'game' and l.created_at > now() - interval '1 hour') >= p_user_hourly
    or (select count(*) from public.usage_ledger l
      where l.user_id = p_user_id and l.kind <> 'game' and l.created_at > now() - interval '1 day') >= p_user_daily
    or (select count(*) from public.usage_ledger l
      where l.kind <> 'game' and l.created_at > now() - interval '1 day') >= p_app_daily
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
grant execute on function public.claim_ai_request(uuid, uuid, integer, integer, integer, integer) to service_role;

-- ==========================================
-- 4. LIMITS ON NEW GAMES
-- ==========================================
drop function public.create_game(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid);

-- p_limits: max_unfinished (null for no limit), max_stored, max_daily and replace_unfinished.
-- PTxxx error codes make the Data API answer with HTTP status xxx.
create function public.create_game(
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

  if (select count(*) from public.usage_ledger
      where user_id = p_user_id and kind = 'game' and created_at > now() - interval '1 day')
     >= (p_limits ->> 'max_daily')::integer then
    raise exception 'Daily game limit reached' using errcode = 'PT429';
  end if;

  if (p_limits ->> 'replace_unfinished')::boolean then
    delete from public.games where user_id = p_user_id and status <> 'finished' and deleted_at is null;
  end if;

  if (select count(*) from public.games where user_id = p_user_id and status <> 'finished' and deleted_at is null)
     >= (p_limits ->> 'max_unfinished')::integer then
    raise exception 'An unfinished game already exists' using errcode = 'PT423';
  end if;

  if (select count(*) from public.games where user_id = p_user_id) >= (p_limits ->> 'max_stored')::integer then
    raise exception 'Too many stored games' using errcode = 'PT507';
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

revoke execute on function public.create_game(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_game(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid, jsonb)
  to service_role;

-- ==========================================
-- 5. TRASH AND ARCHIVE DATES
-- ==========================================
create or replace function public.validate_game_state_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'Game ID cannot be changed';
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'Game owner (user_id) cannot be changed';
  end if;

  if new.created_at is distinct from old.created_at then
    raise exception 'Game created_at timestamp cannot be changed';
  end if;

  -- The title is a label the owner may change at any time. Everything else is locked once the game starts.
  if old.status in ('in_progress', 'finished') then
    if new.arena_name is distinct from old.arena_name or
       new.arena_description is distinct from old.arena_description or
       new.settings is distinct from old.settings or
       new.tribute_count is distinct from old.tribute_count then
      raise exception 'Cannot modify game configuration (arena, settings, tribute_count) while game status is %', old.status;
    end if;
  end if;

  if old.status = 'finished' then
    if new.status is distinct from old.status or
       new.winner_id is distinct from old.winner_id or
       new.current_day is distinct from old.current_day or
       new.current_phase_type is distinct from old.current_phase_type or
       new.phase_count is distinct from old.phase_count or
       new.alive_count is distinct from old.alive_count or
       new.runtime_npcs is distinct from old.runtime_npcs or
       new.last_played_at is distinct from old.last_played_at or
       new.ended_at is distinct from old.ended_at then
      raise exception 'Cannot modify match outcome fields on a finished game';
    end if;
  end if;

  -- Players choose whether a game is in the trash or the archive. The database sets the date, because the date in the
  -- trash decides when the game is deleted for good.
  if current_user = 'authenticated' then
    if new.deleted_at is not null then
      new.deleted_at = coalesce(old.deleted_at, now());
    end if;
    if new.archived_at is not null then
      new.archived_at = coalesce(old.archived_at, now());
    end if;
  end if;

  new.updated_at = now();

  return new;
end;
$$;

-- ==========================================
-- 6. PRESETS
-- ==========================================
create or replace function public.prepare_user_preset()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Without the lock, parallel inserts would all count the same rows and pass the limit together.
    perform pg_advisory_xact_lock(hashtextextended('user_presets:' || new.user_id::text, 0));
    if (select count(*) from public.user_presets where user_id = new.user_id) >= 50 then
      raise exception 'Preset limit reached' using errcode = 'PT409';
    end if;
  end if;

  new.name = btrim(new.name);
  new.updated_at = now();
  return new;
end;
$$;

-- ==========================================
-- 7. ARCHIVE SEARCH
-- ==========================================
-- Same as before, except that only the first 80 characters of the search text count. No title or name is longer.
create or replace function public.list_game_archive(
  p_view text default 'all',
  p_search text default null,
  p_newest_first boolean default true,
  p_cursor_played_at timestamptz default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  title text,
  arena_name text,
  status public.game_status,
  tribute_count integer,
  alive_count integer,
  current_day integer,
  current_phase_type text,
  is_favorite boolean,
  created_at timestamptz,
  last_played_at timestamptz,
  archived_at timestamptz,
  deleted_at timestamptz,
  rematch_of uuid,
  rematch_title text,
  victors jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    g.id, g.title, g.arena_name, g.status, g.tribute_count, g.alive_count,
    g.current_day, g.current_phase_type, g.is_favorite, g.created_at,
    g.last_played_at, g.archived_at, g.deleted_at,
    origin.id, origin.title,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('name', t.name, 'district', t.district, 'avatar_url', t.avatar_url)
          order by t.name
        )
        from public.tributes t
        where t.game_id = g.id and t.placement = 1
      ),
      '[]'::jsonb
    )
  from public.games g
  cross join (select coalesce(lower(btrim(left(p_search, 80))), '') as text) search
  left join public.games origin on origin.id = g.rematch_of and origin.deleted_at is null
  where g.user_id = (select auth.uid())
    and case p_view
      when 'trash' then g.deleted_at is not null
      when 'archived' then g.deleted_at is null and g.archived_at is not null
      when 'favorites' then g.deleted_at is null and g.is_favorite
      when 'in_progress' then g.deleted_at is null and g.archived_at is null and g.status = 'in_progress'
      when 'finished' then g.deleted_at is null and g.archived_at is null and g.status = 'finished'
      when 'all' then g.deleted_at is null and g.archived_at is null
      else false
    end
    -- strpos keeps user input literal: % and _ are not wildcards here.
    and (
      search.text = ''
      or strpos(lower(g.title), search.text) > 0
      or strpos(lower(g.arena_name), search.text) > 0
      or exists (
        select 1 from public.tributes t
        where t.game_id = g.id and strpos(lower(t.name), search.text) > 0
      )
    )
    and (
      p_cursor_played_at is null
      or p_cursor_id is null
      or (p_newest_first and (g.last_played_at, g.id) < (p_cursor_played_at, p_cursor_id))
      or (not p_newest_first and (g.last_played_at, g.id) > (p_cursor_played_at, p_cursor_id))
    )
  order by
    case when p_newest_first then g.last_played_at end desc,
    case when p_newest_first then g.id end desc,
    case when not p_newest_first then g.last_played_at end asc,
    case when not p_newest_first then g.id end asc
  limit least(greatest(p_limit, 1), 51);
$$;
