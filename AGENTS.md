# Hunger Games AI — Agent Instructions

## Project Context

This is a **Next.js 16 App Router** project (TypeScript 6, React 19.3, Tailwind CSS v4, Turbopack, Vitest 5, ESLint 10).

The app is unreleased: keep dependencies on their latest versions and do not keep legacy/backwards-compatibility code.

**Planned stack** (not all installed yet — check `package.json` for current state):
- **Framework**: Next.js 16 App Router
- **Validation**: Zod 4
- **LLM**: Vercel AI SDK + OpenRouter (all AI calls via `src/lib/ai.ts`)
- **Database/Auth**: Supabase (PostgreSQL + Auth)
- **Styling & Animation**: Tailwind CSS v4 + GSAP + Shadcn UI
- **Payments**: Stripe
- **i18n**: next-intl (locale files in `src/messages/`)

**Core architecture rules**:
- The LLM **never decides game outcomes** — only generates narrative text for pre-determined events
- Events are procedurally computed in Next.js (TypeScript) and persisted directly to `game_phase_events`
- Everything beyond `/`, `/login` and `/privacy` needs an account (there are no guests); only the setup draft is in `sessionStorage`
- All user-facing strings must go through next-intl, not hardcoded
- Route handlers for LLM streaming live under `src/app/api/`

**Agent tooling** (MCP servers are declared in `.mcp.json`):
- `next-devtools` — connects automatically when `npm run dev` is running
- `supabase` — DEV project MCP (authenticate once via `claude /mcp` in a regular terminal)
- `zod` — Zod v4 docs search (Inkeep); use it before writing non-trivial schemas
- Use `get_errors` and `get_compilation_issues` tools before reporting issues
- Read `node_modules/next/dist/docs/` before writing any Next.js code

**AI SDK + OpenRouter** (read before changing any LLM code):
- Read `node_modules/ai/skills/ai-sdk/SKILL.md`, but ignore its AI Gateway setup and model list: this project uses OpenRouter only
- SDK APIs: `node_modules/ai/docs/`
- Provider setup and options: `node_modules/@openrouter/ai-sdk-provider/README.md` and `node_modules/@openrouter/ai-sdk-provider/dist/index.d.ts`
- OpenRouter behavior, models and pricing: https://openrouter.ai/docs
- Do not use APIs marked `@deprecated`

## Database Environments (Dev & Prod)

This project operates with two isolated Supabase environments:

### 1. DEV Environment (Active Development)
- **Project Ref**: `nrnwjtwnqfxlzrgjpzaf`
- **Project URL**: `https://nrnwjtwnqfxlzrgjpzaf.supabase.co`
- **MCP Server**: `supabase` in `.mcp.json` (Full access: docs, account, database, debugging, development, functions, branching, feedback, notebooks)
- **Role**: All active development, SQL testing, schema experimentation, test seed data, and migration authoring happen here.
- **Local Config**: Local `.env.local` points to this project.

### 2. PROD Environment (Production / Live)
- **Project Ref**: `ngnsucskdnourzzafcfa`
- **Project URL**: `https://ngnsucskdnourzzafcfa.supabase.co`
- **MCP Server**: `supabase-hunger-games-ai-prod` (Strict Read-Only access: debugging, logs, advisors, docs, schema inspection)
- **Role**: Serves live production traffic.

### 3. Agent Safety & Migration Rules
- **Active development MUST use DEV (`supabase` MCP)**: Always execute SQL, test queries, and create tables in DEV.
- **Never attempt direct DDL or destructive operations on PROD**: PROD MCP is read-only.
- **Migrations are the single source of truth**: All database schema changes must be saved as versioned SQL files under `supabase/migrations/` and committed to git.
- **Always consult database skills**: Follow `.claude/skills/supabase/` and `.claude/skills/supabase-postgres-best-practices/` for RLS, index, and query standards.

### 4. Incremental Execution Rule (One Task at a Time)
- **Strictly one step at a time**: Focus exclusively on the immediate task at hand. Do NOT bundle unrelated tasks, over-engineer future features prematurely, or extrapolate beyond the immediate scope.
- **Verify and checkpoint**: Complete the single task, test/verify it against skills/tools, update docs, and pause for review before proceeding to the next step.

### 5. Live Database Testing & Benchmark Simulation Protocol
- **Zero Database Residue (Create -> Execute -> Cleanup)**: Every test or verification script interacting with Supabase MUST follow the strict lifecycle pattern:
  1. Create test match in `public.games` (with `status: "setup"`).
  2. Insert tributes and bootstrap starting alliances.
  3. Transition match to `status: "in_progress"` and execute simulation steps.
  4. Assert mathematical & relational database invariants.
  5. **Unconditional Cleanup (`finally`)**: Always delete the test match in a `finally` block via `await supabase.from("games").delete().eq("id", gameId)` to cascade-purge all child records.
- **Canonical Benchmark Match Roster**:
  - **Arena**: `"The Floor is Lava Caldera"` (custom volcanic arena, non-preset).
  - **Roster**: **26 Tributes across 13 Districts** (24 Canon 74th tributes + District 13 custom entries: `'Larry the Evil Cat'` [Chaotic predator] and `'Sentient Plastic Chair'` [Stoic indestructible monobloc]).
  - **Settings**: Default rules (`enableBloodbath: true`, `enableMuttations: true`, `enableDisasters: true`, `enableSponsorDrops: true`, `combatLethality: "balanced"`, `pacing: "cinematic"`).
- **Granularity Testing Behavior**:
  - `event_by_event`: Simulates opening phase, executes and streams/generates narrative for Event #1 via OpenRouter, caches to `game_phase_events.narrative_text`, and stops after Event #1.
  - `whole_day`: Simulates complete multi-phase cycle (Day 0 Bloodbath -> Day 1 -> Night 1 with Capitol Fallen Anthem broadcast), checks 15/15 invariants, and purges.
  - `autoplay` / `end_to_end`: Simulates continuously from Day 0 to final crowned Victor.

**Coding standards** (all skills live in `.claude/skills/`, each with a `SKILL.md`; read the relevant one before starting UI or feature work):
- Vendor skills are installed with `npx skills add` and tracked in `skills-lock.json` — GSAP (`greensock/gsap-skills`), shadcn (`shadcn/ui`), Supabase (`supabase/agent-skills`), Next.js (`vercel/next.js`), property-based testing (`trailofbits/skills`). Update with `npx skills update`; never hand-edit them.
- Project skills are hand-written for this repo and should be kept in sync with the code they describe.
- `no-slop` — project quality bar beyond lint: types, errors, server/client boundary, no legacy code (read at start of any task)
- `react-no-unnecessary-effects` — avoid redundant or misplaced `useEffect` calls
- `responsive-design` — mobile-first Tailwind v4, container queries, fluid type, touch targets
- `accessibility` — WCAG 2.2 AA, Base UI primitives, keyboard/focus, reduced motion
- `web-performance` — Core Web Vitals, `next/image`/`next/font`, Next 16 caching model, bundle size
- `i18n` — this project's next-intl v4 setup, messages, typed keys, formatting
- `layered-validation` — Zod 4 → serializers → Postgres constraints/RLS
- `software-testing` — when and how to test (Vitest, live-DB scripts), 5-iteration circuit breaker
- `simulation-engine` — engine file/function map, invariants, formulas (read before any engine or simulation work)
- `gsap-core` / `gsap-react` / `gsap-timeline` / `gsap-scrolltrigger` / `gsap-plugins` / `gsap-performance` / `gsap-utils` — animation (read before any GSAP work)
- `shadcn` / `migrate-radix-to-base` — component library usage and composition (project uses Base UI)
- `supabase` / `supabase-postgres-best-practices` — database, auth, RLS, migrations
- `next-dev-loop` — verify changes in the running app (needs `next dev` and the `agent-browser` CLI)
- `next-performance` — diagnose slow routes, navigation or heavy client JavaScript
- `property-based-testing` — rules that must hold across all inputs, such as engine invariants (uses `fast-check`; ask before adding it)
- Code review: use the built-in `/code-review` (and `/simplify` for cleanups)

---

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
