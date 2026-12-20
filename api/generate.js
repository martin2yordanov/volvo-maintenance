// POST /api/generate — asks the AI for a maintenance schedule for one car.
//
// This file is deliberately self-contained (no imports from elsewhere in the
// repository): Vercel deploys each file under api/ on its own, and a helper
// that fails to resolve takes the route down in production only. The helpers
// are exported by name so the unit tests can reach them; Vercel only uses the
// default export.
//
// The route spends the owner's AI key, so it answers only a signed-in user:
// the Clerk session token is verified against the instance's public keys.
// The instance is derived from the publishable key, which is public by design,
// so no extra secret is needed for this.
import crypto from 'node:crypto'

export const CATEGORIES = [
  'Двигател', 'Охлаждане', 'Трансмисия', 'Спирачна система',
  'Окачване', 'Филтри и течности', 'Електрика', 'Гуми и колела',
]

export const MAX_ITEMS = 30
const MAX_BODY_BYTES = 2_000
const GROQ_DEADLINE_MS = 45_000
const JWKS_DEADLINE_MS = 5_000
const JWKS_TTL_MS = 60 * 60 * 1000

// ─── Input ───────────────────────────────────────────────────────────────────

// Letters and digits of any script, spaces and the few marks a make or model
// carries, 30 characters at most. Everything else is refused, not stripped:
// these two strings go into the prompt. A pattern cannot tell a model name from
// a short instruction written in plain words, so this is not the whole defence
// — the reply is rebuilt field by field below, and that is what bounds what a
// crafted name can get back.
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} .\-/+]{0,29}$/u

export function validateInput(body, now = new Date()) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'make, model and year are required' }
  }
  const make = typeof body.make === 'string' ? body.make.trim() : ''
  const model = typeof body.model === 'string' ? body.model.trim() : ''
  const year = typeof body.year === 'number' ? body.year : Number.parseInt(body.year, 10)
  if (!make || !model || !Number.isFinite(year)) {
    return { ok: false, error: 'make, model and year are required' }
  }
  if (!NAME_RE.test(make) || !NAME_RE.test(model)) {
    return { ok: false, error: 'make and model may contain letters, digits, spaces and . - / + (up to 30 characters)' }
  }
  if (!Number.isInteger(year) || year < 1950 || year > now.getFullYear() + 1) {
    return { ok: false, error: 'year is out of range' }
  }
  return { ok: true, value: { make, model, year } }
}

// ─── Output ──────────────────────────────────────────────────────────────────

function cleanText(v, max) {
  if (typeof v !== 'string') return ''
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)
}

function positiveOrNull(v, max, integer) {
  if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return null
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n <= 0) return null
  const capped = Math.min(n, max)
  return integer ? Math.round(capped) : Math.round(capped * 100) / 100
}

// What the model returns is text from a third party. It is rebuilt field by
// field, so nothing but the fields the app knows reaches the browser, and a
// reply of the wrong shape cannot break the table that renders it.
export function sanitizeGenerated(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const it of raw) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) continue
    const name = cleanText(it.name, 120)
    if (!name || !CATEGORIES.includes(it.cat)) continue
    const importance = Number.isFinite(Number(it.importance))
      ? Math.min(10, Math.max(1, Math.round(Number(it.importance))))
      : 5
    out.push({
      id: out.length + 1,
      importance,
      cat: it.cat,
      name,
      note: cleanText(it.note, 400),
      intervalKm: positiveOrNull(it.intervalKm, 1_000_000, true),
      intervalYr: positiveOrNull(it.intervalYr, 50, false),
      lastDate: null,
      lastKm: null,
      replaced: false,
    })
    if (out.length >= MAX_ITEMS) break
  }
  return out
}

export function parseModelReply(text) {
  if (typeof text !== 'string') return null
  const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    return null
  }
}

// ─── Who is asking ───────────────────────────────────────────────────────────

const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

// A publishable key is `pk_(test|live)_` + base64("<frontend api host>$").
export function frontendApiHost(publishableKey) {
  if (typeof publishableKey !== 'string') return null
  const m = publishableKey.match(/^pk_(?:test|live)_(.+)$/)
  if (!m) return null
  const decoded = Buffer.from(m[1], 'base64').toString('utf8')
  if (!decoded.endsWith('$')) return null
  const host = decoded.slice(0, -1).toLowerCase()
  return HOST_RE.test(host) ? host : null
}

// The origins a session token may have been issued to: the site this request
// arrived on, plus any named in CLERK_AUTHORIZED_PARTIES.
export function allowedOrigins(headers = {}, env = process.env) {
  const out = new Set()
  const raw = headers['x-forwarded-host'] || headers.host
  const host = typeof raw === 'string' ? raw.split(',')[0].trim().toLowerCase() : ''
  if (/^[a-z0-9.-]+(?::\d+)?$/.test(host)) {
    out.add(`https://${host}`)
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) out.add(`http://${host}`)
  }
  for (const p of String(env.CLERK_AUTHORIZED_PARTIES || '').split(',')) {
    const v = p.trim()
    if (v) out.add(v)
  }
  return [...out]
}

function b64urlJson(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
}

// Verifies a Clerk session token (RS256) against a set of public keys.
// Returns the claims, or null for anything that is not a valid, current token
// issued by this instance to one of the allowed origins.
export function verifySessionToken(token, { keys, issuer, origins, nowMs = Date.now() }) {
  if (typeof token !== 'string' || token.length > 8_192) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  let header, claims
  try {
    header = b64urlJson(parts[0])
    claims = b64urlJson(parts[1])
  } catch {
    return null
  }
  // The algorithm is fixed here, never taken from the token.
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string') return null
  const jwk = (keys || []).find(k => k && k.kid === header.kid && k.kty === 'RSA')
  if (!jwk) return null
  let valid = false
  try {
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' })
    valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`),
      key,
      Buffer.from(parts[2], 'base64url'),
    )
  } catch {
    return null
  }
  if (!valid || !claims || typeof claims !== 'object') return null
  const now = Math.floor(nowMs / 1000)
  const skew = 10
  if (typeof claims.exp !== 'number' || claims.exp + skew < now) return null
  if (typeof claims.nbf === 'number' && claims.nbf - skew > now) return null
  if (claims.iss !== issuer) return null
  if (typeof claims.sub !== 'string' || !claims.sub) return null
  if (claims.azp !== undefined && !(origins || []).includes(claims.azp)) return null
  return claims
}

let jwksCache = { host: null, keys: null, at: 0 }

async function loadKeys(host, { force = false } = {}) {
  const fresh = jwksCache.host === host && jwksCache.keys && Date.now() - jwksCache.at < JWKS_TTL_MS
  if (fresh && !force) return jwksCache.keys
  const res = await fetch(`https://${host}/.well-known/jwks.json`, {
    signal: AbortSignal.timeout(JWKS_DEADLINE_MS),
    redirect: 'error',
  })
  if (!res.ok) throw new Error(`jwks ${res.status}`)
  const body = await res.json()
  const keys = Array.isArray(body?.keys) ? body.keys : []
  jwksCache = { host, keys, at: Date.now() }
  return keys
}

async function authenticate(req, host) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers?.authorization || ''))
  if (!m) return null
  const opts = { issuer: `https://${host}`, origins: allowedOrigins(req.headers) }
  const cached = jwksCache.host === host && jwksCache.keys
  let claims = verifySessionToken(m[1], { ...opts, keys: await loadKeys(host) })
  // An unknown key id may be a rotated key: look once more before refusing,
  // but only if the first look used the cache.
  if (!claims && cached) claims = verifySessionToken(m[1], { ...opts, keys: await loadKeys(host, { force: true }) })
  return claims
}

// ─── A brake, not a wall ─────────────────────────────────────────────────────
// Memory of one warm function instance: it slows a loop, it does not count
// across instances. A durable limit needs a store.
export function createRateLimiter({ limit, windowMs, now = Date.now, maxKeys = 5_000 }) {
  const hits = new Map()
  return function take(key) {
    const t = now()
    const fresh = (hits.get(key) || []).filter(x => t - x < windowMs)
    if (fresh.length >= limit) {
      hits.set(key, fresh)
      return { ok: false, retryAfter: Math.max(1, Math.ceil((fresh[0] + windowMs - t) / 1000)) }
    }
    fresh.push(t)
    if (hits.size >= maxKeys && !hits.has(key)) hits.delete(hits.keys().next().value)
    hits.set(key, fresh)
    return { ok: true }
  }
}

const perUser = createRateLimiter({ limit: 6, windowMs: 10 * 60 * 1000 })

export function buildPrompt({ make, model, year }) {
  return `You are an expert automotive mechanic. Generate a maintenance schedule for a ${year} ${make} ${model}.

Return ONLY a raw JSON array — no markdown, no code fences, no explanation.

Each item must follow this exact schema:
{
  "id": <sequential integer starting at 1>,
  "importance": <integer 1-10>,
  "cat": <one of: ${CATEGORIES.map(c => `"${c}"`).join(', ')}>,
  "name": <Bulgarian string — short name of the maintenance task>,
  "note": <Bulgarian string — specific tips, part numbers, known failure points for THIS exact car>,
  "intervalKm": <integer km interval or null>,
  "intervalYr": <number of years interval or null>,
  "lastDate": null,
  "lastKm": null,
  "replaced": false
}

Rules:
- Generate 15 to 20 items
- Sort by importance descending
- All "name" and "note" values must be in Bulgarian
- Include model-specific known failure points and weaknesses in the "note" field
- At least one item must have intervalKm and at least one must have intervalYr
- Do not include any item outside the provided "cat" values
- Output nothing except the JSON array`
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const host = frontendApiHost(process.env.VITE_CLERK_PUBLISHABLE_KEY || process.env.CLERK_PUBLISHABLE_KEY)
  if (!host || !process.env.GROQ_API_KEY) {
    console.error('generate: not configured (publishable key or GROQ_API_KEY missing)')
    return res.status(503).json({ error: 'Service is not configured' })
  }

  let claims
  try {
    claims = await authenticate(req, host)
  } catch (err) {
    console.error('generate: could not load sign-in keys:', err?.message)
    return res.status(503).json({ error: 'Sign-in check is unavailable, try again' })
  }
  if (!claims) return res.status(401).json({ error: 'Sign in to generate a schedule' })

  let body = req.body
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) return res.status(413).json({ error: 'Request is too large' })
    try { body = JSON.parse(body) } catch { body = null }
  } else if (body && JSON.stringify(body).length > MAX_BODY_BYTES) {
    return res.status(413).json({ error: 'Request is too large' })
  }
  const input = validateInput(body)
  if (!input.ok) return res.status(400).json({ error: input.error })

  const slot = perUser(claims.sub)
  if (!slot.ok) {
    res.setHeader('Retry-After', String(slot.retryAfter))
    return res.status(429).json({ error: 'Too many requests, try again in a few minutes' })
  }

  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.3,
        max_tokens: 4096,
        messages: [{ role: 'user', content: buildPrompt(input.value) }],
      }),
      signal: AbortSignal.timeout(GROQ_DEADLINE_MS),
    })

    if (!groqRes.ok) {
      console.error('Groq error: status', groqRes.status)
      return res.status(502).json({ error: 'AI service error' })
    }

    const groqData = await groqRes.json()
    const parsed = parseModelReply(groqData?.choices?.[0]?.message?.content)
    if (parsed === null) {
      console.error('generate: the AI reply was not JSON')
      return res.status(502).json({ error: 'Invalid response from AI' })
    }

    const items = sanitizeGenerated(parsed)
    if (items.length === 0) return res.status(502).json({ error: 'Empty response from AI' })

    return res.status(200).json({ items })
  } catch (err) {
    console.error('generate error:', err?.name, err?.message)
    return res.status(500).json({ error: 'Internal server error' })
  }
}
