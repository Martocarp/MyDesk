import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { methods, money, quantity, timestamp } from '../utils/commercial.js'
import { purchaseFinancialLabel, receptionLabels } from '../utils/purchases.js'

const events = { create: 'Pedido registrado', edit: 'Pedido editado', receive: 'Recepción registrada', settle: 'Movimiento financiero', cancel: 'Cancelación de unidades' }
const names = Object.fromEntries(methods)

export default function PurchaseDetail({ id, onClose, onAction, onEdit }) {
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    window.mydesk.getPurchase({ id }).then(result => {
      if (!current) return
      if (result.ok) setOrder(result.data)
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo consultar el pedido.') })
    return () => { current = false }
  }, [id])

  async function exportPdf() {
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.exportPurchasePdf({ id })
      if (!result.ok) setError(result.message)
    } catch { setError('No se pudo guardar el PDF.') }
    finally { setBusy(false) }
  }

  const open = order && ['pending', 'partial'].includes(order.status)
  return <Modal title={`Pedido #${id}`} subtitle={order && <p className="inventory-meta">{order.supplier.name} · {timestamp(order.createdAt)}</p>}
    onClose={onClose} busy={busy}>
    {close => <><div className="inventory-dialog-body">
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!order && !error && <p role="status">Cargando pedido…</p>}
      {order && <>
        <p>{receptionLabels[order.status]} · {purchaseFinancialLabel(order)}</p>
        <p>{[order.supplier.taxId, order.supplier.email, order.supplier.phone].filter(Boolean).join(' · ')}</p>
        {order.note && <p>{order.note}</p>}
        <dl className="commercial-grid commercial-totals">
          {[['Mercadería', order.total], ['Pendiente de mercadería', order.balance], ['Envíos pendientes', order.shippingDue], ['Reintegro pendiente', order.refund]]
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
        </dl>
        <h3>Productos</h3><div className="purchase-table"><table className="transaction-table"><thead><tr>
          <th>Producto</th><th>Solicitado</th><th>Recibido</th><th>Cancelado</th><th>Costo unitario</th>
        </tr></thead><tbody>{order.lines.map(row => <tr key={row.itemId}><td>{row.name}<small>{[row.brand, row.sku].filter(Boolean).join(' · ')}</small></td>
          <td>{quantity(row.quantity)}</td><td>{quantity(row.received)}</td><td>{quantity(row.canceled)}</td><td>{money(row.unitCost)}</td></tr>)}</tbody></table></div>
        <h3>Recepciones</h3>{!order.receipts.length && <p className="commercial-muted">Todavía no hay recepciones.</p>}
        {order.receipts.map(receipt => <details key={receipt.id} className="purchase-detail-line">
          <summary>Recepción #{receipt.id} · {timestamp(receipt.createdAt)} · Envío {money(receipt.shipping)}{receipt.due > 0 && ' pendiente'}</summary>
          <ul className="commercial-list">{receipt.lines.map(row => <li key={row.itemId}>{quantity(row.quantity)} × {row.name} · Envío asignado {money(row.shipping)} · Costo promedio {money(row.cost)} · Movimiento #{row.movementId}</li>)}</ul>
          {onAction && receipt.due > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'shipping', order, receipt })}>Pagar el envío</button>}
        </details>)}
        <h3>Pagos y reintegros</h3>{!order.payments.length && <p className="commercial-muted">Todavía no hay pagos.</p>}
        <ul className="commercial-list">{order.payments.map(row => <li key={row.id}>
          {row.direction > 0 ? 'Reintegro' : row.receiptId ? `Envío de recepción #${row.receiptId}` : 'Mercadería'} · {money(row.amount)} · {row.methodName ?? names[row.method]} · {timestamp(row.createdAt)}
        </li>)}</ul>
        <h3>Actividad</h3>{order.events.map((event, index) => <details className="purchase-detail-line" key={`${event.kind}-${index}`}>
          <summary>{events[event.kind]} · {timestamp(event.createdAt)}</summary>
          {event.snapshot.reason && <p>{event.snapshot.reason}</p>}
          {event.snapshot.note && <p>{event.snapshot.note}</p>}
          {event.snapshot.total !== undefined && <p>Total registrado {money(event.snapshot.total)}</p>}
          {event.snapshot.lines && <ul className="commercial-list">{event.snapshot.lines.map(row => <li key={row.itemId}>
            {quantity(row.quantity)} × {row.name} · {money(row.unitCost)} por unidad</li>)}</ul>}
          {event.snapshot.receiptId && <p>Recepción #{event.snapshot.receiptId}</p>}
        </details>)}
      </>}
    </div><footer className="inventory-dialog-footer">
      <button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Cerrar</button>
      {order && <button type="button" className="inventory-secondary" disabled={busy} onClick={exportPdf}>Descargar PDF</button>}
      {onEdit && order?.status === 'pending' && <button type="button" className="inventory-secondary" onClick={() => onEdit(order)}>Editar pedido</button>}
      {onAction && order?.balance > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'payment', order })}>Registrar pago</button>}
      {onAction && order?.refund > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'refund', order })}>Registrar reintegro</button>}
      {onAction && open && <>
        <button type="button" className="inventory-primary primary-button" onClick={() => onAction({ kind: 'receive', order })}>Registrar recepción</button>
        <button type="button" className="inventory-danger" onClick={() => onAction({ kind: 'cancel', order })}>{order.received ? 'Finalizar incompleto' : 'Cancelar pedido'}</button>
      </>}
    </footer></>}
  </Modal>
}
