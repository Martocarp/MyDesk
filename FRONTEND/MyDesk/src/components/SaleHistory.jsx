import { useEffect, useState } from 'react'
import DateFilter from './DateFilter.jsx'
import SaleDetail from './SaleDetail.jsx'
import { methods, money, saleStatus, statusNames, timestamp } from '../utils/commercial.js'
import { presetPeriod } from '../utils/date-period.js'

const emptyFilters = { customer: '', ticket: '', method: '', status: '' }
const methodNames = Object.fromEntries(methods)

export default function SaleHistory({ saleId, debtOnly, cashOpen, onPayment, version = 0, businessName, period, onPeriodChange }) {
  const [rows, setRows] = useState(null)
  const [summary, setSummary] = useState(null)
  const [paymentMethods, setPaymentMethods] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(saleId ?? null)
  const [filters, setFilters] = useState(emptyFilters)
  const [resetKey, setResetKey] = useState(0)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let current = true
    const request = debtOnly ? window.mydesk.listSales({ debtOnly }) : window.mydesk.getSalesHistory({ ...filters, ...period })
    request.then(result => {
      if (!current) return
      if (!result.ok) { setError(result.message); return }
      setError('')
      if (debtOnly) {
        setRows(result.data)
        setHasMore(result.data.length === 40)
      } else {
        setRows(result.data.rows)
        setHasMore(result.data.hasMore)
        setSummary(result.data.summary)
        setPaymentMethods(result.data.methods)
      }
    }).catch(() => { if (current) setError('No se pudo consultar el historial.') })
    return () => { current = false }
  }, [debtOnly, period, filters, refresh, version])

  function startQuery() {
    setRows(null)
    setSummary(null)
    setError('')
    setHasMore(false)
  }

  async function more() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const before = rows.at(-1).id
      const result = debtOnly ? await window.mydesk.listSales({ debtOnly, before })
        : await window.mydesk.getSalesHistory({ ...filters, ...period, before })
      if (!result.ok) { setError(result.message); return }
      setRows(previous => [...previous, ...(debtOnly ? result.data : result.data.rows)])
      setHasMore(debtOnly ? result.data.length === 40 : result.data.hasMore)
    } catch { setError('No se pudieron cargar más ventas.') }
    finally { setBusy(false) }
  }

  return (
    <section aria-label={debtOnly ? 'Deudores' : 'Historial de ventas'}>
      {!debtOnly && <div className="commercial-panel history-toolbar">
        <DateFilter key={`period-${resetKey}`} period={period} initialPreset="month" onChange={next => {
          startQuery()
          onPeriodChange(next)
        }} disabled={busy} />
        <form className="history-filters" onSubmit={event => {
          event.preventDefault()
          const values = Object.fromEntries(new FormData(event.currentTarget))
          const ticket = values.ticket.trim()
          if (ticket && (!/^\d+$/.test(ticket) || !Number.isSafeInteger(Number(ticket)) || Number(ticket) <= 0)) {
            setError('Ingresá un número de ticket válido.')
            return
          }
          startQuery()
          setFilters({ ...values, ticket, customer: values.customer.trim() })
        }} key={`filters-${resetKey}`}>
          <label className="inventory-field">Cliente<input type="search" name="customer" placeholder="Buscá por nombre" maxLength={120} /></label>
          <label className="inventory-field">Ticket<input name="ticket" inputMode="numeric" placeholder="Ingresá el número de ticket" maxLength={16} /></label>
          <label className="inventory-field">Estado<select name="status">
            <option value="">Todos</option>
            {Object.entries(statusNames).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select></label>
          <label className="inventory-field">Forma de pago<select name="method">
            <option value="">Todas</option>
            {paymentMethods.map(method => <option value={method.id} key={method.id}>{method.name ?? methodNames[method.id]}</option>)}
          </select></label>
          <div className="commercial-actions">
            <button type="submit" className="primary-button" disabled={busy}>Buscar</button>
            <button type="button" className="inventory-secondary" disabled={busy} onClick={() => {
              startQuery()
              setFilters(emptyFilters)
              onPeriodChange(presetPeriod('month'))
              setResetKey(previous => previous + 1)
            }}>Restablecer</button>
          </div>
        </form>
        {summary && <dl className="history-summary">
          {[
            ['Operaciones', summary.count], ['Ventas registradas', money(summary.registered)],
            ['Cobrado de esas ventas', money(summary.paid)], ['Saldo pendiente', money(summary.outstanding)],
          ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
        </dl>}
      </div>}
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!rows && !error && <p role="status">Consultando ventas…</p>}
      {rows?.length === 0 && <p className="commercial-panel">{debtOnly ? 'Todavía no hay deudas pendientes.' : 'No hay ventas para los filtros seleccionados.'}</p>}
      {rows?.length > 0 && <div className="commercial-panel transaction-scroll">
        <table className="transaction-table history-table">
          <thead><tr>
            {['Ticket', 'Fecha', 'Cliente', 'Total', 'Cobrado', 'Pendiente', 'Pago', 'Estado', 'Adjuntos', 'Acción'].map(label => <th key={label} scope="col">{label}</th>)}
          </tr></thead>
          <tbody>{rows.map(sale => {
            const status = sale.status ?? saleStatus(sale)
            const labels = sale.methods ?? sale.payments.map(payment => payment.methodName ?? payment.method)
            const files = sale.documents?.length !== undefined
              ? sale.documents.length + sale.payments.filter(payment => payment.attachmentName).length : sale.documents
            return <tr key={sale.id}>
              <th scope="row">#{sale.id}{files > 0 && <small className="history-compact-docs"> · {files} adj.</small>}</th>
              <td>{timestamp(sale.createdAt)}</td><td>{sale.debtor || 'Consumidor final'}</td>
              <td className="transaction-amount">{money(sale.total)}</td><td className="transaction-amount">{money(sale.paid)}</td>
              <td className="transaction-amount">{money(sale.balance)}</td>
              <td>{[...new Set(labels.map(label => methodNames[label] ?? label))].join(', ') || '—'}</td>
              <td><span className={`history-status history-${status}`}>{statusNames[status]}</span></td>
              <td>{files || '—'}</td>
              <td><button type="button" className="inventory-quiet" aria-label={`Ver detalle del ticket #${sale.id}`}
                onClick={() => setSelected(sale.id)}>Ver detalle</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>}
      {hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>Ver ventas anteriores</button>}
      {selected && <SaleDetail key={selected} id={selected} cashOpen={cashOpen} businessName={businessName} onClose={() => setSelected(null)}
        onPayment={sale => { setSelected(null); onPayment(sale) }} onChange={() => setRefresh(previous => previous + 1)} />}
    </section>
  )
}
