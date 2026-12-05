import { useRef, useState } from 'react'
import { decimalInput, money, percent } from '../utils/commercial.js'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import Modal from './Modal.jsx'
import { fileTypes, readSaleFile, readSaleFiles } from '../services/sale-files.js'
import { parseDecimal } from '../validators/form-values.js'

function paymentRow(amount, method) {
  return { id: crypto.randomUUID(), amount, method, file: null }
}

export default function SalePayments({ checkout, debt, cashOpen, sessionId, preferredPayment = 'cash', onSubmit, onClose, inline = false }) {
  const { rows, loadError, reload } = usePaymentMethods()
  const operationKey = useRef(null)
  const [type, setType] = useState(debt || !cashOpen ? 'debt' : 'ticket')
  const total = debt?.balance ?? checkout.total
  const [payments, setPayments] = useState(() => cashOpen && total > 0
    ? [paymentRow(decimalInput(total / 100), preferredPayment)]
    : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [files, setFiles] = useState([])
  const methods = (rows ?? []).filter(method => method.active)
  const methodById = new Map(methods.map(method => [method.id, method]))
  const defaultMethod = methodById.get(preferredPayment) ?? methodById.get('cash')
  const priced = payments.map(payment => {
    const method = methodById.get(payment.method) ?? defaultMethod
    const base = parseDecimal(payment.amount, 2)
    const surcharge = base > 0 && method ? Number((BigInt(base) * BigInt(method.rate) + 5000n) / 10000n) : null
    return { ...payment, method, base, surcharge }
  })
  const validAmounts = priced.every(row => row.surcharge !== null && row.base + row.surcharge <= 999999999999)
  const paid = validAmounts ? priced.reduce((sum, row) => sum + row.base, 0) : null
  const surcharge = validAmounts ? priced.reduce((sum, row) => sum + row.surcharge, 0) : null

  function changeType(value) {
    setError('')
    setType(value)
    setPayments(value === 'ticket' && total ? [paymentRow(decimalInput(total / 100), preferredPayment)] : [])
  }

  function changeRow(id, changes) {
    setError('')
    setPayments(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || (cashOpen && (!rows || loadError))) return
    const debtor = new FormData(event.currentTarget).get('debtor')?.trim()
    if (!debt && type === 'debt' && !debtor) {
      setError('Completá el nombre del deudor.')
      return
    }
    if (!validAmounts) {
      setError('Ingresá importes de pago mayores a cero, con hasta dos decimales y dentro del máximo permitido.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const entries = await Promise.all(priced.map(async ({ amount, method, file }) => ({
        amount, method: method.id, expectedRate: method.rate,
        attachment: file ? await readSaleFile(file) : null,
      })))
      operationKey.current ??= crypto.randomUUID()
      const input = { operationKey: operationKey.current, payments: entries, sessionId }
      const documents = debt ? [] : await readSaleFiles(files)
      const result = debt
        ? await window.mydesk.payDebt({ ...input, saleId: debt.id })
        : await window.mydesk.checkout({ ...input, documents, type, debtor, revision: checkout.revision, expectedTotal: total })
      if (result.ok) onSubmit(result.data)
      else setError(result.message)
    } catch (error) {
      setError(error.message.startsWith('Elegí') ? error.message : 'No se pudo confirmar la operación. Volvé a intentar desde este formulario.')
    } finally {
      setBusy(false)
    }
  }

  const title = debt ? 'Cobrar deuda' : 'Confirmar venta'
  const subtitle = <p className="inventory-meta">{debt ? 'Saldo base' : 'Importe base de la venta'} · {money(total)}</p>
  const paymentTotal = (
    <div className="ticket-payment-total">
      <span>Total a cobrar</span><strong className="sale-accent">{validAmounts ? money(paid + surcharge) : '—'}</strong>
      {validAmounts && <small>{paid > total ? 'Los pagos superan el importe base' : paid === total ? 'Pago completo' : paid > 0 ? 'Pago parcial' : 'Pendiente de cobro'}</small>}
      {validAmounts && paid < total && <small>Saldo pendiente · {money(total - paid)}</small>}
    </div>
  )
  const feedback = error && <p className="inventory-error" role="alert">{error}</p>
  const form = (requestClose, markChanged) => <form onSubmit={submit} aria-busy={busy}>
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
            {!debt && (
              <label className="inventory-field">{type === 'debt' ? 'Nombre del deudor' : 'Cliente (opcional)'}
                <input name="debtor" maxLength={120} placeholder="Ingresá el nombre" required={type === 'debt'} />
              </label>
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
                        inputMode="decimal" maxLength={13} placeholder="0,00" required />
                    </label>
                    <p className="commercial-muted inventory-field-wide">
                      Recargo {percent(payment.method?.rate ?? 0)}{payment.surcharge !== null && ` · ${money(payment.surcharge)} · A cobrar ${money(payment.base + payment.surcharge)}`}
                    </p>
                    <details className="sale-extras inventory-field-wide">
                      <summary>Comprobante del pago{payment.file && ' · Seleccionado'}</summary>
                      <label className="inventory-field">PDF o imagen
                        <input type="file" accept={fileTypes} onChange={event => changeRow(payment.id, { file: event.target.files[0] })} />
                      </label>
                    </details>
                    <button type="button" className="inventory-quiet" onClick={() => {
                      markChanged()
                      setPayments(previous => previous.filter(row => row.id !== payment.id))
                    }}>Quitar pago</button>
                  </fieldset>
                ))}
                <button type="button" className="inventory-secondary" disabled={payments.length >= 10} onClick={() => {
                  markChanged()
                  setPayments(previous => [...previous, paymentRow(validAmounts && paid < total ? decimalInput((total - paid) / 100) : '', preferredPayment)])
                }}>Agregar pago</button>
                {validAmounts && <p className="commercial-muted">Base de los pagos {money(paid)} · Recargo total {money(surcharge)}</p>}
              </div>
            )}
          </fieldset>
          {!debt && <details className="sale-extras">
            <summary>Documentos de la venta{files.length > 0 && ` · ${files.length} seleccionados`}</summary>
            <label className="inventory-field">PDF o imágenes <input type="file" accept={fileTypes} multiple disabled={busy}
              onChange={event => setFiles([...event.target.files])} /></label>
          </details>}
          {!inline && <>{paymentTotal}{feedback}</>}
        </div>
        <footer className="inventory-dialog-footer">
          {inline && <>{paymentTotal}{feedback}</>}
          <div className="commercial-actions ticket-payment-buttons">
            <button type="button" className="inventory-secondary" onClick={requestClose} disabled={busy}>{inline ? 'Volver al carrito' : 'Cancelar'}</button>
            <button type="submit" className="primary-button" disabled={busy || (cashOpen && (!rows || loadError))}>
              {busy ? 'Confirmando…' : (debt ? 'Registrar cobro' : 'Confirmar venta')}
            </button>
          </div>
        </footer>
      </form>
  return inline ? <div className="ticket-payment-panel"><h2>{title}</h2>{subtitle}{form(onClose, () => {})}</div>
    : <Modal title={title} busy={busy} onClose={onClose} warnOnChanges subtitle={subtitle}>{form}</Modal>
}
