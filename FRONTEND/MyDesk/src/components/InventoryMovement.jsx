import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useRef, useState } from 'react'
import { parseDecimal } from '../validators/form-values.js'
import Modal from './Modal.jsx'
import { timestamp } from '../utils/commercial.js'
import { inventoryReason } from '../i18n/labels.js'

const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const labels = () => ({ initial: t('inventorymovement.initial_entry'), restock: t('inventorymovement.restocking'), adjustment: t('inventorymovement.adjustment'), sale: t('inventorymovement.sale') })

export default function InventoryMovement({ editor, onClose, onSave }) {
  useLanguage()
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
      } else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('inventorymovement.could_not_read_the_history')) })
    return () => { current = false }
  }, [history, item.id])

  async function loadMore() {
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.getInventoryHistory({ itemId: item.id, before: rows.at(-1).id })
      if (!result.ok) setError(responseMessage(result))
      else {
        setRows(previous => [...previous, ...result.item])
        setMore(result.item.length === 100)
      }
    } catch {
      setError(message('inventorymovement.could_not_read_the_history'))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const input = Object.fromEntries(new FormData(event.currentTarget))
    const added = parseDecimal(input.quantity, 3)
    if (added === null || added === 0) { setError(message('inventorymovement.enter_a_quantity_greater_than_zero_with_up_to_three_decimal_places')); return }
    if (parseDecimal(input.cost, 2) === null) { setError(message('inventorymovement.enter_a_valid_nonnegative_cost_with_up_to_two_decimal_places')); return }
    if (!input.reason.trim()) { setError(message('inventorymovement.enter_the_restocking_reason')); return }
    setBusy(true)
    setError('')
    try {
      operationKey.current ??= crypto.randomUUID()
      const result = await window.mydesk.restockInventory({ ...input, itemId: item.id, operationKey: operationKey.current })
      if (result.ok) onSave(result.item)
      else setError(responseMessage(result))
    } catch {
      setError(message('inventorymovement.could_not_record_the_restocking'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={history ? t('inventorymovement.inventory_history') : t('inventorymovement.restock')} busy={busy} onClose={onClose} warnOnChanges={!history}
      subtitle={<>
          <p className="inventory-meta">{t('inventorymovement.code') + ' '}{item.sku}</p>
          {history && (
            <p className="inventory-meta">{item.costUpdatedAt
              ? t('inventorymovement.last_cost_update_v1', { v1: timestamp(item.costUpdatedAt) })
              : t('inventorymovement.last_cost_update_no_recorded_date')}</p>
          )}
      </>}>
      {requestClose => <form onSubmit={submit}>
        <div className="inventory-dialog-body">
          {history ? (
            <>
              {rows === null && !error && <p role="status">{t('inventorymovement.loading_movements')}</p>}
              {rows?.length === 0 && <p>{t('inventorymovement.this_sku_has_no_recorded_movements_yet')}</p>}
              {rows?.length > 0 && (
                <ul className="inventory-movements">
                  {rows.map(row => (
                    <li key={row.id}>
                      <strong>{labels()[row.kind]}</strong>
                      <time>{timestamp(row.createdAt)}</time>
                      <p>{inventoryReason(row)}</p>
                      <small>{t('common.stock') + ' '}{quantity.format(row.stockBefore / 1000)} → {quantity.format(row.stockAfter / 1000)}</small>
                      <small>{t('inventorymovement.cost') + ' '}{amount.format(row.costBefore / 100)} → {amount.format(row.costAfter / 100)}</small>
                      {row.acquisitionCost !== null && <small>{t('inventorymovement.incoming_cost') + ' '}{amount.format(row.acquisitionCost / 100)}</small>}
                    </li>
                  ))}
                </ul>
              )}
              {more && <button type="button" className="inventory-secondary" onClick={loadMore} disabled={busy}>{t('inventorymovement.view_previous_movements')}</button>}
            </>
          ) : (
            <fieldset className="inventory-fields" disabled={busy}>
              <label className="inventory-field">{t('common.quantity')}<input name="quantity" inputMode="decimal" placeholder={t('common.enter_the_quantity')} maxLength={14} required autoFocus /></label>
              <label className="inventory-field">{t('inventorymovement.acquisition_cost')}<input name="cost" inputMode="decimal" placeholder="0,00" maxLength={13} required /></label>
              <label className="inventory-field inventory-field-wide">{t('common.reason')}<textarea name="reason" placeholder={t('inventorymovement.enter_the_restocking_reason_2')} maxLength={250} rows={2} required /></label>
            </fieldset>
          )}
          {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{history ? t('common.close') : t('common.cancel')}</button>
          {!history && <button className="primary-button" type="submit" disabled={busy}>{busy ? t('common.saving') : t('inventorymovement.record_restocking')}</button>}
        </footer>
      </form>}
    </Modal>
  )
}
