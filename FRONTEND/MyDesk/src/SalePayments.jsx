import { useEffect, useRef, useState } from 'react'
import { decimalInput, methods, money } from './commercial.js'

function paymentRow(amount, method) {
  return { id: crypto.randomUUID(), amount, method, file: null }
}

export default function SalePayments({ checkout, debt, cashOpen, preferredPayment = 'cash', onSubmit, onClose }) {
  const dialogRef = useRef(null)
  const operationKey = useRef(null)
  const [type, setType] = useState(debt || !cashOpen ? 'debt' : 'ticket')
  const [payments, setPayments] = useState(() => cashOpen
    ? [paymentRow(decimalInput((debt?.balance ?? checkout?.total ?? 0) / 100), preferredPayment)]
    : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const total = debt?.balance ?? checkout.total
  const showRows = cashOpen
  const paid = payments.reduce((sum, row) => sum + Math.round(Number(row.amount.replace(',', '.')) * 100), 0)

  useEffect(() => {
    const node = dialogRef.current
    node.showModal()
    return () => node.close()
  }, [])

  function close() {
    dialogRef.current.close()
    onClose()
  }

  function changeType(value) {
    setType(value)
    setPayments(value === 'ticket' && total ? [paymentRow(decimalInput(total / 100), preferredPayment)] : [])
  }

  function changeRow(id, changes) {
    setPayments(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const debtor = new FormData(event.currentTarget).get('debtor')
    setBusy(true)
    setError('')
    try {
      if (payments.some(row => row.file?.size > 5 * 1024 * 1024)) {
        setError('Cada comprobante debe pesar hasta 5 MB.')
        return
      }
      const entries = await Promise.all(payments.map(async ({ amount, method, file }) => ({
        amount, method, attachment: file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null,
      })))
      operationKey.current ??= crypto.randomUUID()
      const input = { operationKey: operationKey.current, payments: entries }
      const result = debt
        ? await window.mydesk.payDebt({ ...input, saleId: debt.id })
        : await window.mydesk.checkout({ ...input, type, debtor, revision: checkout.revision, expectedTotal: total })
      if (result.ok) {
        dialogRef.current.close()
        onSubmit(result.data)
      } else setError(result.message)
    } catch {
      setError('No se pudo confirmar la operación. Volvé a intentar desde este formulario.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="inventory-dialog" aria-labelledby="sale-payment-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close() }}>
      <form onSubmit={submit} aria-busy={busy}>
        <header className="inventory-dialog-header">
          <h2 id="sale-payment-title">{debt ? 'Cobrar deuda' : 'Confirmar venta'}</h2>
          <p className="inventory-meta">{debt ? 'Saldo' : 'Total'} · {money(total)}</p>
        </header>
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
            {showRows && (
              <div className="inventory-field-wide">
                {payments.map((payment, index) => (
                  <fieldset key={payment.id} className="inventory-fields inventory-variant">
                    <legend>Pago {index + 1}</legend>
                    <label className="inventory-field">
                      Medio de pago
                      <select value={payment.method} onChange={event => changeRow(payment.id, { method: event.target.value })}>
                        {methods.map(([method, label]) => <option value={method} key={method}>{label}</option>)}
                      </select>
                    </label>
                    <label className="inventory-field">
                      Importe (ARS)
                      <input value={payment.amount} onChange={event => changeRow(payment.id, { amount: event.target.value })}
                        inputMode="decimal" maxLength={13} required />
                    </label>
                    <label className="inventory-field inventory-field-wide">
                      Comprobante PDF, PNG o JPG (opcional)
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={event => changeRow(payment.id, { file: event.target.files[0] })} />
                    </label>
                    <button type="button" className="inventory-quiet" onClick={() => setPayments(previous => previous.filter(row => row.id !== payment.id))}>Quitar pago</button>
                  </fieldset>
                ))}
                <button type="button" className="inventory-secondary" disabled={payments.length >= 10}
                  onClick={() => setPayments(previous => [...previous, paymentRow(
                    decimalInput(Number.isFinite(paid) ? Math.max(0, total - paid) / 100 : 0), preferredPayment,
                  )])}>Agregar pago</button>
                {Number.isFinite(paid) && <p className="commercial-muted">Pagos {money(paid)} · Saldo {money(total - paid)}</p>}
              </div>
            )}
          </fieldset>
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" onClick={close} disabled={busy}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Confirmando…' : (debt ? 'Registrar cobro' : 'Registrar venta')}</button>
        </footer>
      </form>
    </dialog>
  )
}
