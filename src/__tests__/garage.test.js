import { describe, it, expect } from 'vitest'
import { isBuiltInCar, putCar, readBackup, removeCar, resetItems, toBackup } from '../lib/garage'
import { DEFAULTS } from '../lib/data'

const row = (id, name, extra) => ({ id, name, cat: 'Двигател', note: '', importance: 5, intervalKm: 10000, intervalYr: 1, lastDate: null, lastKm: null, replaced: false, ...extra })
const car = (id, make, extra) => ({
  id, carInfo: { make, model: 'X', year: 2010 }, maintenance: [row(1, `Масло ${make}`)],
  expenses: [], serviceLog: [], documents: [], odo: null, ...extra,
})

describe('putCar', () => {
  it('adds a second car without touching the first', () => {
    const first = car(1, 'Opel', { odo: 120000, serviceLog: [{ id: 5, title: 'ремонт' }] })
    const out = putCar([first], car(2, 'Audi'))
    expect(out).toHaveLength(2)
    expect(out[0]).toBe(first)
  })

  it('replaces only the car with the same id', () => {
    const out = putCar([car(1, 'Opel'), car(2, 'Audi')], car(2, 'Audi', { odo: 5 }))
    expect(out.map(c => c.odo)).toEqual([null, 5])
  })
})

describe('removeCar', () => {
  const garage = [car(1, 'Opel'), car(2, 'Audi'), car(3, 'Fiat')]

  it('moves to another car when the open one goes', () => {
    const out = removeCar(garage, 1, 1)
    expect(out.garage.map(c => c.id)).toEqual([2, 3])
    expect(out.activeId).toBe(2)
  })

  it('keeps the open car when a different one goes', () => {
    expect(removeCar(garage, 1, 3).activeId).toBe(1)
  })

  it('never empties the garage', () => {
    const one = [car(1, 'Opel')]
    expect(removeCar(one, 1, 1)).toEqual({ garage: one, activeId: 1 })
  })
})

describe('resetItems', () => {
  it('leaves another make with its own schedule', () => {
    const items = [row(1, 'Свещи', { lastKm: 9000, lastDate: '2025-01', cost: 40, replaced: true, hidden: true })]
    expect(resetItems(7, { make: 'Opel', model: 'Astra', year: 2010 }, items)).toEqual([row(1, 'Свещи')])
  })

  it('gives the built-in car its built-in schedule', () => {
    const info = { make: 'Volvo', model: 'V70', year: 2003 }
    expect(isBuiltInCar(1, info)).toBe(true)
    expect(isBuiltInCar(Date.now(), info)).toBe(false)
    expect(resetItems(1, info, [])).toEqual(DEFAULTS)
  })
})

describe('backup', () => {
  const garage = [
    car(1, 'Opel', { odo: 1000, documents: [{ id: 1, name: 'ГО', expiryDate: '2027-01-01' }], expenses: [{ id: 9, manual: true, eur: 5, date: '2026-01', year: 2026, description: 'x' }] }),
    car(2, 'Audi', { odo: 2000 }),
  ]

  it('carries every car, its documents and expenses there and back', () => {
    const text = JSON.stringify(toBackup({ garage, activeCarId: 2, emailReminders: { enabled: false, email: '' } }))
    const { payload } = readBackup(text)
    expect(payload.garage.map(c => c.carInfo.make)).toEqual(['Opel', 'Audi'])
    expect(payload.garage[0].documents).toEqual(garage[0].documents)
    expect(payload.garage[0].expenses).toEqual(garage[0].expenses)
    expect(payload.activeCarId).toBe(2)
  })

  it('still reads the older file with one table', () => {
    const out = readBackup(JSON.stringify({ items: [row(1, 'Масло')], odo: 77 }))
    expect(out.payload).toBeUndefined()
    expect(out.items).toHaveLength(1)
    expect(out.odo).toBe(77)
  })

  it('throws on a file that is not JSON', () => {
    expect(() => readBackup('не е json')).toThrow()
  })
})
