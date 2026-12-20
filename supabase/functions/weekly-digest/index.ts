import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

// All three come from the function's own secrets (supabase secrets set …).
// The service role key bypasses row level security: it exists only here, on
// the server, and must never be given to the browser or a VITE_ variable.
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const SUPABASE_URL   = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
// A shared secret the cron job sends in `x-digest-secret`. Without it anyone
// who found the function's URL could make it email every subscriber, as often
// as they liked. Unset means the function refuses to run at all.
const DIGEST_SECRET  = Deno.env.get('DIGEST_SECRET') ?? ''

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!DIGEST_SECRET || !RESEND_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    console.error('weekly-digest: not configured')
    return json({ error: 'not_configured' }, 503)
  }
  if (!sameSecret(req.headers.get('x-digest-secret') ?? '', DIGEST_SECRET)) {
    return json({ error: 'unauthorized' }, 401)
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)

  // Get all users who have opted in to email reminders and have an email
  const { data: users, error } = await supabase
    .from('maintenance_data')
    .select('user_id, items')
    .not('items->emailReminders', 'is', null)

  if (error) {
    console.error('weekly-digest: query failed:', error.message)
    return json({ error: 'internal_error' }, 500)
  }

  let sent = 0
  for (const row of users || []) {
    const payload = row.items
    if (!payload?.emailReminders?.enabled) continue
    const email = payload.emailReminders.email
    if (typeof email !== 'string' || email.length > 254 || !EMAIL_RE.test(email)) continue

    const garage = Array.isArray(payload.garage) ? payload.garage : []
    const allOverdue: string[] = []

    for (const car of garage) {
      const carName = car?.carInfo ? `${car.carInfo.make} ${car.carInfo.model}` : 'Автомобил'
      const odo     = Number(car?.odo) || 0
      const now     = new Date()

      for (const item of (Array.isArray(car?.maintenance) ? car.maintenance : [])) {
        if (!item || item.replaced) continue
        let overdue = false

        if (item.intervalYr && item.lastDate) {
          const last    = new Date(item.lastDate)
          const nextYr  = new Date(last)
          nextYr.setFullYear(nextYr.getFullYear() + item.intervalYr)
          if (nextYr < now) overdue = true
        } else if (item.intervalYr && !item.lastDate) {
          overdue = true
        }

        if (item.intervalKm && item.lastKm != null && odo > 0) {
          if (odo - item.lastKm >= item.intervalKm) overdue = true
        }

        if (overdue && allOverdue.length < 100) allOverdue.push(`• ${String(carName).slice(0, 80)}: ${String(item.name ?? '').slice(0, 120)}`)
      }
    }

    if (allOverdue.length === 0) continue

    const body = `Здравей!\n\nИмаш ${allOverdue.length} просрочени позиции за обслужване:\n\n${allOverdue.join('\n')}\n\nОтвори сервизната книжка и запиши кога е направено.\n\n— Сервизна книжка`

    const mail = await fetch('https://api.resend.com/emails', {
      method:  'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from:    'Сервизна книжка <onboarding@resend.dev>',
        to:      [email],
        subject: `(${allOverdue.length}) Просрочена поддръжка — Сервизна книжка`,
        text:    body,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (mail?.ok) sent++
  }

  return json({ sent }, 200)
})
