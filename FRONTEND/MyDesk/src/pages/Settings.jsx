import { useState } from 'react'
import BackupSettings from '../components/BackupSettings.jsx'
import PaymentMethodsSettings from '../components/PaymentMethodsSettings.jsx'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import '../styles/Settings.css'

const themes = [
  ['blue', 'Azul Francia'],
  ['red', 'Rojo'],
  ['green', 'Verde'],
  ['violet', 'Violeta'],
]

function SettingsForm({ title, label, onSave, children }) {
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
      setFeedback({ ok: false, message: 'No se pudo guardar. Volvé a intentar.' })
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
          role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
        <div className="settings-actions">
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : label}</button>
        </div>
      </form>
    </section>
  )
}

export default function Settings({ business, onUpdate, onSignOut, onInventory }) {
  const paymentMethods = usePaymentMethods()
  const [removeLogo, setRemoveLogo] = useState(false)
  const [logoVersion, setLogoVersion] = useState(0)
  const [passwordVersion, setPasswordVersion] = useState(0)
  const [signOutError, setSignOutError] = useState(false)

  async function saveProfile(form) {
    const { name, category, theme, logo, preferredPayment } = Object.fromEntries(form)
    if (!name.trim()) return { ok: false, message: 'Completá el nombre del comercio.', field: 'name' }
    if (!category.trim()) return { ok: false, message: 'Completá el rubro del comercio.', field: 'category' }
    if (logo?.size > 2 * 1024 * 1024) return { ok: false, message: 'El logo debe pesar hasta 2 MB.', field: 'logo' }
    const input = { name, category, theme, preferredPayment }
    if (removeLogo) input.logo = null
    else if (logo?.name) input.logo = new Uint8Array(await logo.arrayBuffer())
    const result = await window.mydesk.saveBusiness(input)
    if (!result.ok) return result
    setRemoveLogo(false)
    setLogoVersion((version) => version + 1)
    onUpdate(result.business)
    return { ok: true, message: 'Datos del comercio actualizados.' }
  }

  async function savePassword(form) {
    const result = await window.mydesk.changePassword(Object.fromEntries(form))
    if (!result.ok) return result
    setPasswordVersion((version) => version + 1)
    return { ok: true, message: 'Contraseña actualizada.' }
  }

  return (
    <div className="home-layout settings-layout">
      <h1>Configuración</h1>
      <SettingsForm title="Comercio y apariencia" label="Guardar cambios" onSave={saveProfile}>
        <div className="field-grid">
          <label className="access-field">
            Nombre del comercio
            <input name="name" placeholder="Ingresá el nombre del comercio" defaultValue={business.name} required maxLength={100} />
          </label>
          <label className="access-field">
            Rubro
            <input name="category" placeholder="Ingresá el rubro" defaultValue={business.category} required maxLength={100} />
          </label>
        </div>
        <fieldset className="theme-picker">
          <legend>Color principal</legend>
          <div className="theme-options">
            {themes.map(([value, label]) => (
              <label className="theme-option" key={value}>
                <input type="radio" name="theme" value={value} defaultChecked={value === business.theme} />
                <span className="theme-swatch" data-theme={value} aria-hidden="true" />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="settings-logo">
          {business.logo && !removeLogo && <img className="business-logo" src={business.logo} alt="Logo actual del comercio" />}
          <label className="access-field">
            Logo del comercio <small>PNG o JPG de hasta 2 MB.</small>
            <input key={logoVersion} type="file" name="logo" accept="image/png,image/jpeg" disabled={removeLogo} />
          </label>
        </div>
        {business.logo && (
          <label className="settings-check">
            <input type="checkbox" checked={removeLogo} onChange={(event) => setRemoveLogo(event.target.checked)} />
            Quitar el logo actual
          </label>
        )}
        <div className="field-grid">
          <label className="inventory-field">
            Medio de pago predeterminado
            {paymentMethods.rows && <select name="preferredPayment" defaultValue={business.preferredPayment}>
              {paymentMethods.rows.filter(method => method.active).map(method => <option key={method.id} value={method.id}>{method.name}</option>)}
            </select>}
          </label>
          <p className="settings-note">Moneda del comercio · {business.currency}</p>
        </div>
      </SettingsForm>
      <PaymentMethodsSettings {...paymentMethods} />

      <SettingsForm title="Acceso local" label="Cambiar contraseña" onSave={savePassword}>
        <div className="settings-passwords" key={passwordVersion}>
          <label className="access-field">
            Contraseña actual
            <input name="currentPassword" type="password" placeholder="Ingresá la contraseña actual" autoComplete="current-password" maxLength={128} required />
          </label>
          <div className="field-grid">
            <label className="access-field">
              Nueva contraseña
              <input name="password" type="password" placeholder="Ingresá la nueva contraseña" autoComplete="new-password" minLength={8} maxLength={128} required />
            </label>
            <label className="access-field">
              Confirmá la nueva contraseña
              <input name="confirmation" type="password" placeholder="Repetí la nueva contraseña" autoComplete="new-password" minLength={8} maxLength={128} required />
            </label>
          </div>
        </div>
      </SettingsForm>

      <section className="settings-panel settings-options">
        <div>
          <h2>Catálogo y cobros</h2>
          <p className="settings-note">Categorías y unidades de medida del inventario</p>
        </div>
        <button type="button" className="inventory-secondary" onClick={onInventory}>Administrar catálogo</button>
      </section>
      <BackupSettings />
      <div className="settings-actions">
        {signOutError && <p role="alert" className="access-error">No se pudo cerrar la sesión. Volvé a intentar.</p>}
        <button type="button" className="inventory-secondary" onClick={() => {
          onSignOut().catch(() => setSignOutError(true))
        }}>Cerrar sesión</button>
      </div>
    </div>
  )
}
