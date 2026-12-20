import { useState, useEffect } from 'react'

const today = () => new Date().toISOString().slice(0, 10)

const EMPTY = {
  title: '',
  date: today(),
  km: '',
  description: '',
  parts: '',
  costBgn: '',
  mechanic: '',
}

export default function ServiceLogModal({ entry, onSave, onClose }) {
  const [form, setForm] = useState(EMPTY)

  useEffect(() => {
    if (entry) {
      setForm({
        title:       entry.title       || '',
        date:        entry.date        || today(),
        km:          entry.km          ?? '',
        description: entry.description || '',
        parts:       entry.parts       || '',
        costBgn:     entry.costBgn     ?? '',
        mechanic:    entry.mechanic    || '',
      })
    } else {
      setForm({ ...EMPTY, date: today() })
    }
  }, [entry])

  function set(field, val) {
    setForm(prev => ({ ...prev, [field]: val }))
  }

  function handleSave() {
    if (!form.title.trim()) { alert('Въведи заглавие.'); return }
    onSave({
      title:       form.title.trim(),
      date:        form.date || today(),
      km:          parseInt(form.km)        || null,
      description: form.description.trim(),
      parts:       form.parts.trim(),
      costBgn:     parseFloat(form.costBgn) || null,
      mechanic:    form.mechanic.trim(),
    })
  }

  function handleOverlay(e) {
    if (e.target === e.currentTarget) onClose()
  }

  return (
    <div className="mover on" onClick={handleOverlay}>
      <div className="modal">
        <h2>{entry ? 'Редактирай запис' : 'Добави сервизен запис'}</h2>

        <div className="fg">
          <label htmlFor="servicelogmodal-f1">Заглавие</label>
          <input id="servicelogmodal-f1"
            className="fi"
            type="text"
            value={form.title}
            onChange={e => set('title', e.target.value)}
            placeholder="напр. Смяна на масло"
            autoFocus
          />
        </div>

        <div className="frow">
          <div className="fg">
            <label htmlFor="servicelogmodal-f2">Дата</label>
            <input id="servicelogmodal-f2"
              className="fi"
              type="date"
              value={form.date}
              onChange={e => set('date', e.target.value)}
            />
          </div>
          <div className="fg">
            <label htmlFor="servicelogmodal-f3">Пробег км</label>
            <input id="servicelogmodal-f3"
              className="fi"
              type="number"
              value={form.km}
              onChange={e => set('km', e.target.value)}
              placeholder="напр. 150000"
              min="0"
            />
          </div>
        </div>

        <div className="fg">
          <label htmlFor="servicelogmodal-f4">Описание</label>
          <textarea id="servicelogmodal-f4"
            className="fi"
            rows={3}
            value={form.description}
            onChange={e => set('description', e.target.value)}
            placeholder="Подробности за извършеното"
          />
        </div>

        <div className="fg">
          <label htmlFor="servicelogmodal-f5">Части / материали</label>
          <input id="servicelogmodal-f5"
            className="fi"
            type="text"
            value={form.parts}
            onChange={e => set('parts', e.target.value)}
            placeholder="напр. Маслен филтър, въздушен филтър"
          />
        </div>

        <div className="frow">
          <div className="fg">
            <label htmlFor="servicelogmodal-f6">Цена BGN</label>
            <input id="servicelogmodal-f6"
              className="fi"
              type="number"
              value={form.costBgn}
              onChange={e => set('costBgn', e.target.value)}
              placeholder="0.00"
              min="0"
              step="0.01"
            />
          </div>
          <div className="fg">
            <label htmlFor="servicelogmodal-f7">Майстор</label>
            <input id="servicelogmodal-f7"
              className="fi"
              type="text"
              value={form.mechanic}
              onChange={e => set('mechanic', e.target.value)}
              placeholder="напр. Иван Петров"
            />
          </div>
        </div>

        <div className="mact">
          <button className="btn btn-ghost" onClick={onClose}>Отказ</button>
          <button className="btn btn-pri"   onClick={handleSave}>Запази</button>
        </div>
      </div>
    </div>
  )
}
