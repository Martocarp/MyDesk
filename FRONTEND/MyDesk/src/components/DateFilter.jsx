import { useState } from 'react'
import { presetPeriod } from '../utils/date-period.js'

const presets = [
  ['today', 'Hoy'], ['yesterday', 'Ayer'], ['week', 'Últimos 7 días'], ['month', 'Este mes'],
  ['previous', 'Mes anterior'], ['day', 'Día específico'], ['range', 'Rango personalizado'],
]

export default function DateFilter({ period, onChange, initialPreset = 'today', disabled }) {
  const [preset, setPreset] = useState(period.preset ?? initialPreset)
  const [error, setError] = useState('')
  const custom = preset === 'day' || preset === 'range'

  function apply(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const from = fields.get('from')
    const to = preset === 'day' ? from : fields.get('to')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      setError('Ingresá fechas válidas con un año de cuatro dígitos.')
      return
    }
    if (from > to) {
      setError('La fecha Desde debe ser anterior o igual a Hasta.')
      return
    }
    setError('')
    onChange({ from, to, preset })
  }

  return (
    <form className="date-filter" onSubmit={apply}>
      <label className="inventory-field">Período
        <select value={preset} disabled={disabled} onChange={event => {
          const value = event.target.value
          setPreset(value)
          setError('')
          if (value !== 'day' && value !== 'range') onChange(presetPeriod(value))
        }}>
          {presets.map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>
      {custom && <>
        <label className="inventory-field">{preset === 'day' ? 'Fecha' : 'Desde'}
          <input key={`from-${period.from}`} type="date" name="from" required defaultValue={period.from} />
        </label>
        {preset === 'range' && <label className="inventory-field">Hasta
          <input key={`to-${period.to}`} type="date" name="to" required defaultValue={period.to} />
        </label>}
        <button type="submit" className="inventory-secondary" disabled={disabled}>Aplicar fechas</button>
      </>}
      {error && <p role="alert" className="inventory-error">{error}</p>}
    </form>
  )
}
