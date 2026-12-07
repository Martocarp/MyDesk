import { paymentLabel } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import BackupSettings from '../components/BackupSettings.jsx'
import BusinessDangerZone from '../components/BusinessDangerZone.jsx'
import PaymentMethodsSettings from '../components/PaymentMethodsSettings.jsx'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import '../styles/Settings.css'

const themes = () => ([
  ['blue', t('accessscreen.french_blue')],
  ['red', t('accessscreen.red')],
  ['green', t('accessscreen.green')],
  ['violet', t('accessscreen.purple')],
])

function SettingsForm({ title, label, onSave, children }) {
  useLanguage()
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    setBusy(true)
    setFeedback(null)
    try {
      const result = await onSave(new FormData(form))
      setFeedback(result)
      if (result.field) requestAnimationFrame(() => form.elements.namedItem(result.field)?.focus())
    } catch {
      setFeedback({ ok: false, message: message('settings.could_not_save_try_again') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-panel">
      <h2>{title}</h2>
      <form onSubmit={submit} aria-busy={busy}>
        <fieldset disabled={busy} className="access-fields">
          {children}
        </fieldset>
        {feedback && <p className={feedback.ok ? 'settings-success' : 'access-error'}
          role={feedback.ok ? 'status' : 'alert'}>{display(responseMessage(feedback))}</p>}
        <div className="settings-actions">
          <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : label}</button>
        </div>
      </form>
    </section>
  )
}

export default function Settings({ business, onUpdate, onSignOut, onInventory, onBusinessDeleted }) {
  useLanguage()
  const paymentMethods = usePaymentMethods()
  const [removeLogo, setRemoveLogo] = useState(false)
  const [logoVersion, setLogoVersion] = useState(0)
  const [passwordVersion, setPasswordVersion] = useState(0)
  const [signOutError, setSignOutError] = useState(false)

  async function saveProfile(form) {
    const { name, category, theme, logo, preferredPayment } = Object.fromEntries(form)
    if (!name.trim()) return { ok: false, message: message('accessscreen.enter_the_business_name'), field: 'name' }
    if (!category.trim()) return { ok: false, message: message('accessscreen.enter_the_business_type'), field: 'category' }
    if (logo?.size > 2 * 1024 * 1024) return { ok: false, message: message('accessscreen.the_logo_must_be_no_larger_than_2_mb'), field: 'logo' }
    const input = { name, category, theme, preferredPayment }
    if (removeLogo) input.logo = null
    else if (logo?.name) input.logo = new Uint8Array(await logo.arrayBuffer())
    const result = await window.mydesk.saveBusiness(input)
    if (!result.ok) return result
    setRemoveLogo(false)
    setLogoVersion((version) => version + 1)
    onUpdate(result.business)
    return { ok: true, message: message('settings.business_details_updated') }
  }

  async function savePassword(form) {
    const result = await window.mydesk.changePassword(Object.fromEntries(form))
    if (!result.ok) return result
    setPasswordVersion((version) => version + 1)
    return { ok: true, message: message('settings.password_updated') }
  }

  return (
    <div className="home-layout settings-layout">
      <h1>{t('app.settings')}</h1>
      <SettingsForm title={t('settings.business_and_appearance')} label={t('settings.save_changes')} onSave={saveProfile}>
        <div className="field-grid">
          <label className="access-field">{t('accessscreen.business_name')}<input name="name" placeholder={t('accessscreen.enter_the_business_name_2')} defaultValue={business.name} required maxLength={100} />
          </label>
          <label className="access-field">{t('settings.business_type')}<input name="category" placeholder={t('accessscreen.enter_the_business_type_2')} defaultValue={business.category} required maxLength={100} />
          </label>
        </div>
        <fieldset className="theme-picker">
          <legend>{t('accessscreen.primary_color')}</legend>
          <div className="theme-options">
            {themes().map(([value, label]) => (
              <label className="theme-option" key={value}>
                <input type="radio" name="theme" value={value} defaultChecked={value === business.theme} />
                <span className="theme-swatch" data-theme={value} aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="settings-logo">
          {business.logo && !removeLogo && <img className="business-logo" src={business.logo} alt={t('settings.current_business_logo')} />}
          <label className="access-field">{t('accessscreen.business_logo') + ' '}<small>{t('settings.png_or_jpg_up_to_2_mb')}</small>
            <input key={logoVersion} type="file" name="logo" accept="image/png,image/jpeg" disabled={removeLogo} />
          </label>
        </div>
        {business.logo && (
          <label className="settings-check">
            <input type="checkbox" checked={removeLogo} onChange={(event) => setRemoveLogo(event.target.checked)} />{t('settings.remove_current_logo')}</label>
        )}
        <div className="field-grid">
          <label className="inventory-field">{t('settings.default_payment_method')}{paymentMethods.rows && <select name="preferredPayment" defaultValue={business.preferredPayment}>
              {paymentMethods.rows.filter(method => method.active).map(method => <option key={method.id} value={method.id}>{paymentLabel(method)}</option>)}
            </select>}
          </label>
          <p className="settings-note">{t('settings.business_currency') + ' '}{business.currency}</p>
        </div>
      </SettingsForm>
      <PaymentMethodsSettings {...paymentMethods} />

      <SettingsForm title={t('settings.local_access')} label={t('settings.change_password')} onSave={savePassword}>
        <div className="settings-passwords" key={passwordVersion}>
          <label className="access-field">{t('settings.current_password')}<input name="currentPassword" type="password" placeholder={t('settings.enter_the_current_password')} autoComplete="current-password" maxLength={128} required />
          </label>
          <div className="field-grid">
            <label className="access-field">{t('recoveryscreen.new_password')}<input name="password" type="password" placeholder={t('recoveryscreen.enter_the_new_password')} autoComplete="new-password" minLength={8} maxLength={128} required />
            </label>
            <label className="access-field">{t('recoveryscreen.confirm_the_new_password')}<input name="confirmation" type="password" placeholder={t('recoveryscreen.re_enter_the_new_password')} autoComplete="new-password" minLength={8} maxLength={128} required />
            </label>
          </div>
        </div>
      </SettingsForm>

      <section className="settings-panel settings-options">
        <div>
          <h2>{t('settings.catalog_and_payments')}</h2>
          <p className="settings-note">{t('settings.inventory_categories_and_units_of_measure')}</p>
        </div>
        <button type="button" className="inventory-secondary" onClick={onInventory}>{t('settings.manage_catalog')}</button>
      </section>
      <BackupSettings />
      <div className="settings-actions">
        {signOutError && <p role="alert" className="access-error">{t('settings.could_not_sign_out_try_again')}</p>}
        <button type="button" className="inventory-secondary" onClick={() => {
          onSignOut().catch(() => setSignOutError(true))
        }}>{t('settings.sign_out')}</button>
      </div>
      <BusinessDangerZone onDeleted={onBusinessDeleted} />
    </div>
  )
}
