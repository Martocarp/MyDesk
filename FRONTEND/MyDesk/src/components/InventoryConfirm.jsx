import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import Modal from './Modal.jsx'

export default function InventoryConfirm({ title, description, onClose, onConfirm, confirmLabel, confirmDisabled }) {
  useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function confirm(event) {
    event.preventDefault()
    if (busy || confirmDisabled) return
    setError(null)
    setBusy(true)
    try {
      const result = await onConfirm()
      if (result?.ok === false) setError(responseMessage(result))
    } catch {
      setError(message('inventoryconfirm.could_not_complete_deletion_refresh_inventory_and_try_again'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact busy={busy} onClose={onClose}>
      <form onSubmit={confirm} aria-busy={busy}>
        <div className="inventory-dialog-body">
          {description}
          {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={onClose} autoFocus>{t('common.cancel')}</button>
          <button type="submit" className="inventory-danger" disabled={busy || confirmDisabled}>{confirmLabel}</button>
        </footer>
      </form>
    </Modal>
  )
}
