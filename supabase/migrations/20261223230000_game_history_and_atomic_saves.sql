-- Migration: game_history_and_atomic_saves
-- Description: Game history columns, saved presets, all-or-nothing game saves and the archive listing function

-- ==========================================
-- 1. GAMES: history columns
-- ==========================================

alter table public.games
  add column runtime_npcs jsonb not null default '[]'::jsonb,
  add column phase_count integer not null default 0,
  add column alive_count integer not null default 0,
  add column last_played_at timestamptz not null default now(),
  add column is_favorite boolean not null default false,
  add column archived_at timestamptz,
  add column deleted_at timestamptz,
  add column rematch_of uuid references public.games(id) on delete set null;

comment on column public.games.runtime_npcs is
  'Mutts invented by the engine during play. Kept apart from settings, which are locked once the game starts.';
comment on column public.games.last_played_at is
  'Last time a phase was saved. Unlike updated_at, it ignores renames and other filing changes.';
comment on column public.games.deleted_at is
  'When the owner moved the game to the trash. Null means not trashed.';

-- The triggers would stamp updated_at on every row and block edits to finished games.
alter table public.games disable trigger trigger_validate_game_state_update;

update public.games g
set phase_count = coalesce((select max(p.phase_order) from public.game_phases p where p.game_id = g.id), 0),
    alive_count = (select count(*) from public.tributes t where t.game_id = g.id and t.status = 'alive'),
    last_played_at = coalesce(
      (select max(p.created_at) from public.game_phases p where p.game_id = g.id),
      g.created_at
    );

-- "archived" described filing, not the state of the match. archived_at replaces it.
update public.games
set archived_at = updated_at, status = 'finished'
where status = 'archived';

update public.games
set ended_at = updated_at
where status = 'finished' and ended_at is null;

alter table public.games enable trigger trigger_validate_game_state_update;

-- ==========================================
-- 2. GAME STATUS: drop the "archived" value
-- ==========================================

drop index public.games_status_idx;

alter type public.game_status rename to game_status_old;
create type public.game_status as enum ('setup', 'in_progress', 'finished');

alter table public.games
  alter column status drop default,
  alter column status type public.game_status using status::text::public.game_status,
  alter column status set default 'setup';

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

  new.updated_at = now();

  return new;
end;
$$;

create or replace function public.validate_tribute_state_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game_status public.game_status;
begin
  if tg_op = 'INSERT' then
    select status into v_game_status from public.games where id = new.game_id;

    if v_game_status is null then
      raise exception 'Game % does not exist', new.game_id;
    end if;

    if v_game_status <> 'setup' then
      raise exception 'Cannot add tributes to a game with status %', v_game_status;
    end if;

    return new;
  end if;

  if tg_op = 'DELETE' then
    select status into v_game_status from public.games where id = old.game_id;

    -- No parent game means this is a cascade from deleting the game itself.
    if v_game_status is not null and v_game_status <> 'setup' then
      raise exception 'Cannot delete tributes from a game with status %', v_game_status;
    end if;

    return old;
  end if;

  if new.id is distinct from old.id then
    raise exception 'Tribute ID cannot be changed';
  end if;

  if new.game_id is distinct from old.game_id then
    raise exception 'Tribute game_id cannot be changed';
  end if;

  if new.created_at is distinct from old.created_at then
    raise exception 'Tribute created_at timestamp cannot be changed';
  end if;

  select status into v_game_status from public.games where id = old.game_id;

  if v_game_status is null then
    raise exception 'Game % does not exist', old.game_id;
  end if;

  if v_game_status = 'finished' then
    raise exception 'Cannot modify tribute records of a finished game';
  end if;

  if v_game_status = 'in_progress' then
    if new.name is distinct from old.name or
       new.district is distinct from old.district or
       new.gender is distinct from old.gender or
       new.personality is distinct from old.personality or
       new.physical_aspect is distinct from old.physical_aspect or
       new.avatar_url is distinct from old.avatar_url then
      raise exception 'Cannot modify tribute setup attributes (name, district, gender, personality, physical_aspect, avatar_url) while game is in progress';
    end if;
  end if;

  return new;
end;
$$;

drop type public.game_status_old;

-- ==========================================
-- 3. GAMES: constraints and indexes
-- ==========================================

alter table public.games
  add constraint games_title_length_check check (char_length(title) between 3 and 80),
  add constraint games_finished_has_end_check check (status <> 'finished' or ended_at is not null),
  add constraint games_phase_count_check check (phase_count >= 0),
  add constraint games_alive_count_check check (alive_count >= 0),
  add constraint games_runtime_npcs_check check (jsonb_typeof(runtime_npcs) = 'array');

-- Serves the archive list, the trash and the user_id foreign key, so the single-column index is redundant.
create index games_user_history_idx on public.games(user_id, last_played_at desc, id desc);
drop index public.games_user_id_idx;

create index games_deleted_at_idx on public.games(deleted_at) where deleted_at is not null;
create index games_rematch_of_idx on public.games(rematch_of) where rematch_of is not null;

-- ==========================================
-- 4. SAVED PRESETS
-- ==========================================

create table public.user_presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('arena', 'roster')),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 131072),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index user_presets_owner_kind_name_key on public.user_presets(user_id, kind, lower(name));

alter table public.user_presets enable row level security;

create policy "Registered users can manage their own presets" on public.user_presets
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
  );

revoke all on public.user_presets from anon, authenticated;
grant select, delete on public.user_presets to authenticated;
grant insert (user_id, kind, name, payload) on public.user_presets to authenticated;
grant update (name, payload) on public.user_presets to authenticated;

create function public.prepare_user_preset()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and
     (select count(*) from public.user_presets where user_id = new.user_id) >= 50 then
    raise exception 'Preset limit reached' using errcode = 'PT409';
  end if;

  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.prepare_user_preset() from public, anon, authenticated;

create trigger trigger_prepare_user_preset
  before insert or update on public.user_presets
  for each row execute function public.prepare_user_preset();

-- ==========================================
-- 5. ALL-OR-NOTHING GAME SAVES (server only)
-- ==========================================
-- PTxxx error codes make the Data API answer with HTTP status xxx.

create function public.commit_game_phase(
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
  p_winner_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game_id uuid := (p_game ->> 'id')::uuid;
begin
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

  return v_game_id;
end;
$$;

revoke execute on function public.commit_game_phase(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid)
  from public, anon, authenticated;
revoke execute on function public.create_game(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.commit_game_phase(uuid, uuid, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid)
  to service_role;
grant execute on function public.create_game(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, boolean, uuid)
  to service_role;

-- ==========================================
-- 6. ARCHIVE LISTING
-- ==========================================

create function public.list_game_archive(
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
      nullif(btrim(p_search), '') is null
      or strpos(lower(g.title), lower(btrim(p_search))) > 0
      or strpos(lower(g.arena_name), lower(btrim(p_search))) > 0
      or exists (
        select 1 from public.tributes t
        where t.game_id = g.id and strpos(lower(t.name), lower(btrim(p_search))) > 0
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

revoke execute on function public.list_game_archive(text, text, boolean, timestamptz, uuid, integer) from public, anon;
grant execute on function public.list_game_archive(text, text, boolean, timestamptz, uuid, integer) to authenticated;
