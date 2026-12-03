import { useRef, useState } from 'react'
import { decimalInput, money, percent } from './commercial.js'
import usePaymentMethods from './usePaymentMethods.js'
import Modal from './Modal.jsx'

function paymentRow(amount, method) {
  return { id: crypto.randomUUID(), amount, method, file: null }
}

export default function SalePayments({ checkout, debt, cashOpen, preferredPayment = 'cash', onSubmit, onClose }) {
  const { rows, loadError, reload } = usePaymentMethods()
  const operationKey = useRef(null)
  const [type, setType] = useState(debt || !cashOpen ? 'debt' : 'ticket')
  const [payments, setPayments] = useState(() => cashOpen
    ? [paymentRow(decimalInput((debt?.balance ?? checkout?.total ?? 0) / 100), preferredPayment)]
    : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = debt?.balance ?? checkout.total
  const methods = (rows ?? []).filter(method => method.active)
  const methodById = new Map(methods.map(method => [method.id, method]))
  const defaultMethod = methodById.get(preferredPayment) ?? methodById.get('cash')
  const priced = payments.map(payment => {
    const method = methodById.get(payment.method) ?? defaultMethod
    const valid = /^\d{1,10}(?:[,.]\d{1,2})?$/.test(payment.amount.trim())
    const base = valid ? Math.round(Number(payment.amount.replace(',', '.')) * 100) : 0
    const surcharge = method ? Number((BigInt(base) * BigInt(method.rate) + 5000n) / 10000n) : 0
    return { ...payment, method, base, surcharge }
  })
  const paid = priced.reduce((sum, row) => sum + row.base, 0)
  const surcharge = priced.reduce((sum, row) => sum + row.surcharge, 0)

  function changeType(value) {
    setType(value)
    setPayments(value === 'ticket' && total ? [paymentRow(decimalInput(total / 100), preferredPayment)] : [])
  }

  function changeRow(id, changes) {
    setPayments(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || (cashOpen && (!rows || loadError))) return
    const debtor = new FormData(event.currentTarget).get('debtor')
    setBusy(true)
    setError('')
    try {
      if (payments.some(row => row.file?.size > 5 * 1024 * 1024)) {
        setError('Cada comprobante debe pesar hasta 5 MB.')
        return
      }
      const entries = await Promise.all(priced.map(async ({ amount, method, file }) => ({
        amount, method: method.id, expectedRate: method.rate,
        attachment: file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null,
      })))
      operationKey.current ??= crypto.randomUUID()
      const input = { operationKey: operationKey.current, payments: entries }
      const result = debt
        ? await window.mydesk.payDebt({ ...input, saleId: debt.id })
        : await window.mydesk.checkout({ ...input, type, debtor, revision: checkout.revision, expectedTotal: total })
      if (result.ok) onSubmit(result.data)
      else setError(result.message)
    } catch {
      setError('No se pudo confirmar la operación. Volvé a intentar desde este formulario.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={debt ? 'Cobrar deuda' : 'Confirmar venta'} busy={busy} onClose={onClose} warnOnChanges
      subtitle={<p className="inventory-meta">{debt ? 'Saldo base' : 'Importe base de la venta'} · {money(total)}</p>}>
      {(requestClose, markChanged) => <form onSubmit={submit} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset disabled={busy} className="inventory-fields">
            {!debt && (
              <label className="inventory-field">
                Tipo de venta
                <select value={type} onChange={(event) => changeType(event.target.value)}>
                  <option value="ticket" disabled={!cashOpen}>Ticket cobrado</option>
                  <option value="debt">Venta a cuenta</option>
                </select>
              </label>
            )}
            {!debt && type === 'debt' && (
              <label className="inventory-field">Nombre del deudor<input name="debtor" maxLength={120} required /></label>
            )}
            {!cashOpen && <p className="commercial-muted inventory-field-wide">Caja está cerrada. Podés registrar una venta a cuenta sin cobro inicial.</p>}
            {cashOpen && !rows && !loadError && <p role="status">Cargando formas de pago…</p>}
            {cashOpen && loadError && <p role="alert" className="inventory-error">No se pudieron cargar las formas de pago. <button
              type="button" className="inventory-quiet" onClick={reload}>Volver a intentar</button></p>}
            {cashOpen && rows && (
              <div className="inventory-field-wide">
                {priced.map((payment, index) => (
                  <fieldset key={payment.id} className="inventory-fields inventory-variant">
                    <legend>Pago {index + 1}</legend>
                    <label className="inventory-field">
                      Forma de pago
                      <select value={payment.method?.id} onChange={event => changeRow(payment.id, { method: event.target.value })}>
                        {methods.map(method => <option value={method.id} key={method.id}>{method.name}</option>)}
                      </select>
                    </label>
                    <label className="inventory-field">
                      Importe base (ARS)
                      <input value={payment.amount} onChange={event => changeRow(payment.id, { amount: event.target.value })}
                        inputMode="decimal" maxLength={13} required />
                    </label>
                    <p className="commercial-muted inventory-field-wide">
                      Recargo {percent(payment.method?.rate ?? 0)} · {money(payment.surcharge)} · A cobrar {money(payment.base + payment.surcharge)}
                    </p>
                    <label className="inventory-field inventory-field-wide">
                      Comprobante PDF, PNG o JPG (opcional)
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={event => changeRow(payment.id, { file: event.target.files[0] })} />
                    </label>
                    <button type="button" className="inventory-quiet" onClick={() => {
                      markChanged()
                      setPayments(previous => previous.filter(row => row.id !== payment.id))
                    }}>Quitar pago</button>
                  </fieldset>
                ))}
                <button type="button" className="inventory-secondary" disabled={payments.length >= 10} onClick={() => {
                  markChanged()
                  setPayments(previous => [...previous, paymentRow(decimalInput(Math.max(0, total - paid) / 100), preferredPayment)])
                }}>Agregar pago</button>
                <p className="commercial-muted">Base de los pagos {money(paid)} · Recargo total {money(surcharge)}
                  {' · '}<strong>Total a cobrar {money(paid + surcharge)}</strong>
                  {(debt || type === 'debt') && <> · Saldo pendiente {money(Math.max(0, total - paid))}</>}
                </p>
              </div>
            )}
          </fieldset>
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" onClick={requestClose} disabled={busy}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={busy || (cashOpen && (!rows || loadError))}>
            {busy ? 'Confirmando…' : (debt ? 'Registrar cobro' : 'Registrar venta')}
          </button>
        </footer>
      </form>}
    </Modal>
  )
}
