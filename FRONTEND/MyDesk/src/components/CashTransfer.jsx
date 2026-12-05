import { useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { parseDecimal } from '../validators/form-values.js'

export default function CashTransfer({ snapshot, formatMoney, onClose, onSaved }) {
  const [from, setFrom] = useState('transfer')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(null)
  const { available, active } = snapshot
  const origin = Math.max(0, from === 'cash' ? Math.min(available.physical, active?.expected ?? 0) : available.virtual)
  const cents = parseDecimal(amount, 2)
  const valid = cents !== null && cents > 0 && cents <= origin
  const delta = valid ? (from === 'cash' ? cents : -cents) : 0

  async function submit(event) {
    event.preventDefault()
    if (busy || !active) return
    if (!valid) { setError('Ingresá un importe mayor a cero que no supere el saldo disponible de origen.'); return }
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.transferCash({ from, amount, sessionId: active.id, operationKey: key.current })
      if (result.ok) onSaved()
      else setError(result.message)
    } catch { setError('No se pudo confirmar el traslado. Volvé a intentar.') }
    finally { setBusy(false) }
  }

  return <Modal title="Traslado interno" compact busy={busy} onClose={onClose} warnOnChanges>
    {close => <form onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        {!active && <p className="inventory-error" role="alert">Abrí Caja para que el traslado quede registrado en la sesión.</p>}
        <fieldset className="inventory-fields inventory-fields-single" disabled={busy || !active}>
          <label className="inventory-field">Dirección del traslado<select value={from} onChange={event => { setFrom(event.target.value); setError('') }}>
            <option value="transfer">Transferencia a efectivo</option><option value="cash">Efectivo a transferencia</option>
          </select></label>
          <label className="inventory-field">Importe a trasladar<input inputMode="decimal" value={amount} placeholder="0,00" maxLength={13} required
            onChange={event => { setAmount(event.target.value); setError('') }} /></label>
          <p className="inventory-meta">Disponible en origen · {formatMoney(origin)}</p>
        </fieldset>
        <dl className="commercial-grid commercial-totals">
          {[['Virtual', available.virtual + delta], ['Efectivo', available.physical - delta], ['Total', available.total]].map(([label, value]) =>
            <div key={label}><dt>{label} resultante</dt><dd>{formatMoney(value)}</dd></div>)}
        </dl>
        {error && <p className="inventory-error" role="alert">{error}</p>}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={busy || !active}>Confirmar traslado</button></footer>
    </form>}
  </Modal>
}
