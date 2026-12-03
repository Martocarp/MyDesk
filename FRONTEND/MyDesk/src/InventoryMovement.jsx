import { useEffect, useRef, useState } from 'react'

const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const date = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
const labels = { initial: 'Alta', restock: 'Reposición', adjustment: 'Ajuste', sale: 'Venta' }

export default function InventoryMovement({ editor, onClose, onSave }) {
  const dialogRef = useRef(null)
  const operationKey = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState(null)
  const [more, setMore] = useState(false)
  const { type, item } = editor
  const history = type === 'history'

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    if (!history) return
    let current = true
    window.mydesk.getInventoryHistory({ itemId: item.id }).then((result) => {
      if (!current) return
      if (result.ok) {
        setRows(result.item)
        setMore(result.item.length === 100)
      } else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo leer el historial.') })
    return () => { current = false }
  }, [history, item.id])

  function close() {
    dialogRef.current.close()
    onClose()
  }

  async function loadMore() {
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.getInventoryHistory({ itemId: item.id, before: rows.at(-1).id })
      if (!result.ok) setError(result.message)
      else {
        setRows(previous => [...previous, ...result.item])
        setMore(result.item.length === 100)
      }
    } catch {
      setError('No se pudo leer el historial.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const input = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      operationKey.current ??= crypto.randomUUID()
      const result = await window.mydesk.restockInventory({ ...input, itemId: item.id, operationKey: operationKey.current })
      if (result.ok) {
        dialogRef.current.close()
        onSave(result.item)
      } else setError(result.message)
    } catch {
      setError('No se pudo registrar la reposición.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="inventory-dialog" aria-labelledby="movement-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) close() }}>
      <form onSubmit={submit}>
        <header className="inventory-dialog-header">
          <h2 id="movement-title">{history ? 'Historial de inventario' : 'Reponer stock'}</h2>
          <p className="inventory-meta">Código {item.sku}</p>
          {history && (
            <p className="inventory-meta">{item.costUpdatedAt
              ? `Última actualización de costo · ${date.format(new Date(item.costUpdatedAt.replace(' ', 'T') + 'Z'))}`
              : 'Última actualización de costo · Sin fecha registrada'}</p>
          )}
        </header>
        <div className="inventory-dialog-body">
          {history ? (
            <>
              {rows === null && !error && <p role="status">Cargando movimientos…</p>}
              {rows?.length === 0 && <p>Este SKU todavía no tiene movimientos registrados.</p>}
              {rows?.length > 0 && (
                <ul className="inventory-movements">
                  {rows.map(row => (
                    <li key={row.id}>
                      <strong>{labels[row.kind]}</strong>
                      <time>{date.format(new Date(row.createdAt.replace(' ', 'T') + 'Z'))}</time>
                      <p>{row.reason}</p>
                      <small>Stock {quantity.format(row.stockBefore / 1000)} → {quantity.format(row.stockAfter / 1000)}</small>
                      <small>Costo {amount.format(row.costBefore / 100)} → {amount.format(row.costAfter / 100)}</small>
                      {row.acquisitionCost !== null && <small>Costo de ingreso {amount.format(row.acquisitionCost / 100)}</small>}
                    </li>
                  ))}
                </ul>
              )}
              {more && <button type="button" className="inventory-secondary" onClick={loadMore} disabled={busy}>Ver movimientos anteriores</button>}
            </>
          ) : (
            <fieldset className="inventory-fields" disabled={busy}>
              <label className="inventory-field">Cantidad<input name="quantity" inputMode="decimal" maxLength={14} required autoFocus /></label>
              <label className="inventory-field">Costo de adquisición<input name="cost" inputMode="decimal" maxLength={13} required /></label>
              <label className="inventory-field inventory-field-wide">Motivo<textarea name="reason" maxLength={250} rows={2} required /></label>
            </fieldset>
          )}
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={close}>{history ? 'Cerrar' : 'Cancelar'}</button>
          {!history && <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Registrar reposición'}</button>}
        </footer>
      </form>
    </dialog>
  )
}
