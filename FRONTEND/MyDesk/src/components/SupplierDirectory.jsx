import { useState } from 'react'
import Modal from './Modal.jsx'
import InventoryConfirm from './InventoryConfirm.jsx'
import { money } from '../utils/commercial.js'

function SupplierForm({ supplier, onClose, onSaved }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.saveSupplier({ ...fields, id: supplier?.id, revision: supplier?.revision })
      if (result.ok) onSaved()
      else setError(result.message)
    } catch { setError('No se pudo guardar el proveedor.') }
    finally { setBusy(false) }
  }
  return <Modal title={supplier ? 'Editar proveedor' : 'Nuevo proveedor'} busy={busy} onClose={onClose} warnOnChanges>
    {close => <form onSubmit={submit}><div className="inventory-dialog-body">
      <fieldset className="inventory-fields" disabled={busy}>
        {[['name', 'Nombre o razón social', 'Ingresá el nombre', 'text', 120], ['phone', 'Teléfono', 'Ingresá el teléfono', 'tel', 50],
          ['email', 'Correo electrónico', 'Ingresá el correo', 'email', 160], ['taxId', 'CUIT', 'Ingresá el CUIT', 'text', 20]]
          .map(([key, label, placeholder, type, maxLength]) => <label className="inventory-field" key={key}>{label}<input name={key} type={type}
            placeholder={placeholder} defaultValue={supplier?.[key]} maxLength={maxLength} required={key === 'name'} autoFocus={key === 'name'} /></label>)}
        <label className="inventory-field inventory-field-wide">Observaciones<textarea name="note" defaultValue={supplier?.note} maxLength={1000} placeholder="Escribí una observación" /></label>
      </fieldset>{error && <p role="alert" className="inventory-error">{error}</p>}</div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={busy}>Guardar proveedor</button></footer>
    </form>}
  </Modal>
}

export default function SupplierDirectory({ suppliers, onRefresh, onHistory }) {
  const [query, setQuery] = useState('')
  const [editor, setEditor] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const visible = suppliers.filter(row => [row.name, row.taxId].some(value => value.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'))))

  async function status(row) {
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.setSupplierActive({ id: row.id, revision: row.revision, active: !row.active })
      if (result.ok) onRefresh()
      else setError(result.message)
    } catch { setError('No se pudo actualizar el proveedor.') }
    finally { setBusy(false) }
  }
  async function remove() {
    const result = await window.mydesk.deleteSupplier({ id: deletion.id, revision: deletion.revision })
    if (result.ok) { setDeletion(null); onRefresh() }
    return result
  }

  return <>
    <div className="inventory-search"><label className="inventory-field">Buscar proveedor<input type="search" placeholder="Nombre o CUIT" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button type="button" className="primary-button" onClick={() => setEditor({})}>Nuevo proveedor</button></div>
    {error && <p role="alert" className="inventory-error">{error}</p>}
    {!visible.length && <p className="commercial-muted">No se encontraron proveedores.</p>}
    <div className="purchase-cards">{visible.map(row => <article className="commercial-panel purchase-card" key={row.id}>
      <h2>{row.name}</h2><p>{row.active ? 'Activo' : 'Inactivo'} · Saldo pendiente {money(row.balance)}</p>
      <p className="inventory-meta">{[row.taxId, row.email, row.phone].filter(Boolean).join(' · ')}</p>{row.note && <p>{row.note}</p>}
      <div className="commercial-actions"><button type="button" className="inventory-secondary" onClick={() => onHistory(row)}>Historial de compras</button>
        <button type="button" className="inventory-quiet" onClick={() => setEditor({ supplier: row })}>Editar</button>
        <button type="button" className="inventory-quiet" disabled={busy} onClick={() => status(row)}>{row.active ? 'Desactivar' : 'Reactivar'}</button>
        <button type="button" className="inventory-quiet inventory-remove" onClick={() => setDeletion(row)}>Eliminar</button></div>
    </article>)}</div>
    {editor && <SupplierForm supplier={editor.supplier} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); onRefresh() }} />}
    {deletion && <InventoryConfirm title="¿Eliminar proveedor?" description={<p><strong>{deletion.name}</strong> saldrá del directorio. Sus compras, pagos y obligaciones quedarán disponibles en los pedidos.</p>}
      confirmLabel="Eliminar proveedor" onClose={() => setDeletion(null)} onConfirm={remove} />}
  </>
}
