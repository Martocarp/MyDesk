import { paymentLabel } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useState } from 'react'
import Modal from './Modal.jsx'
import { money, quantity, timestamp } from '../utils/commercial.js'
import { purchaseFinancialLabel, receptionLabels } from '../utils/purchases.js'

const events = () => ({ create: t('purchasedetail.order_recorded'), edit: t('purchasedetail.order_edited'), receive: t('purchasedetail.receipt_recorded'), settle: t('purchasedetail.financial_movement'), cancel: t('purchasedetail.unit_cancellation') })

export default function PurchaseDetail({ id, onClose, onAction, onEdit }) {
  useLanguage()
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    window.mydesk.getPurchase({ id }).then(result => {
      if (!current) return
      if (result.ok) setOrder(result.data)
      else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('purchasedetail.could_not_load_the_order')) })
    return () => { current = false }
  }, [id])

  async function exportPdf() {
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.exportPurchasePdf({ id })
      if (!result.ok) setError(responseMessage(result))
    } catch { setError(message('purchasedetail.could_not_save_the_pdf')) }
    finally { setBusy(false) }
  }

  const open = order && ['pending', 'partial'].includes(order.status)
  return <Modal title={t('purchasedetail.order_v1', { v1: id })} subtitle={order && <p className="inventory-meta">{order.supplier.name} · {timestamp(order.createdAt)}</p>}
    onClose={onClose} busy={busy}>
    {close => <><div className="inventory-dialog-body">
      {error && <p role="alert" className="inventory-error">{display(error)}</p>}
      {!order && !error && <p role="status">{t('purchasedetail.loading_order')}</p>}
      {order && <>
        <p>{receptionLabels()[order.status]} · {purchaseFinancialLabel(order)}</p>
        <p>{[order.supplier.taxId, order.supplier.email, order.supplier.phone].filter(Boolean).join(' · ')}</p>
        {order.note && <p>{order.note}</p>}
        <dl className="commercial-grid commercial-totals">
          {[[t('purchases.merchandise'), order.total], [t('purchasedetail.merchandise_pending'), order.balance], [t('purchasedetail.outstanding_shipping_payments'), order.shippingDue], [t('purchasedetail.refund_pending'), order.refund]]
            .map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}
        </dl>
        <h3>{t('common.products')}</h3><div className="purchase-table"><table className="transaction-table"><thead><tr>
          <th>{t('common.product')}</th><th>{t('purchasedetail.ordered')}</th><th>{t('purchasedetail.received')}</th><th>{t('purchasedetail.canceled')}</th><th>{t('common.unit_cost')}</th>
        </tr></thead><tbody>{order.lines.map(row => <tr key={row.itemId}><td>{row.name}<small>{[row.brand, row.sku].filter(Boolean).join(' · ')}</small></td>
          <td>{quantity(row.quantity)}</td><td>{quantity(row.received)}</td><td>{quantity(row.canceled)}</td><td>{money(row.unitCost)}</td></tr>)}</tbody></table></div>
        <h3>{t('purchasedetail.receipts')}</h3>{!order.receipts.length && <p className="commercial-muted">{t('purchasedetail.no_receipts_yet')}</p>}
        {order.receipts.map(receipt => <details key={receipt.id} className="purchase-detail-line">
          <summary>{t('purchasedetail.receipt')}{receipt.id} · {timestamp(receipt.createdAt)}{' ' + t('purchasedetail.shipping') + ' '}{money(receipt.shipping)}{receipt.due > 0 && t('purchasedetail.pending')}</summary>
          <ul className="commercial-list">{receipt.lines.map(row => <li key={row.itemId}>{quantity(row.quantity)} × {row.name}{' ' + t('purchasedetail.allocated_shipping') + ' '}{money(row.shipping)}{' ' + t('purchasedetail.average_cost') + ' '}{money(row.cost)}{' ' + t('purchasedetail.movement')}{row.movementId}</li>)}</ul>
          {onAction && receipt.due > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'shipping', order, receipt })}>{t('purchaseaction.pay_shipping')}</button>}
        </details>)}
        <h3>{t('purchasedetail.payments_and_refunds')}</h3>{!order.payments.length && <p className="commercial-muted">{t('purchasedetail.no_payments_yet')}</p>}
        <ul className="commercial-list">{order.payments.map(row => <li key={row.id}>
          {row.direction > 0 ? t('purchases.refund') : row.receiptId ? t('purchasedetail.shipping_for_receipt_v1', { v1: row.receiptId }) : t('purchases.merchandise')} · {money(row.amount)} · {paymentLabel(row)} · {timestamp(row.createdAt)}
        </li>)}</ul>
        <h3>{t('purchasedetail.activity')}</h3>{order.events.map((event, index) => <details className="purchase-detail-line" key={`${event.kind}-${index}`}>
          <summary>{events()[event.kind]} · {timestamp(event.createdAt)}</summary>
          {event.snapshot.reason && <p>{display(responseMessage(event.snapshot, 'reason'))}</p>}
          {event.snapshot.note && <p>{event.snapshot.note}</p>}
          {event.snapshot.total !== undefined && <p>{t('purchasedetail.recorded_total') + ' '}{money(event.snapshot.total)}</p>}
          {event.snapshot.lines && <ul className="commercial-list">{event.snapshot.lines.map(row => <li key={row.itemId}>
            {quantity(row.quantity)} × {row.name} · {money(row.unitCost)}{' ' + t('purchasedetail.per_unit')}</li>)}</ul>}
          {event.snapshot.receiptId && <p>{t('purchasedetail.receipt')}{event.snapshot.receiptId}</p>}
        </details>)}
      </>}
    </div><footer className="inventory-dialog-footer">
      <button type="button" className="inventory-secondary" disabled={busy} onClick={close}>{t('common.close')}</button>
      {order && <button type="button" className="inventory-secondary" disabled={busy} onClick={exportPdf}>{t('purchasedetail.download_pdf')}</button>}
      {onEdit && order?.status === 'pending' && <button type="button" className="inventory-secondary" onClick={() => onEdit(order)}>{t('purchasedetail.edit_order')}</button>}
      {onAction && order?.balance > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'payment', order })}>{t('common.record_payment')}</button>}
      {onAction && order?.refund > 0 && <button type="button" className="inventory-secondary" onClick={() => onAction({ kind: 'refund', order })}>{t('common.record_refund')}</button>}
      {onAction && open && <>
        <button type="button" className="inventory-primary primary-button" onClick={() => onAction({ kind: 'receive', order })}>{t('common.record_receipt')}</button>
        <button type="button" className="inventory-danger" onClick={() => onAction({ kind: 'cancel', order })}>{order.received ? t('purchasedetail.finalize_incomplete_order') : t('purchaseaction.cancel_order')}</button>
      </>}
    </footer></>}
  </Modal>
}
