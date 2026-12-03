import { useState } from 'react'
import Modal from './Modal.jsx'
import { money } from './commercial.js'

function cents(value) {
  const amount = value.trim()
  if (!amount) return 0
  if (!/^\d{1,10}(?:[,.]\d{1,2})?$/.test(amount)) return null
  const [whole, fractional = ''] = amount.split(/[,.]/)
  return Number(whole) * 100 + Number(fractional.padEnd(2, '0'))
}

export default function CashCapital({ onClose, onSaved }) {
  const [mode, setMode] = useState('zero')
  const [virtual, setVirtual] = useState('')
  const [physical, setPhysical] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const virtualCents = cents(virtual)
  const physicalCents = cents(physical)
  const valid = mode === 'zero' || (virtualCents !== null && physicalCents !== null)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!valid) {
      setError('Ingresá importes desde cero, con hasta dos decimales.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.initializeCashCapital({ capitalMode: mode, capitalVirtual: virtual, capitalCash: physical })
      if (result.ok) onSaved()
      else setError(result.message)
    } catch {
      setError('No se pudo configurar el capital inicial. Volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return <Modal title="¡Bienvenido a Caja!" busy={busy} warnOnChanges onClose={onClose}
    subtitle={<p className="inventory-meta">Antes de comenzar, necesitamos conocer el dinero disponible de tu negocio.</p>}>
    {requestClose => <form onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy} aria-label="Capital inicial">
          {[
            ['zero', 'Empezar desde cero', 'Empezá con $0 en efectivo y dinero virtual.'],
            ['existing', 'Ya tengo un capital', 'Indicá cuánto dinero tenés disponible.'],
          ].map(([value, title, description]) => <label className="cash-capital-option" key={value}>
            <input type="radio" name="capitalMode" value={value} checked={mode === value} autoFocus={value === 'zero'}
              onChange={() => { setMode(value); setError('') }} />
            <span><strong>{title}</strong><small>{description}</small></span>
          </label>)}
          {mode === 'existing' && <>
            <label className="inventory-field">Dinero virtual
              <input name="capitalVirtual" inputMode="decimal" maxLength={13} placeholder="0,00" value={virtual}
                aria-invalid={virtualCents === null} onChange={event => { setVirtual(event.target.value); setError('') }} />
            </label>
            <label className="inventory-field">Dinero en efectivo
              <input name="capitalCash" inputMode="decimal" maxLength={13} placeholder="0,00" value={physical}
                aria-invalid={physicalCents === null} onChange={event => { setPhysical(event.target.value); setError('') }} />
            </label>
          </>}
        </fieldset>
        <output className="cash-capital-total">
          <span>Capital inicial total</span>
          <strong>{valid ? money(mode === 'zero' ? 0 : virtualCents + physicalCents) : '—'}</strong>
        </output>
        {error && <p className="inventory-error" role="alert">{error}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>Ahora no</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Confirmar y comenzar'}</button>
      </footer>
    </form>}
  </Modal>
}
