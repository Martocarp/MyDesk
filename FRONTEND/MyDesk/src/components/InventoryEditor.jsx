import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import InventoryProductForm from './InventoryProductForm.jsx'
import Modal from './Modal.jsx'

export default function InventoryEditor({ editor, options, onClose, onSave }) {
  useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { type, item } = editor
  const isProduct = type === 'product'
  const title = isProduct ? t('inventoryeditor.edit_product') : item ? t('inventoryeditor.edit_category') : t('inventoryeditor.new_category')

  async function saveCategory(event) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    const input = { name: data.get('name').trim() }
    if (!input.name) { setError(message('inventoryeditor.enter_the_category_name')); return }
    if (item) input.id = item.id
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.saveInventoryCategory(input)
      if (result.ok) await onSave()
      else setError(responseMessage(result))
    } catch {
      setError(message('inventoryeditor.could_not_save_the_category_try_again'))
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
              <label className="inventory-field">{t('inventoryeditor.category_name')}<input name="name" placeholder={t('inventoryeditor.enter_the_category_name_2')} maxLength={100} defaultValue={item?.name} aria-invalid={Boolean(error)} required autoFocus />
              </label>
            </fieldset>
            {error && <p className="inventory-error" role="alert">{display(error)}</p>}
          </div>
          <footer className="inventory-dialog-footer">
            <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{t('common.cancel')}</button>
            <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('inventoryeditor.save')}</button>
          </footer>
        </form>
      )}
    </Modal>
  )
}
