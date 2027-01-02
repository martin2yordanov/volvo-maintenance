# Сервизна книжка (volvo-maintenance) — Claude Code notes

## How to answer the owner

Always in Bulgarian, and briefly.

## Stack

- Vite + React 18 SPA, plain JavaScript. Hosted on Vercel: https://volvo-v70.vercel.app
- Sign-in: Clerk (`@clerk/react` 6). Keep the major current: Clerk
  instances created since 12 November 2026 refuse sign-ins from an older ClerkJS.
- **Data lives in the browser** (`localStorage`, key `vm_data_<user id>`) and is
  mirrored to the Clerk user's `unsafeMetadata` while it fits Clerk's ~8 KB cap.
  There is no database behind the app.
- One server route: `api/generate.js` (asks Groq for a maintenance schedule,
  with the server's `GROQ_API_KEY`).
- **Supabase is legacy.** `supabase_schema.sql`, `supabase/migrations/` and the
  `weekly-digest` edge function describe an earlier version; the web app does
  not talk to Supabase, and the project there is empty (checked 23.12.2026).
  The „Напомняния“ switch is gone because nothing sent the emails; the stored
  `emailReminders` value is still carried along.

## Structure

- `src/App.jsx` — state, persistence, screens. `src/components/` — the screens.
- `src/lib/data.js` — default schedule and `calcNextDue` (when an item is due).
- `src/lib/sanitize.js` — repairs everything that comes from outside the page:
  storage, an imported file, a share link, the AI's reply.
- `src/lib/garage.js` — the list of cars: add, replace, remove, reset, backup.
- `src/lib/expenses.js` — past expenses of the built-in car, and formatting.
- `public/privacy.html`, `terms.html`, `delete-account.html` — plain pages, no
  build step; `cleanUrls` serves them without `.html`.
- `public/about.html` + `public/landing/` — the page to show people: press a part of the
  car and it is ticked in the list. Plain JS, no build step; Rubik is served from there.
- `api/generate.js` — self-contained on purpose (no imports from the repo).
- `supabase/migrations/` — numbered SQL, applied by hand, never from a build.

## Run and check

```
npm install
npm run dev        # UI; /api needs `vercel dev` and .env.local (see .env.example)
npm run check      # lint + unit tests + build — must pass before main
npm run licenses   # regenerate THIRD-PARTY-NOTICES.md after a dependency change
```

`package.json` has no `"type": "module"`, so config files that use `import`
are `.mjs`. There is no CI (GitHub Actions is not used on this account);
`npm run check` locally is the gate.

## Git workflow

**Push to `main`; Vercel deploys `main` automatically.** Work on `main` or on a
short-lived branch merged right after `npm run check` passes. Never leave work
on a branch. No force-push, no history rewrite.

## Paid services

**The owner does not pay for any service, GitHub above all.** Never propose, set
up or depend on anything that costs money: no paid plans or upgrades, no billing
changes, no GitHub Actions minutes, no paid APIs or hosting tiers. Choose the
free option; if there is none, say so plainly instead of suggesting a purchase.

## Rules that cost something to learn

- **This repository is public.** No key, token, connection string or personal
  detail in code, tests, docs or commits. `.env*` is git-ignored except
  `.env.example`. `GROQ_API_KEY` and any Supabase service role key are
  server-only: never a `VITE_` prefix, never in `src/`.
- **`/api/generate` answers only a signed-in user.** It was open to anyone, so
  any script could spend the AI key. The Clerk session token is verified with
  Node's `crypto` against the instance's public keys; the instance is read out
  of the publishable key, so no extra secret is needed. The algorithm is fixed
  to RS256 and never taken from the token. `apiGenerate.test.js` pins it.
- **What goes into the prompt is checked, and what comes back is rebuilt.** A
  name pattern cannot tell a model from a short instruction, so the reply is
  reconstructed field by field (`sanitizeGenerated`) — that is the real bound.
- **Stored, imported and shared data is repaired, never trusted.** A row with a
  number where a date string belongs threw inside `calcNextDue` during render;
  the state had already been saved, so the app could not be opened again.
- **An import must save what it imported.** `updateItems()` followed by
  `updateOdo()` scheduled two saves through one debounce timer and the second
  carried the *old* items: a file with a mileage showed the new rows and
  stored the old ones.
- **`calcNextDue` treats a missing mileage as missing.** `odo !== null` let
  `undefined` through on a share link, the score became `NaN` and an overdue
  item read as „Добро“.
- **A share link is public input.** It is `#share=<base64 JSON>` that anyone can
  write; only the four fields the share screen draws survive `sanitizeShare`.
- **Nothing waits on Clerk or the network without a deadline.**
- **CSP is report-only** (`vercel.json`). It lists Clerk's development domain and
  the statistics host; a production Clerk instance must be added before
  enforcing. Nothing else is loaded from outside: no fonts from other hosts, no makers' logos.
- **A save writes to the car in `activeCarIdRef`, never to an id from a closure.**
  Adding a second car saved it under the *first* car's id, because the state had
  not re-rendered yet, and the first car's data was gone. Before another car takes
  the screen `settleActiveCar()` also cancels the waiting save, or the old rows
  land under the new id.
- **The built-in schedule and expenses belong to one car** (`isBuiltInCar`). They
  used to show for every car and every new account.
- **Whoever changes what leaves the browser changes `public/privacy.html` in the
  same commit.** The first screen's text is in both `index.html` and `Intro.jsx`;
  `publicPages.test.js` compares them.
