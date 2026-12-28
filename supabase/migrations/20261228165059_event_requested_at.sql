-- When the player asked for the story of an event. A phase saves all its events at once, but the player asks for them one
-- by one. The server refuses an event, and the next phase, while an earlier event is still waiting.

alter table public.game_phase_events add column requested_at timestamptz;

comment on column public.game_phase_events.requested_at is
  'When the player asked for the story of this event. Null until then. Set by the server only, in the order of the phase.';

-- Events of phases that are over, and those up to the last one with a text, were already asked for.
update public.game_phase_events e
set requested_at = e.created_at
from public.game_phases p
where p.id = e.phase_id
  and (
    exists (
      select 1 from public.game_phases later
      where later.game_id = p.game_id and later.phase_order > p.phase_order
    )
    or exists (
      select 1 from public.game_phase_events told
      where told.phase_id = e.phase_id and told.event_order >= e.event_order and told.narrative_text <> ''
    )
  );
