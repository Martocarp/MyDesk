import { useEffect, useState } from 'react'
import { methods, money, quantity, timestamp } from './commercial.js'

const methodName = Object.fromEntries(methods)

function SaleCard({ sale, debtOnly, cashOpen, onPayment, onCancel }) {
  const [reason, setReason] = useState('')
  const [canceling, setCanceling] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const label = sale.type === 'debt' ? sale.debtor : 'Ticket'
  const state = sale.canceledAt ? 'Anulada' : (sale.balance > 0 ? 'Saldo pendiente' : 'Cobrada')

  async function cancel(event) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await window.mydesk.cancelSale({ saleId: sale.id, reason })
      if (result.ok) { setCanceling(false); onCancel(result.data) }
      else setError(result.message)
    } catch {
      setError('No se pudo anular la venta.')
    } finally {
      setBusy(false)
    }
  }

  async function saveAttachment(id) {
    setError('')
    try {
      const result = await window.mydesk.savePaymentAttachment(id)
      if (!result.ok) setError(result.message)
    } catch {
      setError('No se pudo guardar el comprobante. Elegí un archivo nuevo.')
    }
  }

  return (
    <details className="commercial-panel sale-detail">
      <summary>
        <strong>{label} · #{sale.id}</strong><span>{timestamp(sale.createdAt)}</span>
        <span>{state}</span><strong>{money(debtOnly ? sale.balance : sale.total)}</strong>
      </summary>
      <ul className="commercial-list">
        {sale.lines.map(line => (
          <li key={line.itemId} className="commercial-line">
            <span>{line.name}{line.variant && ` · ${line.variant}`}</span>
            <span>{quantity(line.quantity)} × {money(line.price)}</span><strong>{money(line.subtotal)}</strong>
          </li>
        ))}
      </ul>
      <p className="commercial-muted">Subtotal {money(sale.subtotal)} · Descuento {money(sale.discount)} · Recargo {money(sale.surcharge)}</p>
      {sale.note && <p>Nota · {sale.note}</p>}
      <p>Cobrado {money(sale.paid)}{sale.type === 'debt' && ` · Saldo ${money(sale.balance)}`}</p>
      {sale.payments.length > 0 && (
        <ul className="commercial-list">
          {sale.payments.map(payment => (
            <li key={payment.id} className="commercial-line">
              <span>{methodName[payment.method]} · {money(payment.amount)}</span>
              <span className="commercial-muted">{timestamp(payment.createdAt)}</span>
              {payment.attachmentName && <button type="button" className="inventory-quiet"
                onClick={() => saveAttachment(payment.id)}>Guardar {payment.attachmentName}</button>}
            </li>
          ))}
        </ul>
      )}
      {sale.canceledAt && <p>Motivo · {sale.cancelReason}{sale.settlementPending ? ' · Regularización pendiente' : ''}</p>}
      {!sale.canceledAt && (
        <div className="commercial-actions">
          {sale.balance > 0 && <button type="button" className="primary-button" disabled={!cashOpen}
            onClick={() => onPayment(sale)}>Cobrar deuda</button>}
          {sale.balance > 0 && !cashOpen && <span className="commercial-muted">Abrí Caja para cobrar.</span>}
          {!canceling && <button type="button" className="inventory-secondary" onClick={() => setCanceling(true)}>Anular venta</button>}
        </div>
      )}
      {canceling && (
        <form className="commercial-form sale-cancel" onSubmit={cancel}>
          <label className="inventory-field">Motivo de anulación
            <textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={250} required />
          </label>
          <p className="commercial-muted">La venta quedará anulada y con regularización pendiente de Inventario y Caja.</p>
          <div className="commercial-actions">
            <button type="button" className="inventory-secondary" disabled={busy} onClick={() => setCanceling(false)}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={busy}>Confirmar anulación</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="inventory-error">{error}</p>}
    </details>
  )
}

export default function SaleHistory({ debtOnly, cashOpen, onPayment }) {
  const [rows, setRows] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let current = true
    window.mydesk.listSales({ debtOnly }).then(result => {
      if (!current) return
      if (result.ok) { setRows(result.data); setHasMore(result.data.length === 40) }
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo consultar el historial.') })
    return () => { current = false }
  }, [debtOnly])

  async function more() {
    setLoading(true)
    setError('')
    try {
      const result = await window.mydesk.listSales({ debtOnly, before: rows.at(-1).id })
      if (result.ok) {
        setRows(previous => [...previous, ...result.data])
        setHasMore(result.data.length === 40)
      } else setError(result.message)
    } catch {
      setError('No se pudo consultar el historial.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section aria-label={debtOnly ? 'Deudores' : 'Historial de ventas'}>
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!rows && !error && <p role="status">Consultando ventas…</p>}
      {rows?.length === 0 && <p className="commercial-panel">{debtOnly ? 'Todavía no hay deudas pendientes.' : 'Todavía no hay ventas registradas.'}</p>}
      {rows?.map(sale => <SaleCard key={sale.id} sale={sale} debtOnly={debtOnly} cashOpen={cashOpen} onPayment={onPayment}
        onCancel={(updated) => setRows(previous => debtOnly ? previous.filter(entry => entry.id !== updated.id)
          : previous.map(entry => entry.id === updated.id ? updated : entry))} />)}
      {hasMore && <button className="inventory-secondary" type="button" disabled={loading} onClick={more}>Ver ventas anteriores</button>}
    </section>
  )
}
