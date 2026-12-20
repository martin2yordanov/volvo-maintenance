# Security audit summary — volvo-maintenance

Date: 2026-12-20. Scope: the repository at this commit, the built bundle, the public
responses of the production site. No secrets were read; nothing was run against Supabase.

| # | Category | Result |
|---|---|---|
| 1 | Secrets exposure | Tracked files and all 55 commits scanned for key patterns: 0 hits; no env or key file ever tracked. Bundle holds no server key. |
| 2 | Authentication | **Fixed:** `/api/generate` was open to anyone; it now requires a verified Clerk session (RS256, issuer, expiry, origin). |
| 3 | Authorization | No server-side user data. Data is per browser and per Clerk user. |
| 4 | Input validation | **Fixed:** make/model pattern and 30-character cap, year range, 2 KB body cap. Client repairs stored, imported and shared data. |
| 5 | Injection | Prompt input restricted; the AI reply is rebuilt field by field. No `dangerouslySetInnerHTML`. Logo URL slug limited to a-z0-9. |
| 6 | Error leakage | API answers generic messages; upstream bodies are no longer logged. **Fixed** in the edge function (returned the database error). |
| 7 | Rate limiting | **Added:** 6 generations per 10 minutes per user, in memory (best effort). |
| 8 | CORS | The API sends no CORS headers: same-origin only. |
| 9 | Security headers | **Added:** HSTS, nosniff, frame DENY, Referrer-Policy, Permissions-Policy, COOP. |
| 10 | CSP | **Added as Report-Only.** |
| 11 | SSRF | The only server-side fetch targets are Groq and the Clerk key set; the Clerk host comes from server configuration and is pattern-checked. |
| 12 | Database / RLS | `maintenance_data`: RLS on, per-user policies. `car_shares`: RLS on but **two open policies** (public select of all rows, insert for anyone). Migration 001 removes them — **not applied**, owner action. |
| 13 | Service role key | Only in the edge function's own environment (`Deno.env`); not in `src/`, not in the bundle, no `VITE_` name. |
| 14 | Edge function | **Fixed in code:** `weekly-digest` ran for any caller; now needs `DIGEST_SECRET` and fails closed. Needs redeploy — owner action. |
| 15 | Privacy / legal | No privacy policy, no account deletion — open. Third-party requests: Google Fonts, cdn.simpleicons.org, Clerk. |
| 16 | Logging / monitoring | Function log only; no error tracking — open. |
| 17 | Dependencies | `npm audit --omit=dev`: 0. Dev-only findings (vite, vitest) need a major upgrade — open. |
