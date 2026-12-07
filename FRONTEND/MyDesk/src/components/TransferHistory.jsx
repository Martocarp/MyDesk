import { cashNote } from '../i18n/labels.js'
import { message, t, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useState } from 'react'
import DateFilter from './DateFilter.jsx'
import { money, timestamp } from '../utils/commercial.js'

export default function TransferHistory({ period, onPeriodChange }) {
  useLanguage()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    window.mydesk.listCashTransfers(period).then(result => {
      if (!current) return
      if (result.ok) { setData(result.data); setError('') }
      else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('transferhistory.could_not_load_transfers')) })
    return () => { current = false }
  }, [period])

  async function more() {
    if (busy) return
    setBusy(true)
    try {
      const result = await window.mydesk.listCashTransfers({ ...period, before: data.rows.at(-1).id })
      if (result.ok) setData(previous => ({ ...result.data, rows: [...previous.rows, ...result.data.rows] }))
      else setError(responseMessage(result))
    } catch { setError(message('transferhistory.could_not_load_more_transfers')) }
    finally { setBusy(false) }
  }
  return <section className="commercial-panel" aria-label={t('transferhistory.internal_transfers')}>
    <DateFilter period={period} onChange={onPeriodChange} initialPreset="month" disabled={busy} />
    {error && <p role="alert" className="inventory-error">{display(error)}</p>}
    {data?.rows.length === 0 && <p className="commercial-muted">{t('transferhistory.no_transfers_in_this_period')}</p>}
    <ul className="commercial-list">{data?.rows.map(row => <li key={row.id} className="commercial-line">
      <div><strong>{cashNote(row)}</strong><small>{t('transferhistory.internal_transfer') + ' '}{timestamp(row.createdAt)}</small></div><strong>{money(row.amount)}</strong></li>)}</ul>
    {data?.hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>{t('transferhistory.view_more_transfers')}</button>}
  </section>
}
