-- Only the server may write game outcomes.
--
-- Games, rosters, phases, events and pacts are created and advanced by the server with the secret key.
-- Players read their own rows, and on `games` they may rename, favourite, archive, trash and restore.
-- Deploy only after the app version that saves through create_game, commit_game_phase and the narrative route.

-- ==========================================
-- 1. PRIVILEGES
-- ==========================================
revoke all on public.games, public.tributes, public.game_phases, public.game_phase_events, public.game_alliances
  from anon, authenticated;

grant select on public.games, public.tributes, public.game_phases, public.game_phase_events, public.game_alliances
  to authenticated;

grant update (title, is_favorite, archived_at, deleted_at) on public.games to authenticated;
grant delete on public.games to authenticated;

-- ==========================================
-- 2. POLICIES
-- ==========================================
drop policy "Users can manage their own games" on public.games;
drop policy "Users can manage tributes for their games" on public.tributes;
drop policy "Users can manage game phases for their games" on public.game_phases;
drop policy "Users can manage phase events for their games" on public.game_phase_events;
drop policy "Users can manage alliances for their games" on public.game_alliances;

create policy "Users can view their own games" on public.games
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can organise their own games" on public.games
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own trashed games" on public.games
  for delete to authenticated
  using ((select auth.uid()) = user_id and deleted_at is not null);

create policy "Users can view tributes of their games" on public.tributes
  for select to authenticated
  using (
    exists (
      select 1 from public.games
      where games.id = tributes.game_id and games.user_id = (select auth.uid())
    )
  );

create policy "Users can view phases of their games" on public.game_phases
  for select to authenticated
  using (
    exists (
      select 1 from public.games
      where games.id = game_phases.game_id and games.user_id = (select auth.uid())
    )
  );

create policy "Users can view events of their games" on public.game_phase_events
  for select to authenticated
  using (
    exists (
      select 1 from public.games
      where games.id = game_phase_events.game_id and games.user_id = (select auth.uid())
    )
  );

create policy "Users can view alliances of their games" on public.game_alliances
  for select to authenticated
  using (
    exists (
      select 1 from public.games
      where games.id = game_alliances.game_id and games.user_id = (select auth.uid())
    )
  );

-- Same rule as before, written so Postgres reads the token once per query instead of once per row.
alter policy "Registered users can manage their own presets" on public.user_presets
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) is false
  );
