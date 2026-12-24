import { useState } from 'react'
import { useReverification, useUser } from '@clerk/clerk-react'
import { isReverificationCancelledError } from '@clerk/clerk-react/errors'

// Deletes the Clerk user, and with it the copy of the data kept in the profile.
// Only then is this browser cleared: the other way round, a refusal from the
// sign-in service would leave an account with nothing in it.
export default function DeleteAccount({ onExport, onDeleted, onClose }) {
  const { user } = useUser()
  const [sure, setSure]   = useState(false)
  const [busy, setBusy]   = useState(false)
  const [error, setError] = useState('')
  const remove = useReverification(() => user.delete())

  async function submit() {
    if (!sure || busy || !user) return
    setBusy(true)
    setError('')
    const uid = user.id
    try {
      await remove()
      onDeleted(uid)
    } catch (err) {
      if (!isReverificationCancelledError(err)) {
        console.error('Account deletion failed:', err)
        setError('Акаунтът не е изтрит. Провери връзката и опитай отново.')
      }
      setBusy(false)
    }
  }

  return (
    <div className="mover on">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="del-title">
        <h2 id="del-title">Изтриване на акаунта</h2>
        <p className="setup-sub">
          Ще се изтрият профилът ти и цялата сервизна книжка: автомобилите, историята, разходите и документите.
          Това не може да се върне.
        </p>
        <p className="setup-sub">
          Ако си влизал и от друго устройство, там остава копие в браузъра. Изчисти данните на сайта и там.
        </p>
        <button type="button" className="btn btn-ghost" onClick={onExport} disabled={busy}>Първо свали копие</button>
        <label className="del-check">
          <input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} disabled={busy} />
          <span>Разбирам, че данните ми ще бъдат изтрити завинаги.</span>
        </label>
        {error && <p className="setup-error" role="alert">{error}</p>}
        <div className="setup-actions">
          <button type="button" className="btn btn-red" onClick={submit} disabled={!sure || busy}>
            {busy ? 'Изтриване…' : 'Изтрий акаунта завинаги'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Отказ</button>
        </div>
      </div>
    </div>
  )
}
