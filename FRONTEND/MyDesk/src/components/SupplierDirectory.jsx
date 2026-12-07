import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import Modal from './Modal.jsx'
import InventoryConfirm from './InventoryConfirm.jsx'
import { money } from '../utils/commercial.js'

function SupplierForm({ supplier, onClose, onSaved }) {
  useLanguage()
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
      else setError(responseMessage(result))
    } catch { setError(message('supplierdirectory.could_not_save_the_supplier')) }
    finally { setBusy(false) }
  }
  return <Modal title={supplier ? t('supplierdirectory.edit_supplier') : t('supplierdirectory.new_supplier')} busy={busy} onClose={onClose} warnOnChanges>
    {close => <form onSubmit={submit}><div className="inventory-dialog-body">
      <fieldset className="inventory-fields" disabled={busy}>
        {[['name', t('supplierdirectory.name_or_legal_name'), t('common.enter_the_name'), 'text', 120], ['phone', t('supplierdirectory.phone'), t('supplierdirectory.enter_the_phone_number'), 'tel', 50],
          ['email', t('supplierdirectory.email'), t('supplierdirectory.enter_the_email_address'), 'email', 160], ['taxId', t('supplierdirectory.cuit'), t('supplierdirectory.enter_the_cuit'), 'text', 20]]
          .map(([key, label, placeholder, type, maxLength]) => <label className="inventory-field" key={key}>{label}<input name={key} type={type}
            placeholder={placeholder} defaultValue={supplier?.[key]} maxLength={maxLength} required={key === 'name'} autoFocus={key === 'name'} /></label>)}
        <label className="inventory-field inventory-field-wide">{t('common.notes')}<textarea name="note" defaultValue={supplier?.note} maxLength={1000} placeholder={t('common.enter_a_note')} /></label>
      </fieldset>{error && <p role="alert" className="inventory-error">{display(error)}</p>}</div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>{t('common.cancel')}</button>
        <button type="submit" className="primary-button" disabled={busy}>{t('supplierdirectory.save_supplier')}</button></footer>
    </form>}
  </Modal>
}

export default function SupplierDirectory({ suppliers, onRefresh, onHistory }) {
  useLanguage()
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
      else setError(responseMessage(result))
    } catch { setError(message('supplierdirectory.could_not_update_the_supplier')) }
    finally { setBusy(false) }
  }
  async function remove() {
    const result = await window.mydesk.deleteSupplier({ id: deletion.id, revision: deletion.revision })
    if (result.ok) { setDeletion(null); onRefresh() }
    return result
  }

  return <>
    <div className="inventory-search"><label className="inventory-field">{t('supplierdirectory.search_supplier')}<input type="search" placeholder={t('supplierdirectory.name_or_cuit')} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button type="button" className="primary-button" onClick={() => setEditor({})}>{t('supplierdirectory.new_supplier')}</button></div>
    {error && <p role="alert" className="inventory-error">{display(error)}</p>}
    {!visible.length && <p className="commercial-muted">{t('supplierdirectory.no_suppliers_found')}</p>}
    <div className="purchase-cards">{visible.map(row => <article className="commercial-panel purchase-card" key={row.id}>
      <h2>{row.name}</h2><p>{row.active ? t('inventorycombos.active_2') : t('common.inactive')}{' ' + t('supplierdirectory.outstanding_balance') + ' '}{money(row.balance)}</p>
      <p className="inventory-meta">{[row.taxId, row.email, row.phone].filter(Boolean).join(' · ')}</p>{row.note && <p>{row.note}</p>}
      <div className="commercial-actions"><button type="button" className="inventory-secondary" onClick={() => onHistory(row)}>{t('supplierdirectory.purchase_history')}</button>
        <button type="button" className="inventory-quiet" onClick={() => setEditor({ supplier: row })}>{t('common.edit')}</button>
        <button type="button" className="inventory-quiet" disabled={busy} onClick={() => status(row)}>{row.active ? t('common.deactivate') : t('common.reactivate')}</button>
        <button type="button" className="inventory-quiet inventory-remove" onClick={() => setDeletion(row)}>{t('common.delete')}</button></div>
    </article>)}</div>
    {editor && <SupplierForm supplier={editor.supplier} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); onRefresh() }} />}
    {deletion && <InventoryConfirm title={t('supplierdirectory.delete_supplier')} description={<p><strong>{deletion.name}</strong>{' ' + t('supplierdirectory.will_be_removed_from_the_directory_their_purchases_payments_and_obligations')}</p>}
      confirmLabel={t('supplierdirectory.delete_supplier_2')} onClose={() => setDeletion(null)} onConfirm={remove} />}
  </>
}
