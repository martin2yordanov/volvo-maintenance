-- 001 — close what the first schema left open.
--
-- NOT APPLIED AUTOMATICALLY. Run it once by hand in the Supabase project's
-- SQL editor. It is safe to run twice.
--
-- The app no longer reads or writes Supabase from the browser (data lives in
-- the browser and in the Clerk account), so nothing in the app depends on the
-- two policies removed here.
--
-- 1. car_shares: "Public read active shares" let anyone holding the public
--    (anon) key list EVERY share row, not only the one whose token they were
--    given — a policy cannot tell "knows the token" from "asked for all rows".
--    "Authenticated insert" had `with check (true)` and no role, so anyone
--    could insert rows of any size. Share links are now encoded in the URL and
--    this table is unused. With row level security on and no policy left, only
--    the service role (server side) can reach it.
alter table if exists public.car_shares enable row level security;
drop policy if exists "Public read active shares" on public.car_shares;
drop policy if exists "Authenticated insert" on public.car_shares;

-- 2. maintenance_data: make sure row level security is on (it is in the
--    original schema; this is a no-op there) and that the update policy also
--    checks the new row, so a user cannot hand their row to another user id.
alter table if exists public.maintenance_data enable row level security;
do $$
begin
  if to_regclass('public.maintenance_data') is not null then
    drop policy if exists "Users can update own data" on public.maintenance_data;
    create policy "Users can update own data"
      on public.maintenance_data for update
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 3. The trigger function had no fixed search_path (Supabase's security
--    advisor flags this: a function resolves names through the caller's path).
create or replace function public.update_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
