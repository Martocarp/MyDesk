import { useState } from 'react'
import '../styles/AccessScreen.css'

const themes = [
  ['blue', 'Azul Francia'],
  ['red', 'Rojo'],
  ['green', 'Verde'],
  ['violet', 'Violeta'],
]

async function configurationFrom(formData) {
  const { name, category, password, confirmation, theme, logo } = Object.fromEntries(formData)
  if (!name.trim()) return { error: 'Completá el nombre del comercio.', field: 'name' }
  if (!category.trim()) return { error: 'Completá el rubro del comercio.', field: 'category' }
  if (logo.size > 2 * 1024 * 1024) {
    return { error: 'El logo debe pesar hasta 2 MB.', field: 'logo' }
  }
  const logoBytes = logo.name ? new Uint8Array(await logo.arrayBuffer()) : null
  return { input: { name, category, password, confirmation, theme, logo: logoBytes } }
}

export default function AccessScreen({ isSetup, initialMessage, notice, onSubmit, onForgot }) {
  const [theme, setTheme] = useState('blue')
  const [error, setError] = useState(initialMessage)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const data = new FormData(form)
    setBusy(true)
    setError(null)

    try {
      const payload = isSetup ? await configurationFrom(data) : { input: data.get('password') }
      const result = payload.error
        ? { ok: false, message: payload.error, field: payload.field }
        : await onSubmit(payload.input)
      if (!result.ok) {
        setError(result.message)
        const field = result.field && form.elements.namedItem(result.field)
        if (!isSetup && field) field.value = ''
        requestAnimationFrame(() => field?.focus?.())
      }
    } catch {
      setError('No se pudo completar la solicitud. Volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="access-page" data-theme={theme}>
      <section className={`access-card${isSetup ? ' access-card-wide' : ''}`} aria-labelledby="access-heading">
        <header className="access-header">
          <span className="access-brand">MyDesk</span>
          <h1 id="access-heading">{isSetup ? 'Configurá tu comercio' : 'Ingresá a MyDesk'}</h1>
          <p>{isSetup ? 'Completá los datos del comercio y creá tu contraseña de acceso.' : 'Ingresá la contraseña del comercio para continuar.'}</p>
        </header>

        {notice && <p className="access-notice" role="status">{notice}</p>}
        <form onSubmit={handleSubmit} aria-busy={busy} noValidate>
          <fieldset className="access-fields" disabled={busy}>
            {isSetup && (
              <div className="field-grid">
                <label className="access-field">
                  Nombre del comercio
                  <input name="name" placeholder="Ingresá el nombre del comercio" required maxLength={100} autoComplete="organization" autoFocus />
                </label>
                <label className="access-field">
                  Rubro del comercio
                  <input name="category" placeholder="Ingresá el rubro" required maxLength={100} />
                </label>
              </div>
            )}

            <div className={isSetup ? 'field-grid' : undefined}>
              <label className="access-field">
                Contraseña de acceso
                <input
                  type="password" name="password" placeholder="Ingresá la contraseña" required maxLength={128}
                  minLength={isSetup ? 8 : undefined}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  autoFocus={!isSetup} aria-describedby={isSetup ? 'password-hint' : undefined}
                />
                {isSetup && <small id="password-hint">Usá al menos 8 caracteres.</small>}
              </label>
              {isSetup && (
                <label className="access-field">
                  Confirmá la contraseña
                  <input type="password" name="confirmation" placeholder="Repetí la contraseña" required maxLength={128} autoComplete="new-password" />
                </label>
              )}
            </div>
            {!isSetup && (
              <button type="button" className="access-link access-forgot" onClick={onForgot}>¿Olvidaste tu contraseña?</button>
            )}

            {isSetup && (
              <>
                <fieldset className="theme-picker">
                  <legend>Color principal</legend>
                  <div className="theme-options">
                    {themes.map(([value, label]) => (
                      <label className="theme-option" key={value}>
                        <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} />
                        <span className="theme-swatch" data-theme={value} aria-hidden="true" />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="access-field">
                  <span>Logo del comercio <small>(opcional)</small></span>
                  <input type="file" name="logo" accept="image/png,image/jpeg" aria-describedby="logo-hint" />
                  <small id="logo-hint">PNG o JPG de hasta 2 MB y 4096 píxeles por lado.</small>
                </label>
              </>
            )}
          </fieldset>

          {error && <p className="access-error" role="alert">{error}</p>}
          <div className="access-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? (isSetup ? 'Guardando…' : 'Verificando…') : (isSetup ? 'Guardar e ingresar' : 'Ingresar')}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
