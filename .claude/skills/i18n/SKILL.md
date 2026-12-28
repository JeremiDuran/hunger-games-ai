---
name: i18n
description: >-
  Use when adding or changing any user-facing string, building pages or
  components, adding a locale, or formatting dates/numbers/plurals. Covers this
  project's next-intl v4 setup on Next.js 16 (locale routing via proxy.ts,
  message files, server vs client translations, typed keys).
---

# i18n — next-intl v4 in this project

**No user-facing string is ever hardcoded** in JSX, metadata, `aria-label`s, toasts, or error messages shown to users. Everything goes through `src/messages/<locale>.json`.

For APIs not covered here, read the next-intl docs (https://next-intl.dev/docs) — don't rely on memory; v4 differs from v3.

## 1. How it's wired (already set up — don't re-create)

| File | Role |
|---|---|
| `src/i18n/routing.ts` | `defineRouting({ locales: ["en", "es"], defaultLocale: "en", localePrefix: "as-needed" })` + exported `Locale` type |
| `src/i18n/request.ts` | `getRequestConfig` — reads the locale from `next/root-params` (or an explicit override), 404s unknown locales, loads `src/messages/${locale}.json` |
| `src/i18n/navigation.ts` | Locale-aware `Link`, `redirect`, `usePathname`, `useRouter`, `getPathname` |
| `src/proxy.ts` | Next 16 **proxy** (replaces `middleware.ts`): sets the content security policy, updates the Supabase session, then runs `createMiddleware(routing)` |
| `next.config.ts` | `createNextIntlPlugin("./src/i18n/request.ts")` |
| `src/app/[locale]/layout.tsx` | Root layout: `getLocale()` for `<html lang>`, reads the signed-in viewer (so every page is rendered per request), wraps in `NextIntlClientProvider` |
| `src/types/global.d.ts` | Message key typing (see §6) |

All routes live under `src/app/[locale]/`. API routes (`src/app/api/`) are excluded from the proxy matcher.

## 2. Messages

- Top-level namespaces in `en.json`: `common`, `a11y`, `theme`, `landing`, `auth`, `lobby`, `disclaimer`, `setup`, `arena`, `gamehub`, `archives`, `presets`, `profile`, `privacy`, and `game` for terms shared by the arena and the hub (phases, conditions, outcomes). Add keys to the namespace of the feature; create a new namespace only for a new route/feature.
- **`en.json` is the source of truth.** Every key added to `en.json` must be added to `es.json` in the same change (translate it; don't leave English in `es.json` unless it's a proper noun).
- Keys are camelCase and describe meaning, not position: `setup.tributes.addButton`, not `setup.button3`.
- Use ICU syntax for interpolation, plurals and selects — never string concatenation:

```json
"tributesRemaining": "{count, plural, =0 {No tributes remain} one {# tribute remains} other {# tributes remain}}",
"killedBy": "{victim} was killed by {killer}"
```

- Rich text: `t.rich("terms", { link: (chunks) => <Link href="/terms">{chunks}</Link> })`.

## 3. Using translations

```tsx
// Server Component (preferred)
import { getTranslations } from "next-intl/server";
export default async function LobbyPage() {
  const t = await getTranslations("lobby");
  return <h1>{t("title")}</h1>;
}

// Client Component
"use client";
import { useTranslations } from "next-intl";
const t = useTranslations("arena");
```

- Never use `setRequestLocale` or `requestLocale` (deprecated). Server Components get the locale from `next/root-params` automatically; call `getLocale()` when you need its value.
- Route handlers and server actions cannot read root params: pass the locale explicitly, e.g. `getTranslations({ locale, namespace })`.
- **Metadata** must be translated too — use `generateMetadata` with `getTranslations(namespace)`, not a static `metadata` export with English text.
- Navigation: import `Link`/`redirect`/`useRouter` from `@/i18n/navigation`, never from `next/link` / `next/navigation` (they drop the locale).

## 4. Formatting

Use the formatter, never `toLocaleString()` or manual formatting:

```tsx
const format = useFormatter(); // or await getFormatter() on the server
format.number(1234.5, { maximumFractionDigits: 1 });
format.dateTime(date, { dateStyle: "medium" });
format.relativeTime(date);
```

## 5. What is NOT translated

- LLM-generated narrative text (`src/lib/ai.ts`). It is currently generated in English only; localizing it means passing the active locale into the prompt, not translating via message files.
- Tribute/arena names entered by users, log/debug strings, DB enum values.

## 6. Typed keys (v4)

next-intl v4 types keys through `AppConfig` module augmentation:

```ts
// src/types/global.d.ts
import type { routing } from "@/i18n/routing";
import type messages from "@/messages/en.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
```

The old v3 `declare global { interface IntlMessages … }` form has **no effect** in v4 — if you see it, replace it with the above.

## 7. Adding a locale

1. Add it to `routing.locales`.
2. Add `src/messages/<locale>.json` with every key from `en.json`.
3. RTL locales: set `dir` on `<html>` in `[locale]/layout.tsx` and use logical Tailwind utilities (`ms-*`, `pe-*`, `start-*`) instead of `ml-*`/`right-*`.

## 8. Checklist

- [ ] No hardcoded user-facing strings (JSX, `aria-*`, `alt`, metadata, toasts, errors)
- [ ] New keys exist in both `en.json` and `es.json`
- [ ] Plurals/interpolation use ICU, not concatenation
- [ ] Links/redirects come from `@/i18n/navigation`
- [ ] Dates/numbers go through `useFormatter` / `getFormatter`
