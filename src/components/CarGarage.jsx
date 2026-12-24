import CarLogo from './CarLogo.jsx'

export default function CarGarage({ garage, activeCarId, onSwitch, onAdd, onDelete, onClose }) {
  return (
    <div className="mover on" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal garage-modal" role="dialog" aria-modal="true" aria-labelledby="garage-title" style={{ position: 'relative' }}>
        <button className="garage-modal-close" onClick={onClose} aria-label="Затвори">✕</button>
        <h2 id="garage-title">Моят гараж</h2>
        <div className="garage-grid">
          {garage.map(car => (
            <div key={car.id} className={`garage-car${car.id === activeCarId ? ' active' : ''}`}>
              <button type="button" className="garage-car-open" aria-current={car.id === activeCarId || undefined}
                      onClick={() => onSwitch(car.id)}>
                <span className="garage-car-initial"><CarLogo make={car.carInfo?.make} /></span>
                <span>
                  <span className="garage-car-name">
                    {car.carInfo
                      ? [car.carInfo.make, car.carInfo.model, car.carInfo.year && `· ${car.carInfo.year}`].filter(Boolean).join(' ')
                      : 'Непознат автомобил'}
                  </span>
                  {car.odo != null && (
                    <span className="garage-car-sub">{car.odo.toLocaleString('bg')} км</span>
                  )}
                </span>
              </button>
              {garage.length > 1 && (
                <button
                  type="button"
                  className="garage-car-del"
                  aria-label={`Изтрий ${car.carInfo ? `${car.carInfo.make} ${car.carInfo.model}` : 'автомобила'}`}
                  onClick={() => onDelete(car.id)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
        <button className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center' }} onClick={onAdd}>
          ＋ Добави автомобил
        </button>
      </div>
    </div>
  )
}
