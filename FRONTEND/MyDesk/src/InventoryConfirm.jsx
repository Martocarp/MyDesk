import { useEffect, useRef, useState } from 'react'

export default function InventoryConfirm({ title, description, onClose, onConfirm, confirmLabel = 'Confirmar eliminación' }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  async function confirm(event) {
    event.preventDefault()
    if (busy) return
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
    <dialog ref={ref} className="inventory-dialog inventory-confirm" aria-label={title}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      <form onSubmit={confirm} aria-busy={busy}>
        <header className="inventory-dialog-header"><h2>{title}</h2></header>
        <div className="inventory-dialog-body">
          {description}
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={onClose} autoFocus>Cancelar</button>
          <button type="submit" className="inventory-danger" disabled={busy}>{confirmLabel}</button>
        </footer>
      </form>
    </dialog>
  )
}
