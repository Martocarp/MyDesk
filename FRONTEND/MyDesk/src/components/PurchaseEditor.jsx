import { useRef, useState } from 'react'
import InventoryConfirm from './InventoryConfirm.jsx'
import Modal from './Modal.jsx'
import PurchasePayments from './PurchasePayments.jsx'
import { purchasePayments } from '../utils/purchases.js'
import { decimalInput, money } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')

function lineValue(row) {
  const amount = parseDecimal(row.quantity, row.fractional ? 3 : 0)
  const cost = parseDecimal(row.unitCost, 2)
  if (!amount || cost === null) return null
  const scale = row.fractional ? 1000n : 1n
  return Number((BigInt(amount) * BigInt(cost) + scale / 2n) / scale)
}

export default function PurchaseEditor({ options, order, onSaved, onClose }) {
  const [supplier, setSupplier] = useState(String(order?.supplierId ?? ''))
  const [note, setNote] = useState(order?.note ?? '')
  const [query, setQuery] = useState('')
  const [lines, setLines] = useState(() => order?.lines.map(row => ({ ...row, quantity: decimalInput(row.quantity / 1000), unitCost: decimalInput(row.unitCost / 100) })) ?? [])
  const [review, setReview] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [paymentStatus, setPaymentStatus] = useState('paid')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const key = useRef(null)

  const term = normalize(query.trim())
  const products = options.products.filter(product => [product.name, product.brand ?? '', product.sku].some(value => normalize(value).includes(term)))
  const lineTotals = lines.map(lineValue)
  const total = lineTotals.reduce((sum, value) => sum + (value ?? 0), 0)
  const valid = lines.length && lineTotals.every(value => value !== null) && total <= 999999999999

  function change(itemId, changes) {
    setLines(previous => previous.map(row => row.itemId === itemId ? { ...row, ...changes } : row))
    setError('')
  }

  function step(row, delta) {
    const units = parseDecimal(row.quantity, row.fractional ? 3 : 0) ?? 0
    const divisor = row.fractional ? 1000 : 1
    change(row.itemId, { quantity: decimalInput(Math.max(1, units + delta * divisor) / divisor) })
  }

  function add(product) {
    const existing = lines.find(row => row.itemId === product.itemId)
    if (existing) step(existing, 1)
    else setLines(previous => [...previous, { ...product, quantity: '1', unitCost: decimalInput(product.cost / 100) }])
  }

  function confirm(event) {
    event.preventDefault()
    if (!valid) { setError('Revisá las cantidades y los costos del pedido.'); return }
    setError('')
    setReview(true)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const payments = purchasePayments(new FormData(event.currentTarget))
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.savePurchase({ id: order?.id, revision: order?.revision, operationKey: key.current,
        supplierId: Number(supplier), note, lines: lines.map(({ itemId, quantity, unitCost }) => ({ itemId, quantity, unitCost })),
        paymentStatus, payments })
      if (result.ok) onSaved(result.data)
      else setError(result.message)
    } catch { setError('No se pudo guardar el pedido. Volvé a intentar.') }
    finally { setBusy(false) }
  }

  return <>
    <h1>{order ? `Editar pedido #${order.id}` : 'Nuevo pedido'}</h1>
    <form onSubmit={confirm} className="ticket-grid">
      <section className="commercial-panel ticket-items">
        <label className="inventory-field">Buscar producto<input type="search" placeholder="Nombre, marca o SKU" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <ul className="commercial-list ticket-catalog" aria-label="Productos para comprar">{products.map(product => <li key={product.itemId} className="commercial-line">
          <div><strong>{product.name}</strong><small>{[product.brand, product.sku].filter(Boolean).join(' · ')}</small></div>
          <strong>{money(product.cost)}</strong><button type="button" className="inventory-secondary" onClick={() => add(product)}>Agregar</button>
        </li>)}</ul>
        {!products.length && <p className="commercial-muted">No hay productos para mostrar.</p>}
        <h2>Productos del pedido</h2>
        {!lines.length && <p className="commercial-muted">Agregá un producto para comenzar.</p>}
        <ul className="commercial-list purchase-lines">{lines.map((row, index) => <li key={row.itemId}>
          <strong>{row.name} <small>{row.sku}</small></strong>
          <div className="purchase-line-fields">
            <div className="ticket-quantity"><button type="button" className="inventory-quiet" aria-label={`Disminuir ${row.name}`} onClick={() => step(row, -1)}>−</button>
              <input value={row.quantity} aria-label={`Cantidad de ${row.name}`} placeholder="Cantidad" inputMode="decimal" maxLength={14} required onChange={event => change(row.itemId, { quantity: event.target.value })} />
              <button type="button" className="inventory-quiet" aria-label={`Aumentar ${row.name}`} onClick={() => step(row, 1)}>+</button></div>
            <label className="inventory-field">Costo unitario<input value={row.unitCost} placeholder="0,00" inputMode="decimal" maxLength={13}
              required onChange={event => change(row.itemId, { unitCost: event.target.value })} /></label>
            <span className="transaction-amount">{lineTotals[index] === null ? '—' : money(lineTotals[index])}</span>
            <button type="button" className="inventory-quiet inventory-remove" onClick={() => setLines(previous => previous.filter(item => item.itemId !== row.itemId))}>Quitar</button>
          </div>
        </li>)}</ul>
      </section>
      <aside className="commercial-panel ticket-summary">
        <h2>Resumen del pedido</h2>
        <label className="inventory-field">Proveedor{order ? <strong>{order.supplier.name}</strong> : <select value={supplier} required onChange={event => setSupplier(event.target.value)}>
          <option value="">Elegí un proveedor activo</option>{options.suppliers.filter(row => row.active).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>}</label>
        <label className="inventory-field">Observaciones<textarea value={note} placeholder="Escribí una observación" maxLength={1000} rows={3} onChange={event => setNote(event.target.value)} /></label>
        <dl className="ticket-summary-values"><div><dt>Costo total</dt><dd>{lines.length && !valid ? '—' : money(total)}</dd></div></dl>
        {error && !review && <p role="alert" className="inventory-error">{error}</p>}
        <div className="commercial-actions"><button type="button" className="inventory-secondary" onClick={() => setDiscard(true)}>Descartar</button>
          <button type="submit" className="primary-button">{order ? 'Revisar cambios' : 'Finalizar pedido'}</button></div>
      </aside>
    </form>
    {discard && <InventoryConfirm title="¿Descartar el pedido?" description={<p>Se perderán los cambios que todavía no guardaste.</p>}
      confirmLabel="Descartar" onClose={() => setDiscard(false)} onConfirm={onClose} />}
    {review && <Modal title={order ? 'Confirmar cambios' : 'Finalizar pedido'} busy={busy} onClose={() => { setError(''); setReview(false) }}>
      {close => <form onSubmit={submit} aria-busy={busy}>
        <div className="inventory-dialog-body"><strong>{order?.supplier.name ?? options.suppliers.find(row => String(row.id) === supplier)?.name} · {money(total)}</strong>
          <ul className="commercial-list">{lines.map(row => <li key={row.itemId}>{row.quantity} × {row.name}</li>)}</ul>
          {order ? <p>Se conservan los pagos registrados. El saldo se ajustará al nuevo total.</p> : <fieldset className="inventory-fields" disabled={busy}>
            <label className="inventory-field inventory-field-wide">Estado del pago<select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value)}>
              <option value="paid">Ya pagado</option><option value="pending">Pendiente de pago</option></select></label>
            {paymentStatus === 'paid' && total > 0 && <PurchasePayments total={total} />}
          </fieldset>}
          {error && <p role="alert" className="inventory-error">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Volver al pedido</button>
          <button type="submit" className="primary-button" disabled={busy}>Confirmar pedido</button></footer>
      </form>}
    </Modal>}
  </>
}
