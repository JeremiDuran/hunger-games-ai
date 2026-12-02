---
name: no-slop
description: >-
  Use at the start of any coding task (new code, refactors, code plans) in this
  project. Project-specific quality bar for TypeScript, error handling, the
  server/client boundary, and dependencies — the things lint does not catch.
---

# No-Slop: Project Quality Bar

ESLint (`eslint-config-next` + React Compiler rules) and `tsc` already enforce the mechanical rules (`no-explicit-any`, unused vars, hook rules, `prefer-const`). This skill covers what they don't.

## 1. Types

- `any` is banned (lint-enforced). Use `unknown` + a type guard or a Zod parse at the boundary.
- `as` casts need a one-line comment saying why the cast is safe. Prefer `satisfies` for literal objects.
- Non-null `!` only after narrowing in the same scope.
- Model state as discriminated unions (`{ status: "loading" } | { status: "error"; message: string } | ...`), not bags of optional fields.
- Derive types from the source of truth: `z.infer<typeof schema>` for validated input, generated Supabase types for rows. Don't hand-write a parallel interface.

## 2. Functions & naming

- One responsibility per function; early returns over nesting.
- No magic numbers/strings — engine numbers go in `src/lib/engine/constants.ts`, user-facing strings go in `src/messages/*.json` (see `i18n`).
- Name for intent (`generateNarrative`), not mechanism (`doLLMCall`).
- Extract a helper only when it has a second real caller. No speculative abstractions, options objects, or config knobs nobody uses.

## 3. Errors

- Never swallow errors (`catch {}`), never `catch (e) { console.error(e) }` and continue as if nothing happened.
- Log with a tag and identifiers: `console.error("[narrative] generation failed", { eventId }, err)`.
- Re-throw with `{ cause }` when adding context. Route handlers return typed JSON errors with the right status (400 validation, 401 auth, 404 missing, 500 unexpected).
- Validate at boundaries only (request bodies, storage, LLM output, DB rows). Don't re-validate trusted internal data.

## 4. Next.js / React

- Server Components by default; `"use client"` only for state, effects, event handlers, browser APIs. Push the boundary as far down the tree as possible.
- No data fetching in `useEffect` when a Server Component or route handler can do it. Before any `useEffect`, apply `react-no-unnecessary-effects`.
- Never import server-only modules (Supabase service role, OpenRouter key, `src/lib/ai.ts`) into client components.
- Read `node_modules/next/dist/docs/` before using a Next.js API — Next 16 differs from training data (e.g. `proxy.ts` replaced `middleware.ts`).

## 5. Unreleased-app rules

- No backwards-compatibility shims, deprecated aliases, or "legacy" fallbacks — change the call sites instead.
- No dead code or commented-out blocks. Git has the history.
- Before adding a dependency: is it already in the stack? Is it maintained and typed? Does it work on the server/client side you need?

## 6. Comments

Explain *why*, not *what*. `// TODO:` must say what and why.

## 7. Done checklist

- [ ] `npx tsc --noEmit` clean
- [ ] `npm run lint` — no new errors or warnings in touched files
- [ ] `npm test` passes
- [ ] No hardcoded user-facing strings, no magic numbers, no unexplained casts
