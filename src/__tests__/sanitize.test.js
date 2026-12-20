import { describe, it, expect } from 'vitest'
import {
  sanitizeItem, sanitizeItems, sanitizePayload, sanitizeShare, decodeShareHash,
  parseImport, dateOrNull, numOrNull, MAX_ITEMS,
} from '../lib/sanitize'
import { calcNextDue, DEFAULTS, CAT_ORDER } from '../lib/data'

const encode = obj => encodeURIComponent(Buffer.from(JSON.stringify(obj), 'utf8').toString('base64'))

describe('sanitizeItem', () => {
  it('keeps a well-formed row as it is', () => {
    for (const d of DEFAULTS) expect(sanitizeItem(d, 99)).toEqual(d)
  })

  it('drops what is not a row and rows with no name', () => {
    for (const bad of [null, 5, 'x', [], {}, { name: '   ' }, { name: 7 === 7 ? null : '' }]) {
      expect(sanitizeItem(bad, 1)).toBeNull()
    }
  })

  it('repairs fields of the wrong type instead of passing them to the screen', () => {
    const it = sanitizeItem({
      name: 'Масло', cat: { evil: 1 }, note: ['x'], importance: 'много',
      intervalKm: '10000', intervalYr: -3, lastDate: 20250701, lastKm: 'abc', replaced: 'yes',
    }, 4)
    expect(it).toMatchObject({
      id: 4, name: 'Масло', note: '', importance: 5, intervalKm: 10000,
      intervalYr: null, lastDate: null, lastKm: null, replaced: false,
    })
    expect(CAT_ORDER).toContain(it.cat)
    // the calculation that used to throw on `lastDate.length`
    expect(() => calcNextDue(it, 120000)).not.toThrow()
  })

  it('accepts only real year-month dates', () => {
    expect(dateOrNull('2025-07')).toBe('2025-07')
    expect(dateOrNull('2025-07-15')).toBe('2025-07-15')
    for (const bad of ['2025-13', '07.2025', '2025', '', null, 202507, '2025-07-99']) {
      expect(dateOrNull(bad)).toBeNull()
    }
  })

  it('numOrNull refuses NaN, infinities and out-of-range values', () => {
    expect(numOrNull('12')).toBe(12)
    for (const bad of [NaN, Infinity, -1, 'x', {}, null, '']) expect(numOrNull(bad)).toBeNull()
  })
})

describe('sanitizeItems', () => {
  it('gives every row its own id, so two rows never share an edit target', () => {
    const out = sanitizeItems([{ id: 1, name: 'a' }, { id: 1, name: 'b' }, { name: 'c' }, { id: 'x', name: 'd' }])
    expect(new Set(out.map(i => i.id)).size).toBe(4)
  })

  it('caps the list and ignores a non-array', () => {
    expect(sanitizeItems(Array.from({ length: MAX_ITEMS + 50 }, (_, i) => ({ id: i, name: 'n' })))).toHaveLength(MAX_ITEMS)
    expect(sanitizeItems({ length: 3 })).toEqual([])
    expect(sanitizeItems('abc')).toEqual([])
  })
})

describe('parseImport', () => {
  it('reads both file shapes the app has written', () => {
    expect(parseImport(JSON.stringify([{ name: 'a' }])).items).toHaveLength(1)
    const r = parseImport(JSON.stringify({ items: [{ name: 'a' }, { nope: 1 }], odo: 123456 }))
    expect(r.items).toHaveLength(1)
    expect(r.odo).toBe(123456)
  })

  it('returns nothing for a file of another shape, and throws only on bad JSON', () => {
    expect(parseImport('{"items":"all of them","odo":"far"}')).toEqual({ items: [], odo: null })
    expect(parseImport('42')).toEqual({ items: [], odo: null })
    expect(() => parseImport('{not json')).toThrow()
  })
})

describe('sanitizePayload', () => {
  it('refuses anything that is not a v2 garage', () => {
    for (const bad of [null, [], {}, { version: 2 }, { version: 2, garage: [] }, { version: 2, garage: [null, 5] }]) {
      expect(sanitizePayload(bad)).toBeNull()
    }
  })

  it('repairs a garage whose active car no longer exists and whose lists are broken', () => {
    const p = sanitizePayload({
      version: 2, activeCarId: 777,
      garage: [{ id: 3, carInfo: { make: 'Volvo', model: 'V70', year: 2003 }, maintenance: 'oops', serviceLog: [null, { title: 5 }], odo: 'x' }],
      emailReminders: 'yes',
    })
    expect(p.activeCarId).toBe(3)
    expect(p.garage[0].maintenance).toEqual([])
    expect(p.garage[0].serviceLog).toHaveLength(1)
    expect(p.garage[0].serviceLog[0].title).toBe('5')
    expect(p.garage[0].odo).toBeNull()
    expect(p.emailReminders).toEqual({ enabled: false, email: '' })
  })
})

describe('share links', () => {
  it('round-trips a real share and keeps Cyrillic', () => {
    const data = { carInfo: { make: 'Volvo', model: 'V70', year: 2003 }, odo: 450000, maintenance: DEFAULTS.slice(0, 3), serviceLog: [{ id: 1, date: '2026-01-10', title: 'Смяна на масло', km: 449000, costBgn: 180 }] }
    const out = decodeShareHash('#share=' + encode(data))
    expect(out.carInfo.make).toBe('Volvo')
    expect(out.maintenance).toHaveLength(3)
    expect(out.serviceLog[0].title).toBe('Смяна на масло')
  })

  it('answers null for a link that is not a share, is not base64 or is not JSON', () => {
    for (const bad of ['', '#other', '#share=%%%', '#share=' + encodeURIComponent('bm90IGpzb24='), '#share=' + encode('just a string')]) {
      expect(decodeShareHash(bad)).toBeNull()
    }
  })

  it('a hand-written link cannot put the wrong types on the public screen', () => {
    const out = sanitizeShare({ carInfo: 'x', odo: {}, maintenance: [{ name: 'a', lastDate: {} }, 7], serviceLog: [{ date: 5, km: 'many', costBgn: [] }], extra: '<script>' })
    expect(out).toEqual({
      carInfo: null, odo: null,
      maintenance: [expect.objectContaining({ name: 'a', lastDate: null })],
      serviceLog: [expect.objectContaining({ date: '', km: null, costBgn: null })],
    })
    expect(out.extra).toBeUndefined()
  })
})

describe('calcNextDue', () => {
  const item = { lastDate: '2015-01', intervalYr: 1, lastKm: 100000, intervalKm: 10000 }

  it('an item long overdue by date is overdue whatever the mileage argument is', () => {
    // `undefined` is what a share link without a mileage passes; it used to
    // turn the score into NaN and the status into "ok".
    for (const odo of [undefined, null, NaN, 'x']) expect(calcNextDue(item, odo).status).toBe('red')
  })

  it('an item overdue by mileage alone is overdue', () => {
    const now = new Date()
    const recent = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
    expect(calcNextDue({ lastDate: recent, intervalYr: 5, lastKm: 100000, intervalKm: 10000 }, 150000).status).toBe('red')
    expect(calcNextDue({ lastDate: recent, intervalYr: 5, lastKm: 100000, intervalKm: 10000 }, 100500).status).toBe('ok')
  })

  it('never serviced reads as unknown, not as fine', () => {
    expect(calcNextDue({ intervalYr: 2, intervalKm: 20000, lastDate: null, lastKm: null }, 5000).status).toBe('unk')
  })

  it('does not throw on a date that is not a date', () => {
    expect(() => calcNextDue({ lastDate: 'not a date at all', intervalYr: 1 }, 1)).not.toThrow()
    expect(calcNextDue({ lastDate: 'not a date at all', intervalYr: 1 }, 1).nextMs).toBeNull()
  })
})
