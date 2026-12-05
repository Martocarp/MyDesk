import { useRef, useState } from 'react'
import Modal from './Modal.jsx'
import PurchasePayments from './PurchasePayments.jsx'
import { decimalInput, money, quantity } from '../utils/commercial.js'
import { purchasePayments } from '../utils/purchases.js'
import { parseDecimal } from '../validators/form-values.js'

export default function PurchaseAction({ action, onClose, onSaved }) {
  const { kind, order, receipt } = action
  const [selected, setSelected] = useState({})
  const [shipping, setShipping] = useState('0')
  const [paymentStatus, setPaymentStatus] = useState('paid')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(null)
  const shippingCents = parseDecimal(shipping, 2)
  const titles = { receive: 'Registrar recepción', payment: 'Registrar pago', shipping: 'Pagar el envío', refund: 'Registrar reintegro',
    cancel: order.received ? 'Finalizar recepción incompleta' : 'Cancelar pedido' }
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
      else setError(result.message)
    } catch { setError('No se pudo completar la operación. Volvé a intentar.') }
    finally { setBusy(false) }
  }

  return <Modal title={titles[kind]} subtitle={<p className="inventory-meta">Pedido #{order.id} · {order.supplier.name}</p>}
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
                  <span>Solicitadas {quantity(row.quantity)} · Recibidas {quantity(row.received)} · Restantes {units === null ? '—' : quantity(Math.max(0, pending - units))}</span>
                  {marked && <label className="inventory-field">Recibidas ahora<input inputMode="decimal" value={selected[row.itemId]}
                    required maxLength={14} onChange={event => setSelected(previous => ({ ...previous, [row.itemId]: event.target.value }))} /></label>}
                </div>
              })}
            </div>
            <label className="inventory-field">Costo del envío (ARS)<input inputMode="decimal" value={shipping} placeholder="0,00" maxLength={13} required onChange={event => setShipping(event.target.value)} /></label>
            {shippingCents > 0 && <><label className="inventory-field">Pago del envío<select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value)}>
              <option value="paid">Ya pagado</option><option value="pending">Pendiente de pago</option></select></label>
              {paymentStatus === 'paid' && <PurchasePayments key={shippingCents} total={shippingCents} single />}</>}
          </> : kind === 'cancel' ? <>
            <p className="inventory-field-wide">{order.received ? 'Se cancelarán las unidades pendientes. El stock ya recibido quedará registrado.' : 'Se cancelarán el pedido y su obligación pendiente.'}
              {order.paid > 0 && ' Si queda un importe a favor, se registrará como reintegro pendiente.'}</p>
            <label className="inventory-field inventory-field-wide">Motivo<textarea name="reason" placeholder="Escribí el motivo" maxLength={250} required autoFocus /></label>
          </> : <><p className="inventory-field-wide">Importe pendiente · <strong>{money(total)}</strong></p>
            <PurchasePayments total={total} single={kind !== 'payment'} /></>}
        </fieldset>
        {error && <p role="alert" className="inventory-error">{error}</p>}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Volver</button>
        <button type="submit" className={kind === 'cancel' ? 'inventory-danger' : 'primary-button'} disabled={busy}>{busy ? 'Guardando…' : 'Confirmar'}</button></footer>
    </form>}
  </Modal>
}
