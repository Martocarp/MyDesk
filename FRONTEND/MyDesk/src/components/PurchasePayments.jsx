import { useState } from 'react'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import { decimalInput, money } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

export default function PurchasePayments({ total, single }) {
  const { rows: methods, loadError, reload } = usePaymentMethods()
  const [payments, setPayments] = useState(() => [{ id: crypto.randomUUID(), amount: decimalInput(total / 100) }])
  const available = methods?.filter(method => method.active && ['cash', 'transfer'].includes(method.ledgerMethod))
  const assigned = payments.reduce((sum, row) => sum + (parseDecimal(row.amount, 2) ?? 0), 0)
  if (loadError) return <p role="alert" className="inventory-error">No se pudieron cargar las formas de pago. <button type="button" className="inventory-quiet" onClick={reload}>Reintentar</button></p>
  if (!available) return <p role="status">Cargando formas de pago…</p>
  return <fieldset className="inventory-fields inventory-field-wide">
    <legend>{single ? 'Forma de devolución' : 'Formas de pago'}</legend>
    {payments.map((row, index) => <div className="purchase-payment inventory-field-wide" key={row.id}>
      <label className="inventory-field">Medio {index + 1}<select name="purchaseMethod" required>
        {available.map(method => <option value={method.id} key={method.id}>{method.name}</option>)}
      </select></label>
      <label className="inventory-field">Importe (ARS)<input name="purchaseAmount" inputMode="decimal" placeholder="0,00" maxLength={13}
        value={row.amount} required onChange={event => setPayments(previous => previous.map(entry => entry.id === row.id ? { ...entry, amount: event.target.value } : entry))} /></label>
      {payments.length > 1 && <button type="button" className="inventory-quiet inventory-remove"
        onClick={() => setPayments(previous => previous.filter(entry => entry.id !== row.id))}>Quitar pago</button>}
    </div>)}
    {!single && <button type="button" className="inventory-secondary" onClick={() => setPayments(previous => [...previous, {
      id: crypto.randomUUID(), amount: assigned < total ? decimalInput((total - assigned) / 100) : '',
    }])}>Agregar pago</button>}
    <p className="inventory-meta inventory-field-wide">Asignado {money(assigned)} de {money(total)}.</p>
  </fieldset>
}
