---
name: responsive-design
description: >-
  Use when building or reviewing any UI component, page layout, or visual
  feature. Mobile-first Tailwind CSS v4 layout rules: breakpoints vs container
  queries, fluid type, touch targets, safe areas. Activate for layout,
  breakpoints, responsive, mobile, tablet, or grid work.
---

# Responsive Design (Tailwind CSS v4)

Targets: mobile web first, desktop, future PWA. Pair with `accessibility` (target sizes, contrast) and `web-performance` (images, CLS).

## 1. Mobile-first

Unprefixed classes are the mobile style; breakpoint prefixes only scale *up*.

```tsx
// ❌ desktop-first overrides
<div className="flex-row sm:flex-col">
// ✅
<div className="flex flex-col md:flex-row">
```

Default breakpoints: `sm` 40rem · `md` 48rem · `lg` 64rem · `xl` 80rem · `2xl` 96rem. Add or change them in `src/app/globals.css` with `@theme { --breakpoint-*: ... }`, never in a JS config.

## 2. Page layout vs components

- **Page-level layout** → viewport breakpoints (`md:`, `lg:`).
- **Reusable components** (cards, panels, event feeds) → container queries, so they adapt to wherever they're placed. v4 has them built in:

```tsx
<div className="@container">
  <div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @3xl:grid-cols-3">…</div>
</div>
```

- Auto-fit grids without breakpoints: `grid-cols-[repeat(auto-fit,minmax(min(18rem,100%),1fr))]`.
- Layout is `flex` (one axis) or `grid` (two axes). No floats, no absolute-positioned layout hacks.

## 3. Fluid typography

Avoid stacking `text-sm md:text-base lg:text-lg` for headings. Define fluid tokens once in `globals.css` and use them as utilities:

```css
@theme {
  --text-display: clamp(2rem, 1.2rem + 4vw, 4rem);
  --text-heading: clamp(1.5rem, 1.1rem + 2vw, 2.5rem);
}
```

```tsx
<h1 className="text-display">…</h1>
```

Always include a `rem` component in `clamp()` so text still scales with browser zoom.

## 4. Touch & pointer

- Interactive targets: **≥ 44×44px** on touch layouts (WCAG 2.2 minimum is 24×24; 44 is our bar). Use padding or `min-h-11 min-w-11`, not a bigger icon.
- Don't rely on hover to reveal actions; gate hover-only polish with `hover:` (v4 only applies it on hover-capable devices) and keep a visible tap path.

## 5. Spacing & units

- Stay on the spacing scale (`p-3`, `gap-4`). Arbitrary values (`p-[13px]`) need a comment.
- Size text and boxes in `rem` classes, never in pixels (`text-[10px]`, `max-w-[120px]`): `globals.css` grows the root font size on large screens, about 18px at 1080p and 22px at 1440p, and pixel sizes stay behind. `text-xs` is the smallest text.
- Use `dvh`/`svh` (`min-h-dvh`) instead of `h-screen` for full-height mobile views.

## 6. Safe areas (iOS / PWA)

Edge-anchored UI (fixed nav, bottom sheets, FABs) must pad for insets:

```tsx
<footer className="fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)]">…</footer>
```

Requires `viewport-fit=cover` in the root layout's `viewport` export.

## 7. Checklist

- [ ] Checked at 375px, 768px, 1280px, 1920px, 2560px — no horizontal scroll
- [ ] Reusable components use container queries, pages use breakpoints
- [ ] Touch targets ≥ 44px, no hover-only actions
- [ ] Full-height views use `dvh`; fixed edges respect safe areas
