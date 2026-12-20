import { useState } from 'react'
import { useAuth } from '@clerk/clerk-react'

// Nothing waits on the sign-in service or the network without a deadline:
// a request that never settles leaves the button spinning for ever.
const TOKEN_DEADLINE_MS = 8000
const REQUEST_DEADLINE_MS = 60000

function withDeadline(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ])
}

// The server answers in English; the reader gets Bulgarian.
const ERRORS = {
  400: 'Марката и моделът може да съдържат само букви, цифри, интервал и . - / +',
  401: 'Сесията е изтекла. Влез отново и опитай пак.',
  429: 'Твърде много заявки. Опитай след няколко минути.',
  503: 'Услугата не е достъпна в момента. Опитай по-късно.',
}

export default function CarSetup({ onGenerated, existingCarInfo, onClose }) {
  const currentYear = new Date().getFullYear()
  const { getToken } = useAuth()
  const [make,  setMake]  = useState(existingCarInfo?.make  || '')
  const [model, setModel] = useState(existingCarInfo?.model || '')
  const [year,  setYear]  = useState(existingCarInfo?.year  || '')
  const [busy,  setBusy]  = useState(false)
  const [error, setError] = useState(null)

  async function handleGenerate() {
    const y = parseInt(year)
    if (!make.trim() || !model.trim() || !y || y < 1980 || y > currentYear) {
      setError('Попълни марка, модел и валидна година (1980–' + currentYear + ').')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const token = await withDeadline(getToken(), TOKEN_DEADLINE_MS).catch(() => null)
      if (!token) throw new Error('Сесията е изтекла. Влез отново и опитай пак.')
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ make: make.trim(), model: model.trim(), year: y }),
        signal: AbortSignal.timeout(REQUEST_DEADLINE_MS),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(ERRORS[res.status] || 'Грешка при генериране. Опитай отново.')
      if (!Array.isArray(data.items) || !data.items.length) throw new Error('Грешка при генериране. Опитай отново.')
      onGenerated(data.items, { make: make.trim(), model: model.trim(), year: y })
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError'
      setError(timedOut ? 'Отне твърде дълго. Провери връзката и опитай отново.' : (err.message || 'Неуспешно генериране. Опитай отново.'))
    } finally {
      setBusy(false)
    }
  }

  const isModal = !!existingCarInfo

  return (
    <div className={isModal ? 'mover on' : 'setup-screen'}>
      <div className="modal setup-modal">
        <h2>{isModal ? 'Смени автомобил' : 'Въведи своя автомобил'}</h2>
        <p className="setup-sub">
          {isModal
            ? 'Ще бъде генерирана нова персонализирана таблица за новия автомобил.'
            : 'Ще генерираме персонализирана сервизна таблица специално за твоя автомобил.'}
        </p>

        <div className="setup-fields">
          <div className="form-row">
            <label htmlFor="carsetup-f1">Марка</label>
            <input id="carsetup-f1"
              type="text"
              className="fi"
              placeholder="напр. Toyota"
              maxLength={30}
              value={make}
              onChange={e => setMake(e.target.value)}
              disabled={busy}
            />
          </div>
          <div className="form-row">
            <label htmlFor="carsetup-f2">Модел</label>
            <input id="carsetup-f2"
              type="text"
              className="fi"
              placeholder="напр. Corolla"
              maxLength={30}
              value={model}
              onChange={e => setModel(e.target.value)}
              disabled={busy}
            />
          </div>
          <div className="form-row">
            <label htmlFor="carsetup-f3">Година</label>
            <input id="carsetup-f3"
              type="number"
              className="fi"
              placeholder="напр. 2018"
              min="1980"
              max={currentYear}
              value={year}
              onChange={e => setYear(e.target.value)}
              disabled={busy}
              onKeyDown={e => e.key === 'Enter' && handleGenerate()}
            />
          </div>
        </div>

        {error && <p className="setup-error">{error}</p>}

        <div className="setup-actions">
          <button className="btn btn-pri" onClick={handleGenerate} disabled={busy}>
            {busy ? <><span className="spinner spinner-sm" /> Генериране…</> : '✦ Генерирай таблица'}
          </button>
          {isModal && onClose && (
            <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Отказ</button>
          )}
        </div>

        {busy && (
          <p className="setup-hint">
            Анализираме {make} {model} {year} — обикновено отнема 10–20 секунди…
          </p>
        )}
      </div>
    </div>
  )
}
