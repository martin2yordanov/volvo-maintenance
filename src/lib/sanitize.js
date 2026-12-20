// Everything that reaches the screen from outside this running page — the
// browser's storage, an imported file, a share link, the AI — passes through
// here first. The screens read fields like `item.name` and `item.lastDate`
// directly; a value of the wrong type there throws during render, and because
// the state is saved at once, one bad import used to leave an account that
// could not be opened again.
import { CAT_ORDER } from './data'

export const MAX_ITEMS = 300
export const MAX_LOG = 2000
export const MAX_CARS = 20
const OTHER_CAT = CAT_ORDER[CAT_ORDER.length - 3] // „Филтри и течности“ — the catch-all

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)

export function text(v, max = 500) {
  if (typeof v === 'number' && Number.isFinite(v)) return String(v)
  if (typeof v !== 'string') return ''
  return v.slice(0, max)
}

export function numOrNull(v, { min = 0, max = 1e9, integer = false } = {}) {
  if (typeof v !== 'number' && (typeof v !== 'string' || v.trim() === '')) return null
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n < min || n > max) return null
  return integer ? Math.round(n) : n
}

// "YYYY-MM" or "YYYY-MM-DD", a real month and day; anything else is no date.
export function dateOrNull(v) {
  if (typeof v !== 'string') return null
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v.trim())
  if (!m) return null
  const y = +m[1], mo = +m[2], d = m[3] ? +m[3] : 1
  if (y < 1950 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null
  return v.trim()
}

export function sanitizeItem(raw, fallbackId) {
  if (!isObj(raw)) return null
  const name = text(raw.name, 200).trim()
  if (!name) return null
  const id = (typeof raw.id === 'number' && Number.isFinite(raw.id)) || (typeof raw.id === 'string' && raw.id)
    ? raw.id
    : fallbackId
  const out = {
    ...raw,
    id,
    name,
    cat: CAT_ORDER.includes(raw.cat) ? raw.cat : OTHER_CAT,
    note: text(raw.note, 1000),
    importance: numOrNull(raw.importance, { min: 1, max: 10, integer: true }) ?? 5,
    intervalKm: numOrNull(raw.intervalKm, { min: 1, max: 2_000_000, integer: true }),
    intervalYr: numOrNull(raw.intervalYr, { min: 0.01, max: 100 }),
    lastDate: dateOrNull(raw.lastDate),
    lastKm: numOrNull(raw.lastKm, { min: 0, max: 5_000_000, integer: true }),
    replaced: raw.replaced === true,
  }
  return out
}

export function sanitizeItems(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  let next = 1
  for (const r of raw) {
    if (out.length >= MAX_ITEMS) break
    while (seen.has(next)) next++
    const it = sanitizeItem(r, next)
    if (!it) continue
    if (seen.has(it.id)) { // two rows with one id share a React key and an edit target
      while (seen.has(next)) next++
      it.id = next
    }
    seen.add(it.id)
    out.push(it)
  }
  return out
}

function objects(raw, max) {
  return Array.isArray(raw) ? raw.filter(isObj).slice(0, max) : []
}

function withIds(list) {
  const seen = new Set()
  return list.map((e, i) => {
    let id = (typeof e.id === 'number' && Number.isFinite(e.id)) || (typeof e.id === 'string' && e.id) ? e.id : `r${i + 1}`
    while (seen.has(id)) id = `${id}_`
    seen.add(id)
    return { ...e, id }
  })
}

export function sanitizeServiceLog(raw) {
  return withIds(objects(raw, MAX_LOG)).map(e => ({
    ...e,
    date: dateOrNull(e.date) || '',
    title: text(e.title, 200),
    description: text(e.description, 2000),
    parts: text(e.parts, 2000),
    mechanic: text(e.mechanic, 200),
    km: numOrNull(e.km, { min: 0, max: 5_000_000, integer: true }),
    costBgn: numOrNull(e.costBgn, { min: 0, max: 10_000_000 }),
  }))
}

export function sanitizeCarInfo(raw) {
  if (!isObj(raw)) return null
  const make = text(raw.make, 60).trim()
  const model = text(raw.model, 60).trim()
  if (!make && !model) return null
  return { make, model, year: numOrNull(raw.year, { min: 1900, max: 2100, integer: true }) }
}

export function sanitizeOdo(raw) {
  return numOrNull(raw, { min: 0, max: 5_000_000, integer: true })
}

// A share link is read by someone who is not signed in, from a URL anyone can
// write. Only the four fields the share screen draws survive.
export function sanitizeShare(raw) {
  if (!isObj(raw)) return null
  return {
    carInfo: sanitizeCarInfo(raw.carInfo),
    odo: sanitizeOdo(raw.odo),
    maintenance: sanitizeItems(raw.maintenance),
    serviceLog: sanitizeServiceLog(raw.serviceLog),
  }
}

export function decodeShareHash(hash) {
  const m = /share=([^&]+)/.exec(hash || '')
  if (!m || m[1].length > 400_000) return null
  try {
    const bytes = Uint8Array.from(atob(decodeURIComponent(m[1])), c => c.charCodeAt(0))
    return sanitizeShare(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  } catch {
    return null
  }
}

export function sanitizeCar(raw, fallbackId) {
  if (!isObj(raw)) return null
  const id = (typeof raw.id === 'number' && Number.isFinite(raw.id)) || (typeof raw.id === 'string' && raw.id) ? raw.id : fallbackId
  return {
    ...raw,
    id,
    carInfo: sanitizeCarInfo(raw.carInfo),
    maintenance: sanitizeItems(raw.maintenance),
    expenses: withIds(objects(raw.expenses, MAX_LOG)),
    serviceLog: sanitizeServiceLog(raw.serviceLog),
    documents: withIds(objects(raw.documents, MAX_LOG)),
    odo: sanitizeOdo(raw.odo),
  }
}

// The stored payload (v2 "garage" shape). Returns null when there is nothing
// usable, so the caller falls back to its own default.
export function sanitizePayload(raw) {
  if (!isObj(raw) || raw.version !== 2 || !Array.isArray(raw.garage)) return null
  const garage = []
  const seen = new Set()
  for (const c of raw.garage.slice(0, MAX_CARS)) {
    const car = sanitizeCar(c, garage.length + 1)
    if (!car || seen.has(car.id)) continue
    seen.add(car.id)
    garage.push(car)
  }
  if (garage.length === 0) return null
  const er = isObj(raw.emailReminders) ? raw.emailReminders : {}
  return {
    version: 2,
    garage,
    activeCarId: seen.has(raw.activeCarId) ? raw.activeCarId : garage[0].id,
    emailReminders: { enabled: er.enabled === true, email: text(er.email, 254) },
  }
}

// An import file: either a bare array of items or { items, odo }.
export function parseImport(fileText) {
  const d = JSON.parse(fileText)
  const arr = Array.isArray(d) ? d : (isObj(d) ? d.items : null)
  return { items: sanitizeItems(arr), odo: isObj(d) ? sanitizeOdo(d.odo) : null }
}
