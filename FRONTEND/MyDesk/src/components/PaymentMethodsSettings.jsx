import { paymentLabel } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import InventoryConfirm from './InventoryConfirm.jsx'
import Modal from './Modal.jsx'
import { decimalInput, percent } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

function PaymentMethodForm({ method, onClose, onSave }) {
  useLanguage()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const title = method ? t('paymentmethodssettings.edit_payment_method') : t('paymentmethodssettings.new_payment_method')

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const { name, rate } = Object.fromEntries(new FormData(event.currentTarget))
    if (!name.trim() || parseDecimal(rate, 2) === null) {
      setError(!name.trim() ? message('paymentmethodssettings.enter_the_payment_method_name') : message('paymentmethodssettings.enter_a_nonnegative_surcharge_with_up_to_two_decimal_places'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.savePaymentMethod({ id: method?.id, name, rate })
      if (result.ok) onSave()
      else setError(responseMessage(result))
    } catch {
      setError(message('paymentmethodssettings.could_not_save_the_payment_method'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact busy={busy} onClose={onClose} warnOnChanges>
      {requestClose => <form onSubmit={save} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset className="inventory-fields inventory-fields-single" disabled={busy}>
            <label className="inventory-field">{t('common.name')}<input name="name" placeholder={t('paymentmethodssettings.enter_the_payment_method_name_2')} autoFocus required maxLength={80} defaultValue={method?.name} /></label>
            <label className="inventory-field">{t('paymentmethodssettings.surcharge')}<input name="rate" inputMode="decimal" required maxLength={13}
              placeholder="0,00" defaultValue={method ? decimalInput(method.rate / 100) : undefined} /></label>
          </fieldset>
          {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{t('common.cancel')}</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('inventoryeditor.save')}</button>
        </footer>
      </form>}
    </Modal>
  )
}

export default function PaymentMethodsSettings({ rows, loadError, reload }) {
  useLanguage()
  const [editor, setEditor] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function setStatus(method, status) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await window.mydesk.setPaymentMethodStatus({ id: method.id, status })
      if (result.ok) {
        reload()
        setDeletion(null)
      } else if (status !== 'deleted') setFeedback(responseMessage(result))
      return result
    } catch {
      const feedback = message('paymentmethodssettings.could_not_change_the_payment_method_status')
      if (status !== 'deleted') setFeedback(feedback)
      return { ok: false, message: feedback }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-panel">
      <div className="settings-actions payment-methods-heading">
        <h2>{t('paymentmethodssettings.payment_methods')}</h2>
        <button type="button" className="primary-button" onClick={() => setEditor({})}>{t('paymentmethodssettings.new_payment_method_2')}</button>
      </div>
      {loadError && <p className="inventory-error" role="alert">{t('common.could_not_load_payment_methods') + ' '}<button type="button"
        className="inventory-quiet" onClick={reload}>{t('common.try_again')}</button></p>}
      {!rows && !loadError && <p role="status">{t('common.loading_payment_methods')}</p>}
      {feedback && <p role="alert" className="inventory-error">{display(feedback)}</p>}
      {rows && <ul className="payment-methods-list">
        {rows.map(method => (
          <li key={method.id}>
            <div><strong>{paymentLabel(method)}</strong><small>{percent(method.rate)}{' ' + t('paymentmethodssettings.surcharge_2') + ' '}{method.active ? t('paymentmethodssettings.enabled') : t('paymentmethodssettings.inactive')}</small></div>
            <div className="settings-actions">
              <button type="button" className="inventory-quiet" disabled={busy} onClick={() => setEditor({ method })}>{t('common.edit')}</button>
              {method.id !== 'cash' && <>
                <button type="button" className="inventory-quiet" disabled={busy}
                  onClick={() => setStatus(method, method.active ? 'inactive' : 'active')}>{method.active ? t('common.deactivate') : t('common.reactivate')}</button>
                <button type="button" className="inventory-quiet inventory-remove" disabled={busy} onClick={() => setDeletion(method)}>{t('common.delete')}</button>
              </>}
            </div>
          </li>
        ))}
      </ul>}
      {editor && <PaymentMethodForm method={editor.method} onClose={() => setEditor(null)} onSave={() => { setEditor(null); reload() }} />}
      {deletion && <InventoryConfirm title={t('paymentmethodssettings.delete_this_payment_method')} confirmLabel={t('common.delete')}
        description={<p>{deletion.name}{' ' + t('paymentmethodssettings.will_be_removed_from_the_catalog_previous_payments_will_be_retained')}</p>}
        onClose={() => setDeletion(null)} onConfirm={() => setStatus(deletion, 'deleted')} />}
    </section>
  )
}
