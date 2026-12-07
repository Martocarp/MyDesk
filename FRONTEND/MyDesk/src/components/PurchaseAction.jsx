import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useRef, useState } from 'react'
import Modal from './Modal.jsx'
import PurchasePayments from './PurchasePayments.jsx'
import { decimalInput, money, quantity } from '../utils/commercial.js'
import { purchasePayments } from '../utils/purchases.js'
import { parseDecimal } from '../validators/form-values.js'

export default function PurchaseAction({ action, onClose, onSaved }) {
  useLanguage()
  const { kind, order, receipt } = action
  const [selected, setSelected] = useState({})
  const [shipping, setShipping] = useState('0')
  const [paymentStatus, setPaymentStatus] = useState('paid')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(null)
  const shippingCents = parseDecimal(shipping, 2)
  const titles = { receive: t('common.record_receipt'), payment: t('common.record_payment'), shipping: t('purchaseaction.pay_shipping'), refund: t('common.record_refund'),
    cancel: order.received ? t('purchaseaction.finalize_incomplete_receipt') : t('purchaseaction.cancel_order') }
  const total = kind === 'refund' ? order.refund : kind === 'shipping' ? receipt.due : order.balance

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    const base = { id: order.id, revision: order.revision, operationKey: key.current }
    const payments = purchasePayments(fields)
    try {
      let result
      if (kind === 'cancel') result = await window.mydesk.cancelPurchase({ ...base, reason: fields.get('reason') })
      else if (kind === 'receive') result = await window.mydesk.receivePurchase({ ...base, shipping, paymentStatus, payments,
        lines: Object.entries(selected).map(([itemId, quantity]) => ({ itemId: Number(itemId), quantity })) })
      else result = await window.mydesk.settlePurchase({ ...base, kind, receiptId: receipt?.id, payments })
      if (result.ok) onSaved(result.data)
      else setError(responseMessage(result))
    } catch { setError(message('purchaseaction.could_not_complete_the_operation_try_again')) }
    finally { setBusy(false) }
  }

  return <Modal title={titles[kind]} subtitle={<p className="inventory-meta">{t('purchaseaction.order')}{order.id} · {order.supplier.name}</p>}
    busy={busy} onClose={onClose} warnOnChanges>
    {close => <form onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          {kind === 'receive' ? <>
            <div className="inventory-field-wide purchase-reception">
              {order.lines.map(row => {
                const pending = row.quantity - row.received - row.canceled
                const marked = Object.hasOwn(selected, row.itemId)
                const received = marked ? parseDecimal(selected[row.itemId], row.fractional ? 3 : 0) : 0
                const units = received === null ? null : received * (row.fractional ? 1 : 1000)
                return <div className="purchase-reception-row" key={row.itemId}>
                  <label><input type="checkbox" checked={marked} disabled={!pending} onChange={event => {
                    const checked = event.target.checked
                    setSelected(previous => {
                      const next = { ...previous }
                      if (checked) next[row.itemId] = decimalInput(pending / 1000)
                      else delete next[row.itemId]
                      return next
                    })
                  }} /> <strong>{row.name}</strong></label>
                  <span>{t('purchaseaction.ordered') + ' '}{quantity(row.quantity)}{' ' + t('purchaseaction.received') + ' '}{quantity(row.received)}{' ' + t('purchaseaction.remaining') + ' '}{units === null ? '—' : quantity(Math.max(0, pending - units))}</span>
                  {marked && <label className="inventory-field">{t('purchaseaction.received_now')}<input inputMode="decimal" value={selected[row.itemId]}
                    required maxLength={14} onChange={event => setSelected(previous => ({ ...previous, [row.itemId]: event.target.value }))} /></label>}
                </div>
              })}
            </div>
            <label className="inventory-field">{t('purchaseaction.shipping_cost_ars')}<input inputMode="decimal" value={shipping} placeholder="0,00" maxLength={13} required onChange={event => setShipping(event.target.value)} /></label>
            {shippingCents > 0 && <><label className="inventory-field">{t('purchaseaction.shipping_payment')}<select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value)}>
              <option value="paid">{t('purchaseaction.already_paid')}</option><option value="pending">{t('common.payment_pending')}</option></select></label>
              {paymentStatus === 'paid' && <PurchasePayments key={shippingCents} total={shippingCents} single />}</>}
          </> : kind === 'cancel' ? <>
            <p className="inventory-field-wide">{order.received ? t('purchaseaction.outstanding_units_will_be_canceled_stock_already_received_will_remain_recor') : t('purchaseaction.the_order_and_its_outstanding_obligation_will_be_canceled')}
              {order.paid > 0 && t('purchaseaction.any_credit_due_will_be_recorded_as_a_pending_refund')}</p>
            <label className="inventory-field inventory-field-wide">{t('common.reason')}<textarea name="reason" placeholder={t('purchaseaction.enter_the_reason')} maxLength={250} required autoFocus /></label>
          </> : <><p className="inventory-field-wide">{t('purchaseaction.outstanding_amount') + ' '}<strong>{money(total)}</strong></p>
            <PurchasePayments total={total} single={kind !== 'payment'} /></>}
        </fieldset>
        {error && <p role="alert" className="inventory-error">{display(error)}</p>}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>{t('purchaseaction.back')}</button>
        <button type="submit" className={kind === 'cancel' ? 'inventory-danger' : 'primary-button'} disabled={busy}>{busy ? t('common.saving') : t('purchaseaction.confirm')}</button></footer>
    </form>}
  </Modal>
}
