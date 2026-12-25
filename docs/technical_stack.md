# Hunger Games AI — Technical Stack & Framework Architecture

> **Document Status**: Approved Technical Specification  
> **Last Updated**: 2026-09-02  
> **Related Documents**: [`simulation_engine_reference.md`](./simulation_engine_reference.md), [`database_schema.md`](./database_schema.md), [`auth_architecture.md`](./auth_architecture.md), [`routes_and_ux_flow.md`](./routes_and_ux_flow.md), [`live_arena_design.md`](./live_arena_design.md)

---

## 1. Executive Stack Overview

Hunger Games AI (`hg-ai`) is built on **Next.js 16 App Router** with server-first rendering, procedural simulation determinism, and streaming AI narrative generation.

| Layer | Technology | Purpose & Implementation |
| :--- | :--- | :--- |
| **Framework** | Next.js 16.4 (App Router) + React 19.3 | Server Components (RSC), dynamic route streaming, edge handlers, and server actions. |
| **Bundler & Compiler** | Turbopack + TypeScript 6 | Ultra-fast local HMR and compile-time type safety across database schemas, APIs, and components. |
| **Styling & Design System** | Tailwind CSS v4 + Base UI | High-performance CSS engine with dynamic CSS theme variables (`--primary`, `--accent`, `--theme-glow`) and accessible primitives (`@base-ui/react`). |
| **Animation Engine** | GSAP 3.15 + `@gsap/react` | 60fps GPU-accelerated cinematic timelines, canvas particle loops (`useGSAP`), and `prefers-reduced-motion` compliance. |
| **Database & Auth** | Supabase (PostgreSQL + Auth) | Relational database with strict Row-Level Security (RLS), server-side Auth, and subquery caching. |
| **Internationalization** | `next-intl` 4.16 | Full multi-language support from the ground up (`src/app/[locale]/...`, `src/messages/`). |
| **Data Validation** | Zod 4 (v4.6) | Layered validation (Defense in Depth) across client forms, route handlers, and database payloads. |
| **Testing Framework** | Vitest 5 (native `resolve.tsconfigPaths`) | High-speed unit, schema contract, and logic test runner with TypeScript path alias support. |
| **AI / LLM Routing** | Vercel AI SDK 7 + OpenRouter | Server-side LLM streaming for dynamic narrative generation (`src/lib/ai.ts`). The SDK is a library, requests go straight to OpenRouter. `src/config/narrators.ts` has the model, fallback and price of each narrator: standard (DeepSeek, then Gemma) and premium (Claude Haiku, without a fallback, so nobody pays its price for a cheaper model). A price cap applies to both. Only providers with zero data retention may receive a prompt. |
| **Credits** | Supabase functions | 1 credit per AI text of the standard narrator, 4 for the premium one, 100 free each month. See [`database_schema.md`](./database_schema.md) section 4. |
| **Payments** *(Planned)* | Stripe (`stripe`, `@stripe/stripe-js`) | Extra credits (`grant_credits()`) and paid plans (`credit_plans`). |

---

## 2. Project Directory Structure

```
hg-ai/
├── src/
│   ├── app/
│   │   ├── [locale]/                 # next-intl localized App Router tree
│   │   │   ├── layout.tsx            # Root layout (fonts, providers, a11y skip links)
│   │   │   ├── page.tsx              # Landing page (3 brainstorm drafts + theme switcher)
│   │   │   ├── login/
│   │   │   │   └── page.tsx          # Dedicated Capitol auth terminal
│   │   │   ├── setup/
│   │   │   │   └── page.tsx          # 3-Step simulation configurator & pre-flight summary
│   │   │   ├── game/
│   │   │   │   ├── [id]/
│   │   │   │   │   ├── page.tsx      # Live Arena simulation & phase playback
│   │   │   │   │   └── summary/
│   │   │   │   │       └── page.tsx  # Victor's Hall & final statistics
│   │   │   │   └── hub/              # Decoupled Game Hub / Roster telemetry
│   │   │   └── archives/             # Capitol archives (registered members)
│   │   ├── api/
│   │   │   ├── auth/callback/
│   │   │   │   └── route.ts          # Exchanges the code of email links for a session
│   │   │   ├── account/export/
│   │   │   │   └── route.ts          # All data of the user as JSON
│   │   │   └── game/[id]/
│   │   │       ├── phase/route.ts    # Deterministic procedural round engine
│   │   │       └── events/[eventId]/narrative/route.ts  # Streamed story text
│   │   ├── globals.css               # Tailwind v4 theme variables & chamfer utilities
│   │   └── favicon.ico
│   ├── components/
│   │   ├── a11y/                     # Accessibility modals & skip links
│   │   ├── auth/                     # Auth dialogs & status badges
│   │   ├── disclaimer/               # Legal disclaimer & ThemeSidePanel
│   │   ├── landing/                  # Landing page drafts & GSAP canvas backgrounds
│   │   ├── setup/                    # Setup wizard forms, rosters, rules & summary
│   │   ├── game/                     # Live Arena event feed, phase rail & cards
│   │   └── ui/                       # Reusable primitives (Buttons, Modals, Badges)
│   ├── config/                       # Static presets (arena-presets.ts, tribute-presets.ts)
│   ├── hooks/                        # Custom hooks (useKeyboardShortcuts, useThemeEngine)
│   ├── i18n/                         # next-intl routing & navigation wrappers
│   ├── lib/
│   │   ├── a11y/                     # Accessibility context
│   │   ├── auth/                     # Server Actions for accounts, visitor context & hooks
│   │   ├── engine/                   # Deterministic simulation engine (combat, biometrics, matchmaking, items, PRNG)
│   │   ├── schemas/                  # Zod validation schemas (setup, game, api)
│   │   ├── setup/                    # Setup wizard state machine context
│   │   ├── supabase/                 # Server, admin, and proxy Supabase clients (none in the browser)
│   │   ├── theme-context.tsx         # Universal 5-theme visual engine
│   │   └── utils.ts                  # Class merging (cn) & helper functions
│   ├── messages/                     # Localization JSON dictionaries (en.json, ...)
│   ├── types/                        # TypeScript interfaces & Supabase DB types
│   └── proxy.ts                      # Security policy, session refresh & route protection
├── supabase/
│   └── migrations/                   # Versioned, reproducible SQL migrations
├── docs/                             # Architecture specifications & design systems
├── AGENTS.md                         # AI agent instructions & database environment rules
├── package.json                      # Dependency manifests & build scripts
└── next.config.ts                    # Security headers, Turbopack & Tailwind configuration
```

---

## 3. Configuration & Tooling

### A. Turbopack Configuration (`next.config.ts`)
```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

### B. Dual Database Environments (Dev & Prod)
The project connects to two distinct Supabase environments via dedicated Model Context Protocol (MCP) servers:
- **DEV (`supabase` in `.mcp.json`)**: Full read/write access for SQL migration authoring, procedural testing, and development. Local `.env.local` points here.
- **PROD (`supabase-hunger-games-ai-prod` in `.mcp.json`)**: Strict read-only access (`read_only=true`) for live logs, advisors and schema inspection.

### C. Agent Devtools MCP (`.mcp.json`)
The `next-devtools-mcp` server provides real-time access to Next.js 16 compiler diagnostics:
```json
{
  "mcpServers": {
    "next-devtools": {
      "command": "npx",
      "args": ["-y", "next-devtools-mcp@latest"]
    }
  }
}
```

---

## 4. Development Workflow

```bash
# Start local development server (Turbopack + next-devtools MCP)
npm run dev

# Run automated tests (Vitest single run)
npm run test

# Run tests in watch mode
npm run test:watch

# Run tests with coverage reporting
npm run test:coverage

# Run TypeScript typecheck
npx tsc --noEmit

# Run ESLint validation
npm run lint

# Production build test
npm run build
```

---

## 5. Automated Testing Architecture & Quality Gates

Hunger Games AI enforces strict testing discipline adhering to the project's [`software-testing`](../.claude/skills/software-testing/SKILL.md) and [`no-slop`](../.claude/skills/no-slop/SKILL.md) quality gates.

```
          ┌─────────┐
          │   E2E   │  ← Playwright: critical user journeys only (e.g. signup → setup → victor)
          ├─────────┤
          │  Integ  │  ← Vitest + Supabase test client: API route handlers & session transitions
          ├─────────┤
          │  Unit   │  ← Vitest: pure functions, Zod schemas, transforms, state machines, parsers
          └─────────┘
```

### A. Testing Principles & Rules
1. **Narrowest, Fastest Layer First**: Unit tests are preferred for pure logic, state transitions, Zod schemas, and data transforms.
2. **Deterministic & Isolated**: Unit and schema tests never make live database writes or network calls.
3. **Layered Validation Parity**: Zod schemas in `src/lib/schemas/` are tested for boundary constraints, whitespace trimming, field-level error mapping, and exact database payload serialization (`camelCase` → `snake_case`).
4. **Circuit Breaker Protocol**: Test iteration is capped at a strict 5-iteration limit to prevent anti-pattern loops. When the limit is hit, the agent stops and reports what it tried instead of looping.
