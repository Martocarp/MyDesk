import { useState } from 'react'
import InventoryProductForm from './InventoryProductForm.jsx'
import Modal from './Modal.jsx'

export default function InventoryEditor({ editor, options, onClose, onSave }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { type, item } = editor
  const isProduct = type === 'product'
  const title = isProduct ? 'Editar producto' : item ? 'Editar categoría' : 'Nueva categoría'

  async function saveCategory(event) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const input = { name: data.get('name').trim() }
    if (!input.name) { setError('Completá el nombre de la categoría.'); return }
    if (item) input.id = item.id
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
    <Modal title={title} busy={busy} onClose={onClose} warnOnChanges>
      {requestClose => isProduct ? (
        <InventoryProductForm product={item} options={options} onSave={onSave} onCancel={requestClose} onBusy={setBusy} />
      ) : (
        <form onSubmit={saveCategory} aria-busy={busy}>
          <div className="inventory-dialog-body">
            <fieldset className="inventory-fields inventory-fields-single" disabled={busy}>
              <label className="inventory-field">
                Nombre de la categoría
                <input name="name" placeholder="Ingresá el nombre de la categoría" maxLength={100} defaultValue={item?.name} aria-invalid={Boolean(error)} required autoFocus />
              </label>
            </fieldset>
            {error && <p className="inventory-error" role="alert">{error}</p>}
          </div>
          <footer className="inventory-dialog-footer">
            <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>Cancelar</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
          </footer>
        </form>
      )}
    </Modal>
  )
}
