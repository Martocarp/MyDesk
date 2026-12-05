import { useEffect, useState } from 'react'
import PurchaseDetail from './PurchaseDetail.jsx'
import DateFilter from './DateFilter.jsx'
import { money, quantity, timestamp } from '../utils/commercial.js'
import { financialLabels, purchaseFinancialLabel, receptionLabels } from '../utils/purchases.js'

const empty = { query: '', status: '', financial: '' }

export default function PurchaseList({ version = 0, supplierId, period, onPeriodChange, onSelect, onCommand }) {
  const [filters, setFilters] = useState(empty)
  const [applied, setApplied] = useState(empty)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    let current = true
    window.mydesk.listPurchases({ ...period, supplierId, ...applied }).then(response => {
      if (!current) return
      if (response.ok) { setResult(response.data); setError('') }
      else setError(response.message)
    }).catch(() => { if (current) setError('No se pudieron cargar los pedidos.') })
    return () => { current = false }
  }, [applied, period, supplierId, version])

  async function more() {
    if (busy) return
    setBusy(true)
    try {
      const response = await window.mydesk.listPurchases({ ...period, supplierId, ...applied, before: result.rows.at(-1).id })
      if (response.ok) setResult(previous => ({ ...response.data, rows: [...previous.rows, ...response.data.rows] }))
      else setError(response.message)
    } catch { setError('No se pudieron cargar más pedidos.') }
    finally { setBusy(false) }
  }

  function view(id) {
    if (onSelect) onSelect(id)
    else setDetail(id)
  }

  return <section aria-label="Pedidos de compra">
    {period && <DateFilter period={period} onChange={onPeriodChange} initialPreset="month" disabled={busy} />}
    <form className="inventory-search purchase-filters" onSubmit={event => { event.preventDefault(); setApplied({ ...filters }); setResult(null); setError('') }}>
      <label className="inventory-field">Buscar pedido<input type="search" placeholder="Proveedor o N.º de pedido" maxLength={120} value={filters.query}
        onChange={event => setFilters(previous => ({ ...previous, query: event.target.value }))} /></label>
      <label className="inventory-field inventory-filter">Recepción<select value={filters.status} onChange={event => setFilters(previous => ({ ...previous, status: event.target.value }))}>
        <option value="">Todas</option>{Object.entries(receptionLabels).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>
      <label className="inventory-field inventory-filter">Pago<select value={filters.financial} onChange={event => setFilters(previous => ({ ...previous, financial: event.target.value }))}>
        <option value="">Todos</option>{Object.entries(financialLabels).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>
      <button type="submit" className="primary-button" disabled={busy}>Buscar</button>
      <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setFilters(empty); setApplied({ ...empty }) }}>Restablecer</button>
    </form>
    {error && <p role="alert" className="inventory-error">{error}</p>}
    {!result && !error && <p role="status">Cargando pedidos…</p>}
    {result?.rows.length === 0 && <p className="commercial-muted">No hay pedidos para los filtros seleccionados.</p>}
    <div className="purchase-cards">{result?.rows.map(order => <article className="commercial-panel purchase-card" key={order.id}>
      <h2>Pedido #{order.id} · {order.supplier.name}</h2>
      <p className="inventory-meta">{timestamp(order.createdAt)}</p>
      <p><strong>{receptionLabels[order.status]}</strong> · {purchaseFinancialLabel(order)}</p>
      <p><strong>{money(order.total)}</strong> · {quantity(order.received)} de {quantity(order.quantity)} unidades recibidas</p>
      {order.canceled > 0 && <p className="inventory-meta">{quantity(order.canceled)} unidades canceladas</p>}
      {order.shippingDue > 0 && <p>Envíos pendientes · {money(order.shippingDue)}</p>}
      <div className="commercial-actions">
        <button type="button" className="inventory-secondary" onClick={() => view(order.id)}>Ver pedido</button>
        {onCommand && ['pending', 'partial'].includes(order.status) && <button type="button" className="inventory-quiet" onClick={() => onCommand('receive', order.id)}>Registrar recepción</button>}
        {onCommand && order.balance > 0 && <button type="button" className="inventory-quiet" onClick={() => onCommand('payment', order.id)}>Registrar pago</button>}
        {onCommand && order.refund > 0 && <button type="button" className="inventory-quiet" onClick={() => onCommand('refund', order.id)}>Registrar reintegro</button>}
      </div>
    </article>)}</div>
    {result?.hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>Ver más pedidos</button>}
    {detail && <PurchaseDetail id={detail} onClose={() => setDetail(null)} />}
  </section>
}
