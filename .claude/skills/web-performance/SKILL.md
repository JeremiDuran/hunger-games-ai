---
name: web-performance
description: >-
  Use when building pages, adding dependencies, handling images/fonts/scripts,
  choosing caching, or fixing slowness. Core Web Vitals targets and the Next.js
  16 primitives this project uses (next/image, next/font, Suspense streaming,
  caching model). Activate for performance, loading, CWV, LCP, CLS, INP,
  bundle size, or caching questions.
---

# Web Performance — Next.js 16

Targets: **LCP < 2.5s, CLS < 0.1, INP < 200ms** on mid-range mobile.

Next.js APIs change between versions. Before using one, read its page in `node_modules/next/dist/docs/` (`01-app/01-getting-started/` covers images, fonts, caching, fetching). Don't trust memory or older examples.

## 1. Images (`next/image`)

- Always `<Image>`, never `<img>`. Set `width`/`height`, or `fill` + `sizes`, so there's no layout shift.
- Remote hosts must be in `images.remotePatterns` in `next.config.ts`.
- LCP image: use `loading="eager"` or `fetchPriority="high"` (or `preload` when it must be in `<head>`). **The old `priority` prop is deprecated in Next 16.**
- Give `sizes` for anything not fixed-width so mobile doesn't download desktop images.

## 2. Fonts (`next/font`)

Fonts are loaded once in `src/app/[locale]/layout.tsx` (Cinzel, Rajdhani, Share Tech Mono, Inter) as CSS variables. Don't add `<link>` font tags or `@import` web fonts. Before adding a family, ask whether an existing one works. Request only the weights you use.

## 3. Caching model (this project)

- **Cache Components (`cacheComponents`) is not enabled.** The project uses the default model, so `fetch` is **not cached by default** and pages that read cookies/auth are dynamic.
- Live game state, the arena feed and the game hub must always be fresh. Don't add caching there.
- Supabase queries go through the Supabase client, not `fetch` caching. Cache only data that is truly static (preset arenas, rules text) and only deliberately.
- Turning on `cacheComponents` / `"use cache"` is an architecture change. Propose it; don't sneak it in.

## 4. Streaming & Suspense

Don't block a whole page on its slowest query. Split independent async Server Components and wrap each in `<Suspense>` with a skeleton the **same size** as the final content (otherwise it's CLS). Use `loading.tsx` for route-level fallbacks.

## 5. JavaScript cost

- Keep `"use client"` at the leaves; a client boundary high up ships the whole subtree.
- Heavy client-only pieces (GSAP-heavy scenes, modals not shown on load) → `next/dynamic` or a dynamic `import()` in the event handler.
- Register only the GSAP plugins you use, in the component that uses them (see `gsap-performance`).
- Import icons by name from `lucide-react` (tree-shaken); never `import * as Icons`.
- Third-party scripts → `next/script` with `strategy="lazyOnload"` unless they're needed for first paint.

## 6. INP (interaction latency)

- Use `useTransition` / `startTransition` for expensive state updates (filtering tributes, switching hub tabs) so input stays responsive.
- Don't run engine-sized computation on the main thread in response to clicks. The simulation runs server-side.
- Animate `transform`/`opacity` only (see `gsap-performance`).

## 7. Checklist

- [ ] No `<img>`; LCP image eager/high priority; `sizes` set
- [ ] No new font loading outside `next/font`
- [ ] No accidental caching of live game data; no `"use cache"` without discussion
- [ ] Suspense fallbacks match final layout size
- [ ] Client boundaries pushed down; heavy client code lazy-loaded
- [ ] `npm run build` output: watch for unexpectedly large first-load JS on changed routes
