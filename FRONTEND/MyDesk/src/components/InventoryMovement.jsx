import { useEffect, useRef, useState } from 'react'
import { parseDecimal } from '../validators/form-values.js'
import Modal from './Modal.jsx'

const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const date = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
const labels = { initial: 'Alta', restock: 'Reposición', adjustment: 'Ajuste', sale: 'Venta' }

export default function InventoryMovement({ editor, onClose, onSave }) {
  const operationKey = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState(null)
  const [more, setMore] = useState(false)
  const { type, item } = editor
  const history = type === 'history'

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
    const added = parseDecimal(input.quantity, 3)
    if (added === null || added === 0) { setError('Ingresá una cantidad mayor a cero, con hasta tres decimales.'); return }
    if (parseDecimal(input.cost, 2) === null) { setError('Ingresá un costo válido desde cero, con hasta dos decimales.'); return }
    if (!input.reason.trim()) { setError('Completá el motivo de la reposición.'); return }
    setBusy(true)
    setError('')
    try {
      operationKey.current ??= crypto.randomUUID()
      const result = await window.mydesk.restockInventory({ ...input, itemId: item.id, operationKey: operationKey.current })
      if (result.ok) onSave(result.item)
      else setError(result.message)
    } catch {
      setError('No se pudo registrar la reposición.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={history ? 'Historial de inventario' : 'Reponer stock'} busy={busy} onClose={onClose} warnOnChanges={!history}
      subtitle={<>
          <p className="inventory-meta">Código {item.sku}</p>
          {history && (
            <p className="inventory-meta">{item.costUpdatedAt
              ? `Última actualización de costo · ${date.format(new Date(item.costUpdatedAt.replace(' ', 'T') + 'Z'))}`
              : 'Última actualización de costo · Sin fecha registrada'}</p>
          )}
      </>}>
      {requestClose => <form onSubmit={submit}>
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
              <label className="inventory-field">Cantidad<input name="quantity" inputMode="decimal" placeholder="Ingresá la cantidad" maxLength={14} required autoFocus /></label>
              <label className="inventory-field">Costo de adquisición<input name="cost" inputMode="decimal" placeholder="0,00" maxLength={13} required /></label>
              <label className="inventory-field inventory-field-wide">Motivo<textarea name="reason" placeholder="Escribí el motivo de la reposición" maxLength={250} rows={2} required /></label>
            </fieldset>
          )}
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{history ? 'Cerrar' : 'Cancelar'}</button>
          {!history && <button className="primary-button" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Registrar reposición'}</button>}
        </footer>
      </form>}
    </Modal>
  )
}
