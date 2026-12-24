// The list of cars, as plain functions. `App.jsx` keeps the active car in React
// state and the whole list in a ref; every change to the list goes through here
// so that one car can never be written into another car's place.
import { DEFAULTS } from './data'
import { parseImport, sanitizePayload } from './sanitize'

const copy = v => JSON.parse(JSON.stringify(v))

// Replace the car with this id, or add it when the list does not have it yet.
export function putCar(garage, car) {
  return garage.some(c => c.id === car.id)
    ? garage.map(c => (c.id === car.id ? car : c))
    : [...garage, car]
}

// Remove a car. The last one stays: an empty garage has no screen to show.
export function removeCar(garage, activeId, id) {
  if (garage.length <= 1 || !garage.some(c => c.id === id)) return { garage, activeId }
  const rest = garage.filter(c => c.id !== id)
  return { garage: rest, activeId: id === activeId ? rest[0].id : activeId }
}

// The first version of the app served one car, and that car's schedule and past
// expenses are still in the code (`DEFAULTS`, `EXPENSES`). They belong to it alone.
export function isBuiltInCar(id, carInfo) {
  return id === 1 && carInfo?.make === 'Volvo' && carInfo?.model === 'V70' && carInfo?.year === 2003
}

// „Нулиране“: the built-in car goes back to its built-in schedule. Any other car
// keeps its own schedule and loses only what was filled in — it used to be given
// the built-in car's schedule instead.
export function resetItems(id, carInfo, items) {
  if (isBuiltInCar(id, carInfo)) return copy(DEFAULTS)
  return items.map(({ cost, hidden, ...item }) => ({ ...item, lastDate: null, lastKm: null, replaced: false }))
}

// A backup holds every car with its log, expenses and documents. `items` and `odo`
// repeat the active car, so a file made here still opens in an older version.
export function toBackup({ garage, activeCarId, emailReminders }) {
  const active = garage.find(c => c.id === activeCarId) || garage[0]
  return { version: 2, garage, activeCarId, emailReminders, items: active?.maintenance || [], odo: active?.odo ?? null }
}

// Reads either kind of file: { payload } for a full backup, { items, odo } for the
// older one-table export. Throws on text that is not JSON.
export function readBackup(fileText) {
  const payload = sanitizePayload(JSON.parse(fileText))
  return payload ? { payload } : parseImport(fileText)
}
