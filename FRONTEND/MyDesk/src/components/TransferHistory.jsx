import { useEffect, useState } from 'react'
import DateFilter from './DateFilter.jsx'
import { money, timestamp } from '../utils/commercial.js'

export default function TransferHistory({ period, onPeriodChange }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    window.mydesk.listCashTransfers(period).then(result => {
      if (!current) return
      if (result.ok) { setData(result.data); setError('') }
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudieron consultar los traslados.') })
    return () => { current = false }
  }, [period])

  async function more() {
    if (busy) return
    setBusy(true)
    try {
      const result = await window.mydesk.listCashTransfers({ ...period, before: data.rows.at(-1).id })
      if (result.ok) setData(previous => ({ ...result.data, rows: [...previous.rows, ...result.data.rows] }))
      else setError(result.message)
    } catch { setError('No se pudieron cargar más traslados.') }
    finally { setBusy(false) }
  }
  return <section className="commercial-panel" aria-label="Traslados internos">
    <DateFilter period={period} onChange={onPeriodChange} initialPreset="month" disabled={busy} />
    {error && <p role="alert" className="inventory-error">{error}</p>}
    {data?.rows.length === 0 && <p className="commercial-muted">No hay traslados en el período.</p>}
    <ul className="commercial-list">{data?.rows.map(row => <li key={row.id} className="commercial-line">
      <div><strong>{row.note}</strong><small>Traslado interno · {timestamp(row.createdAt)}</small></div><strong>{money(row.amount)}</strong></li>)}</ul>
    {data?.hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>Ver más traslados</button>}
  </section>
}
