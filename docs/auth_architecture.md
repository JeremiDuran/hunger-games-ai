# Hunger Games AI: Authentication & Sessions

> **Last Updated**: 2026-12-24
> **Related Documents**: [`routes_and_ux_flow.md`](./routes_and_ux_flow.md), [`database_schema.md`](./database_schema.md)

Guests and members use the same Supabase Auth, the same tables and the same foreign keys. A guest who registers keeps
their user id and therefore all their games.

| Visitor | How | What they get |
|---|---|---|
| New visitor | No account | Landing page, setup, login, privacy policy |
| Guest | `signInAnonymously()`, `is_anonymous: true` | One active game at a time, profile page with export and deletion |
| Member | Email and password | Archives, presets, more games |

## 1. All authentication runs on the server

The browser never talks to Supabase and holds no Supabase key. Forms call the Server Actions in
`src/lib/auth/actions.ts`, which validate the input with `src/lib/schemas/auth.ts`.

| Client | File | Used for |
|---|---|---|
| `createClient()` | `src/lib/supabase/server.ts` | Reading data as the visitor, under Row Level Security. Uses the publishable key and the visitor's token |
| `createAuthClient()` | `src/lib/supabase/server.ts` | Everything about the session. Returns only `.auth`. Uses the secret key, so that the visitor's IP address can be passed on for Supabase's rate limits |
| `createDetachedAuthClient()` | `src/lib/supabase/server.ts` | Checking a password without touching the session |
| `createAdminClient()` | `src/lib/supabase/admin.ts` | Writes through database functions. Bypasses Row Level Security |

Both are built in `src/lib/supabase/session.ts`, which the proxy uses too.

Every request to Supabase Auth comes from the server, so without more information all visitors share one rate limit. Two
settings make it count per visitor, and both are needed:

1. `CLIENT_IP_HEADER`: the name of the header in which the hosting platform writes the visitor's address, such as
   `x-forwarded-for`. The app takes the last address in it. Leave it empty when no platform sets such a header, because
   visitors could then write any address themselves.
2. **IP address forwarding** in the Supabase project (Authentication → Rate Limits).

## 2. Sessions

- The session cookie is `HttpOnly`, `Secure` in production and `SameSite=Lax`. In production it is called
  `__Host-session`, a prefix that no other subdomain can set. The browser forgets it after 30 days
  without a visit (`src/lib/supabase/cookies.ts`).
- `src/lib/supabase/proxy.ts` renews the session on every page request. Responses that renew it are never cached.
- When Supabase answers "too many requests" (429), the session in the browser is kept, and `verifySession()` reports
  `isUnknown`. Guests would otherwise lose their games. Never start a new session while it is unknown.
- Sessions of members that were not used for 30 days are also deleted in the database (`purge_expired_sessions()`).
- Authorization always uses `getUser()`, which asks Supabase. `getSession()` only reads the cookie, so never trust it.
- Every page is rendered per request, because the root layout reads the visitor (`getViewer()`).

## 3. Route protection

| Paths | Rule |
|---|---|
| `/archives`, `/presets` | Members only. Others go to `/login?next=…` |
| `/profile` | Any session, guests included |
| `/login` | Members go on to `next` or the lobby |
| `/` | Members go to the lobby, guests to their game or the setup |

The proxy only decides where visitors go. Pages, Server Actions and route handlers check the user again, and the database
checks ownership with Row Level Security.

`next` always passes through `parseNextPath()` (`src/lib/auth/next-path.ts`), which accepts only paths of this app.
Absolute addresses are built from `SITE_URL`, never from request headers.

## 4. Flows

- **Registration**: a guest is upgraded with `updateUser()`, a new visitor uses `signUp()`. The answer is the same when
  the address already has an account, and never comes sooner than after 1.5 seconds, because Supabase needs less time
  for some addresses. The address counts only after the link in the email was opened. Until then a guest sees the address
  they typed (`user_metadata.requested_email`).
- **Forgotten password**: the answer never tells whether the account exists. The link opens `/profile`, where a new
  password can be set without the old one for 15 minutes.
- **Email links** use PKCE, so they work only in the browser that asked for them. `/api/auth/callback` exchanges the code.
- **Password change**: the app checks the current password itself, because Supabase accepts a change without it. Other
  devices are signed out.
- **Sign-out**: ends the session of this device and clears the setup drafts in the browser.
- **Export and deletion**: `GET /api/account/export` streams all data of the user as JSON, with their sign-ins and usage
  records, up to 10 times a day. Deletion asks members for
  their password and removes the user with everything that belongs to them.

Passwords need at least 12 characters and at most 72 bytes, the limit of bcrypt. There are no rules about kinds of
characters.

## 5. Not there yet

- Multi-factor authentication, and CAPTCHA for sign-ups and guests. Before turning on CAPTCHA in Supabase, send a token
  from the forms and verify it on the server.
- Google sign-in. It would use `linkIdentity()` for guests, `signInWithOAuth()` for others, and the same callback route.
