# Database Schema Design (Supabase / PostgreSQL)
 
> **Document Status**: Approved Technical Specification  
> **Last Updated**: 2026-12-24  
> **Related Documents**: [`simulation_engine_reference.md`](./simulation_engine_reference.md), [`technical_stack.md`](./technical_stack.md), [`auth_architecture.md`](./auth_architecture.md), [`routes_and_ux_flow.md`](./routes_and_ux_flow.md)
 
This document outlines the database architecture for the Hunger Games AI Simulator. Built on Supabase (PostgreSQL), we leverage relational tables with strict Row-Level Security (RLS) and optimized subquery evaluation.

---

## 1. Core Foundational Tables (Game Setup & Ownership)

### `profiles` (Extends Supabase `auth.users`)
Stores user citizenship, token quota for AI generation, and display metadata for both Guest (anonymous) and Registered accounts.
- `id` (`UUID`, PK, `REFERENCES auth.users(id) ON DELETE CASCADE`)
- `username` (`TEXT`, 3 to 30 characters, default: `"Gamemaker-"` and the start of the user id)
- `role` (`user_role` ENUM: `'user'`, `'admin'`, default: `'user'`)
- `tokens_balance` (`INTEGER`, default: `50`, `CHECK >= 0`)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)
- `updated_at` (`TIMESTAMPTZ`, default: `now()`)

### `games`
Represents an instance of a Hunger Games simulation configured by a user.
- `id` (`UUID`, PK, default: `gen_random_uuid()`)
- `user_id` (`UUID`, FK `-> auth.users.id ON DELETE CASCADE`)
- `title` (`TEXT`, 3 to 80 characters, no spaces at the ends and no control characters)
- `status` (`game_status` ENUM: `'setup'`, `'in_progress'`, `'finished'`). The trash and the archive are the dates `deleted_at` and `archived_at`
- **Arena Environment & Storytelling Lore**:
  - `arena_name` (`TEXT`, default: `'Verdant Tropics'`)
  - `arena_description` (`TEXT`, rich environmental lore injected into LLM storytelling prompts)
- **Settings Matrix** (`JSONB`):
  - `enable_bloodbath` (`BOOLEAN`, default: `true`)
  - `enable_muttations` (`BOOLEAN`, default: `true`)
  - `enable_disasters` (`BOOLEAN`, default: `true`)
  - `enable_sponsor_drops` (`BOOLEAN`, default: `true`)
  - `pacing` (`TEXT`, `'instant'` | `'normal'` | `'cinematic'`)
- `tribute_count` (`INTEGER`, default: `24`, `CHECK >= 2 AND <= 48 AND tribute_count % 2 = 0`)
- `current_day` (`INTEGER`, default: `0`)
- `current_phase_type` (`TEXT`, default: `'bloodbath'`)
- `winner_id` (`UUID`, FK `-> tributes.id ON DELETE SET NULL`, nullable)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)
- `updated_at` (`TIMESTAMPTZ`, default: `now()`)
- `ended_at` (`TIMESTAMPTZ`, nullable)

### `tributes`
The participants of a game configured during setup.
- `id` (`UUID`, PK, default: `gen_random_uuid()`)
- `game_id` (`UUID`, FK `-> games.id ON DELETE CASCADE`)
- `name` (`TEXT`)
- `district` (`INTEGER`, `CHECK >= 1 AND <= 24`)
- `gender` (`tribute_gender` ENUM: `'male'`, `'female'`, `'non_binary'`, `'unspecified'`)
- `personality` (`VARCHAR(280)`, backstory/temperament steer for LLM actions)
- `physical_aspect` (`VARCHAR(280)`, visual appearance steer)
- `avatar_url` (`TEXT`, nullable)
- `status` (`tribute_status` ENUM: `'alive'`, `'dead'`)
- `kill_count` (`INTEGER`, default: `0`, `CHECK >= 0`)
- `stats` (`JSONB`, default: `{"survival": 50, "sanity": 50, "physical_tag": "unscathed", "mental_tag": "composed"}`)
- `inventory` (`JSONB`, default: `[]`, e.g., `["knife", "iodine_drops"]`)
- `death_phase_id` (`UUID`, nullable)
- `placement` (`INTEGER`, nullable)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)

---

## 2. Live Arena Simulation & Event Tracking Tables

### `game_phases`
Represents an individual chronological round/phase within a match timeline.
- `id` (`UUID`, PK, default: `gen_random_uuid()`)
- `game_id` (`UUID`, FK `-> games.id ON DELETE CASCADE`)
- `day_number` (`INTEGER`, e.g., `0` for Bloodbath, `1`, `2`, `3`...)
- `phase_type` (`TEXT`, check in `'bloodbath'`, `'day'`, `'night'`, `'feast'`, `'cataclysm'`, `'npc_overload'`, `'arena_event'`)
- `phase_order` (`INTEGER`, sequential index: 0, 1, 2, 3...)
- `fallen_tribute_ids` (`UUID[]`, default: `'{}'`)
- `status` (`TEXT`, default: `'completed'`, check in `'pending'`, `'simulating'`, `'completed'`)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)

### `game_phase_events`
Stores each deterministic event outcome and its generated AI narrative prose.
- `id` (`UUID`, PK, default: `gen_random_uuid()`)
- `phase_id` (`UUID`, FK `-> game_phases.id ON DELETE CASCADE`)
- `game_id` (`UUID`, FK `-> games.id ON DELETE CASCADE`)
- `event_order` (`INTEGER`, sequential index within the phase: 0, 1, 2...)
- `event_category` (`TEXT`, e.g., `'combat'`, `'forage'`, `'hazard'`, `'sponsor'`, `'mutt'`, `'social'`)
- `outcome_type` (`TEXT`, `'death'`, `'wound'`, `'loot'`, `'flee'`, `'alliance'`, `'idle'`)
- `tribute_ids` (`UUID[]`, participating tributes)
- `killer_ids` (`UUID[]`, nullable)
- `victim_ids` (`UUID[]`, nullable)
- `narrative_text` (`TEXT`, rich sensory flavor prose)
- `state_delta` (`JSONB`, health modifications, item transfers, and condition tags)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)

### `game_alliances`
Tracks dynamic pacts and hunting packs across the match timeline.
- `id` (`UUID`, PK, default: `gen_random_uuid()`)
- `game_id` (`UUID`, FK `-> games.id ON DELETE CASCADE`)
- `tribute_ids` (`UUID[]`, array of allied tribute UUIDs, e.g. 2 to 6 tributes)
- `status` (`TEXT`, default: `'active'`, check in `'active'`, `'dissolved'`, `'betrayed'`)
- `formed_phase_id` (`UUID`, FK `-> game_phases.id ON DELETE SET NULL`, nullable)
- `dissolved_phase_id` (`UUID`, FK `-> game_phases.id ON DELETE SET NULL`, nullable)
- `betrayed_by_tribute_id` (`UUID`, FK `-> tributes.id ON DELETE SET NULL`, nullable)
- `created_at` (`TIMESTAMPTZ`, default: `now()`)

---

## 3. Database State Immutability Triggers

To guarantee match integrity and prevent retro-active tampering during simulations, PostgreSQL triggers enforce strict lifecycle immutability:

1. **`trigger_validate_game_state_update`**:
   - `id`, `user_id`, and `created_at` are strictly immutable.
   - When a game is `in_progress` or `finished`, its core setup parameters (`arena_name`, `arena_description`, `settings`, `tribute_count`) are locked. The owner may change `title` at any time and cannot be updated.
   - When a game is `finished`, outcome fields (`winner_id`, `current_day`, `current_phase_type`, `ended_at`) cannot be modified.
2. **`trigger_validate_tribute_state_mutation`**:
   - Tributes can only be inserted or deleted when the parent game is in `'setup'` status. Adding or removing tributes from an active or finished match throws an exception.

---

## 4. Usage Ledger and Scheduled Jobs

`usage_ledger` counts the games, AI requests and account exports of each user for the limits in `src/config/limits.ts`.
Only the server can read or write it. The database checks every limit under a lock, so requests that arrive together
cannot pass one:

| Function | Called | What it decides |
|---|---|---|
| `check_game_limits()` | Before the AI request for a new game, and again inside `create_game()` | Games per day, stored games, unfinished games |
| `claim_ai_request()` | Before every AI request | Per player, per event, all guests together, whole app |
| `claim_account_export()` | Before every export | Exports per day |

`get_account_records()` returns the sign-ins and usage records of one user for the export. `is_guest` is only set for AI
requests, because only their limit needs it.

Scheduled jobs:

| Function | Runs | What it deletes |
|---|---|---|
| `purge_trashed_games()` | Daily, `purge-trashed-games` | Games that were in the trash for 30 days |
| `purge_usage_ledger()` | Daily, `purge-usage-ledger` | Usage records older than 30 days |
| `purge_expired_sessions()` | Daily, `purge-expired-sessions` | Sessions of accounts that were not used for 30 days, with their IP address and browser name |
| `purge_inactive_guests(p_inactive_days)` | Daily, `purge-inactive-guests`, **switched off until the owner decides** | Guests who were not active for 90 days, with their games |

---

## 5. Row-Level Security (RLS) & Performance Standards

All tables enforce Row-Level Security, and visitors have only the rights they need:

1. **Profiles**: users read their own profile and may change only `username`.
2. **Games, tributes, phases, events and alliances**: users read what belongs to their own games.
   Members may also change the title, favourite, archive and trash fields of a game and delete it from the trash. Guests
   change nothing.
3. **Writes**: the server checks the user, then calls database functions that only the secret key may run. Refusals use
   `PTxxx` error codes, which the app turns into HTTP status codes.
4. **Usage ledger**: no policy, so visitors cannot see it.
5. **New tables**: an event trigger turns on Row-Level Security, and creating the table fails when that is not possible.
6. **Performance**: policies use `(select auth.uid())`, foreign keys are indexed, and policies of child tables compare
   `game_id` with one list of the user's games, which can use the index.
