import { useEffect, useRef, useState } from 'react'
import InventoryProductForm from './InventoryProductForm.jsx'

export default function InventoryEditor({ editor, options, onClose, onSave }) {
  const dialogRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { type, item } = editor
  const isProduct = type === 'product'
  const title = isProduct ? 'Editar producto' : item ? 'Editar categoría' : 'Nueva categoría'
  const heading = <header className="inventory-dialog-header"><h2 id="inventory-editor-heading">{title}</h2></header>

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('[name="name"]').focus({ preventScroll: true })
    return () => dialog.close()
  }, [])

  async function saveCategory(event) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const input = { name: data.get('name') }
    if (item) Object.assign(input, { id: item.id, active: data.has('active') })
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.saveInventoryCategory(input)
      if (result.ok) await onSave()
      else setError(result.message)
    } catch {
      setError('No se pudo guardar la categoría. Volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="inventory-dialog" aria-labelledby="inventory-editor-heading"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }}>
      {isProduct ? (
        <InventoryProductForm product={item} options={options} heading={heading} onSave={onSave} onCancel={onClose} onBusy={setBusy} />
      ) : (
        <form onSubmit={saveCategory} aria-busy={busy}>
          {heading}
          <div className="inventory-dialog-body">
            <fieldset className="inventory-fields inventory-fields-single" disabled={busy}>
              <label className="inventory-field">
                Nombre de la categoría
                <input name="name" maxLength={100} defaultValue={item?.name} aria-invalid={Boolean(error)} required />
              </label>
              {item && (
                <label className="inventory-check">
                  <input type="checkbox" name="active" defaultChecked={Boolean(item.active)} /> Categoría activa
                </label>
              )}
            </fieldset>
            {error && <p className="inventory-error" role="alert">{error}</p>}
          </div>
          <footer className="inventory-dialog-footer">
            <button type="button" className="inventory-secondary" disabled={busy} onClick={onClose}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
          </footer>
        </form>
      )}
    </dialog>
  )
}
