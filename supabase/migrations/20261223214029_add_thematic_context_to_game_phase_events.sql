-- Migration: 20261223214029_add_thematic_context_to_game_phase_events.sql
-- Description: Store each event's arena context so narratives generated in the browser get the same prompt details as the engine

alter table public.game_phase_events
  add column thematic_context jsonb;

comment on column public.game_phase_events.thematic_context is
  'Arena context of the event (location, hazard, contested item, special rules) used to build the AI narrative prompt.';
