import { useState } from 'react'
import Modal from './Modal.jsx'

export default function InventoryConfirm({ title, description, onClose, onConfirm, confirmLabel, confirmDisabled }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function confirm(event) {
    event.preventDefault()
    if (busy || confirmDisabled) return
    setError(null)
    setBusy(true)
    try {
      const result = await onConfirm()
      if (result?.ok === false) setError(result.message)
    } catch {
      setError('No se pudo completar la eliminación. Actualizá Inventario y volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact busy={busy} onClose={onClose}>
      <form onSubmit={confirm} aria-busy={busy}>
        <div className="inventory-dialog-body">
          {description}
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={onClose} autoFocus>Cancelar</button>
          <button type="submit" className="inventory-danger" disabled={busy || confirmDisabled}>{confirmLabel}</button>
        </footer>
      </form>
    </Modal>
  )
}
