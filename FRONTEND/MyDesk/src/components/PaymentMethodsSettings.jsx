import { useState } from 'react'
import InventoryConfirm from './InventoryConfirm.jsx'
import Modal from './Modal.jsx'
import { decimalInput, percent } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

function PaymentMethodForm({ method, onClose, onSave }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const title = method ? 'Editar forma de pago' : 'Nueva forma de pago'

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const { name, rate } = Object.fromEntries(new FormData(event.currentTarget))
    if (!name.trim() || parseDecimal(rate, 2) === null) {
      setError(!name.trim() ? 'Completá el nombre de la forma de pago.' : 'Ingresá un recargo desde cero, con hasta dos decimales.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.savePaymentMethod({ id: method?.id, name, rate })
      if (result.ok) onSave()
      else setError(result.message)
    } catch {
      setError('No se pudo guardar la forma de pago.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact busy={busy} onClose={onClose} warnOnChanges>
      {requestClose => <form onSubmit={save} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset className="inventory-fields inventory-fields-single" disabled={busy}>
            <label className="inventory-field">Nombre<input name="name" placeholder="Ingresá el nombre de la forma de pago" autoFocus required maxLength={80} defaultValue={method?.name} /></label>
            <label className="inventory-field">Recargo (%)<input name="rate" inputMode="decimal" required maxLength={13}
              placeholder="0,00" defaultValue={method ? decimalInput(method.rate / 100) : undefined} /></label>
          </fieldset>
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </footer>
      </form>}
    </Modal>
  )
}

export default function PaymentMethodsSettings({ rows, loadError, reload }) {
  const [editor, setEditor] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function setStatus(method, status) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await window.mydesk.setPaymentMethodStatus({ id: method.id, status })
      if (result.ok) {
        reload()
        setDeletion(null)
      } else if (status !== 'deleted') setFeedback(result.message)
      return result
    } catch {
      const message = 'No se pudo cambiar el estado de la forma de pago.'
      if (status !== 'deleted') setFeedback(message)
      return { ok: false, message }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-panel">
      <div className="settings-actions payment-methods-heading">
        <h2>Formas de pago</h2>
        <button type="button" className="primary-button" onClick={() => setEditor({})}>+ Nueva forma de pago</button>
      </div>
      {loadError && <p className="inventory-error" role="alert">No se pudieron cargar las formas de pago. <button type="button"
        className="inventory-quiet" onClick={reload}>Volver a intentar</button></p>}
      {!rows && !loadError && <p role="status">Cargando formas de pago…</p>}
      {feedback && <p role="alert" className="inventory-error">{feedback}</p>}
      {rows && <ul className="payment-methods-list">
        {rows.map(method => (
          <li key={method.id}>
            <div><strong>{method.name}</strong><small>{percent(method.rate)} de recargo · {method.active ? 'Habilitada' : 'Inactiva'}</small></div>
            <div className="settings-actions">
              <button type="button" className="inventory-quiet" disabled={busy} onClick={() => setEditor({ method })}>Editar</button>
              {method.id !== 'cash' && <>
                <button type="button" className="inventory-quiet" disabled={busy}
                  onClick={() => setStatus(method, method.active ? 'inactive' : 'active')}>{method.active ? 'Desactivar' : 'Reactivar'}</button>
                <button type="button" className="inventory-quiet inventory-remove" disabled={busy} onClick={() => setDeletion(method)}>Eliminar</button>
              </>}
            </div>
          </li>
        ))}
      </ul>}
      {editor && <PaymentMethodForm method={editor.method} onClose={() => setEditor(null)} onSave={() => { setEditor(null); reload() }} />}
      {deletion && <InventoryConfirm title="¿Eliminar esta forma de pago?" confirmLabel="Eliminar"
        description={<p>{deletion.name} se retirará del catálogo. Los cobros anteriores se conservarán.</p>}
        onClose={() => setDeletion(null)} onConfirm={() => setStatus(deletion, 'deleted')} />}
    </section>
  )
}
