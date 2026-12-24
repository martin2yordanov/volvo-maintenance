import { useState } from 'react'
import { fmtExpDate, fmtMoney } from '../lib/expenses'

const R = 1.95583

// Per-year sort state: { [year]: { col, dir } }
// Default: date descending (most recent first)
const DEFAULT_SORT = { col: 'date', dir: -1 }

function sortEntries(entries, { col, dir }) {
  return [...entries].sort((a, b) => {
    let av = a[col], bv = b[col]
    if (col === 'eur') { av = Number(av); bv = Number(bv) }
    if (av < bv) return -1 * dir
    if (av > bv) return  1 * dir
    return 0
  })
}

export default function Expenses({ history = [], items = [], manualExpenses = [], onAddExpense, onDeleteExpense, onUpdateField }) {
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ date: '', description: '', eur: '' })
  const [yearSort, setYearSort] = useState({})   // { [year]: { col, dir } }

  function getSort(year) { return yearSort[year] || DEFAULT_SORT }

  function toggleSort(year, col) {
    const cur = getSort(year)
    setYearSort(s => ({
      ...s,
      [year]: { col, dir: cur.col === col ? cur.dir * -1 : -1 }
    }))
  }

  function SortTh({ year, col, label, className }) {
    const { col: sc, dir } = getSort(year)
    const active = sc === col
    return (
      <th
        className={['sortable', className, active ? (dir === 1 ? 'sort-asc' : 'sort-desc') : ''].filter(Boolean).join(' ')}
        onClick={() => toggleSort(year, col)}
      >
        {label}
      </th>
    )
  }

  // Dynamic entries from maintenance items that have a cost and a date set
  const itemEntries = items
    .filter(i => i.cost && i.lastDate)
    .map(i => ({
      id: `item-${i.id}`,
      date: i.lastDate,
      year: parseInt(i.lastDate.split('-')[0]),
      description: i.name,
      eur: i.cost,
    }))

  // Tombstones and field overrides stored alongside manual entries
  const deletedIds     = new Set(manualExpenses.filter(e => e._deleted).map(e => e.id))
  const descOverrides  = Object.fromEntries(manualExpenses.filter(e => '_description' in e).map(e => [e.id, e._description]))
  const dateOverrides  = Object.fromEntries(manualExpenses.filter(e => '_date' in e).map(e => [e.id, e._date]))
  const eurOverrides   = Object.fromEntries(manualExpenses.filter(e => '_eur' in e).map(e => [e.id, e._eur]))
  const activeManual   = manualExpenses.filter(e => e.manual)

  function applyOverrides(e) {
    const patch = {}
    if (descOverrides[e.id] !== undefined) patch.description = descOverrides[e.id]
    if (dateOverrides[e.id] !== undefined) { patch.date = dateOverrides[e.id]; patch.year = parseInt(dateOverrides[e.id].split('-')[0]) }
    if (eurOverrides[e.id]  !== undefined) patch.eur  = eurOverrides[e.id]
    return Object.keys(patch).length ? { ...e, ...patch } : e
  }

  const allExpenses = [
    ...history.filter(e => !deletedIds.has(e.id)).map(applyOverrides),
    ...itemEntries.map(applyOverrides),
    ...activeManual,
  ]

  // Group by year
  const byYear = {}
  allExpenses.forEach(e => {
    if (!byYear[e.year]) byYear[e.year] = []
    byYear[e.year].push(e)
  })
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b)
  const grandEur = allExpenses.reduce((s, e) => s + e.eur, 0)

  function openAdd() {
    const now = new Date()
    setForm({ date: `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`, description: '', eur: '' })
    setAdding(true)
  }

  function handleAdd() {
    if (!form.description.trim() || !form.eur || !form.date) return
    const eur = parseFloat(form.eur)
    onAddExpense({
      id: Date.now(),
      date: form.date,
      year: parseInt(form.date.split('-')[0]),
      description: form.description.trim(),
      eur,
      manual: true,
    })
    setAdding(false)
  }

  function handleDelete(entry) {
    if (!confirm('Изтрий този разход?')) return
    onDeleteExpense(entry)
  }

  return (
    <div className="exp-wrap">
      {years.map(year => {
        const rawEntries = byYear[year]
        const entries = sortEntries(rawEntries, getSort(year))
        const totalEur = rawEntries.reduce((s, e) => s + e.eur, 0)

        return (
          <div key={year} className="exp-year-block">
            {/* ── Year heading ── */}
            <div className="fytitle">
              {year}
              <span className="ytag y-now">{fmtMoney(totalEur)} €</span>
            </div>

            {/* ── Year table ── */}
            <div className="tbl-wrap" style={{ marginBottom: '2rem' }}>
              <div className="tbl-scroll">
                <table>
                  <thead>
                    <tr>
                      <SortTh year={year} col="date"        label="Дата" />
                      <SortTh year={year} col="description" label="Описание" />
                      <SortTh year={year} col="eur"         label="Стойност (€)" className="exp-num-hdr" />
                      <th style={{ width: '2rem' }} />
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map(e => (
                      <tr key={e.id} className={e.manual ? 'exp-manual' : undefined}>
                        <td className="exp-date">
                          <input
                            aria-label="Дата"
                            type="month"
                            className="ecell"
                            defaultValue={e.date}
                            key={`${e.id}-date`}
                            onBlur={ev => { if (ev.target.value && ev.target.value !== e.date) onUpdateField(e, 'date', ev.target.value) }}
                          />
                        </td>
                        <td className="iname">
                          <input
                            aria-label="Описание"
                            type="text"
                            className="ecell"
                            defaultValue={e.description}
                            key={`${e.id}-desc`}
                            onBlur={ev => { if (ev.target.value !== e.description) onUpdateField(e, 'description', ev.target.value) }}
                            onKeyDown={ev => ev.key === 'Enter' && ev.target.blur()}
                          />
                        </td>
                        <td className="exp-num">
                          <input
                            aria-label="Сума в евро"
                            type="number"
                            className="ecell"
                            defaultValue={e.eur}
                            key={`${e.id}-eur`}
                            min="0"
                            step="0.01"
                            style={{ textAlign: 'right', minWidth: '70px' }}
                            onBlur={ev => { const v = parseFloat(ev.target.value); if (!isNaN(v) && v !== e.eur) onUpdateField(e, 'eur', ev.target.value) }}
                            onKeyDown={ev => ev.key === 'Enter' && ev.target.blur()}
                          />
                        </td>
                        <td className="c">
                          <button className="ibtn del" onClick={() => handleDelete(e)} title="Изтрий">✕</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="exp-total-row">
                      <td colSpan={2}>Общо за {year}</td>
                      <td className="exp-num">{fmtMoney(totalEur)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )
      })}

      {/* ── Add expense form / button ── */}
      {adding ? (
        <div className="exp-add-form">
          <input
            aria-label="Дата на разхода"
            type="month"
            className="ecell"
            value={form.date}
            onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
            style={{ minWidth: '130px' }}
          />
          <input
            aria-label="Описание на разхода"
            type="text"
            className="ecell"
            placeholder="Описание"
            value={form.description}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            style={{ flex: 1, minWidth: '160px' }}
            autoFocus
          />
          <input
            aria-label="Сума в евро"
            type="number"
            className="ecell"
            placeholder="Сума (€)"
            min="0"
            step="0.01"
            value={form.eur}
            onChange={e => setForm(f => ({ ...f, eur: e.target.value }))}
            style={{ minWidth: '90px' }}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <button className="btn btn-pri btn-sm" onClick={handleAdd}>Запази</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Отказ</button>
        </div>
      ) : (
        <div className="exp-add-btn-row">
          <button className="btn btn-ghost" onClick={openAdd}>＋ Добави разход</button>
        </div>
      )}

      {/* ── Grand total ── */}
      <div className="exp-grand">
        <div className="exp-grand-label">Общо за всички години</div>
        <div className="exp-grand-vals">
          <div className="exp-grand-item">
            <span className="exp-grand-lbl">€</span>
            <span className="exp-grand-num">{fmtMoney(grandEur)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
