-- The narrator of a game: which AI model writes its story, at which price (src/config/narrators.ts).
-- A column of its own, because `settings` is locked once the game starts and players may change the narrator any time.

create type public.narrator as enum ('standard', 'premium');

alter table public.games add column narrator public.narrator not null default 'standard';

comment on column public.games.narrator is
  'Which AI model writes the story, and how many credits a text costs. The owner may change it at any time.';

-- The policy "Users can organise their own games" already limits this to the owner.
grant update (narrator) on public.games to authenticated;

-- Only the narrator is new here.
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
    id, user_id, title, arena_name, arena_description, settings, tribute_count, status, narrator, rematch_of
  )
  select
    v_game_id, p_user_id, r.title, r.arena_name, r.arena_description, r.settings,
    jsonb_array_length(p_roster), 'setup', r.narrator,
    -- A rematch may only point at one of the same user's games.
    (select g.id from public.games g where g.id = r.rematch_of and g.user_id = p_user_id)
  from jsonb_to_record(p_game) as r(
    title text, arena_name text, arena_description text, settings jsonb, narrator public.narrator, rematch_of uuid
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
