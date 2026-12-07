import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import '../styles/AccessScreen.css'

const themes = () => ([
  ['blue', t('accessscreen.french_blue')],
  ['red', t('accessscreen.red')],
  ['green', t('accessscreen.green')],
  ['violet', t('accessscreen.purple')],
])

async function configurationFrom(formData) {
  const { name, category, password, confirmation, theme, logo } = Object.fromEntries(formData)
  if (!name.trim()) return { error: message('accessscreen.enter_the_business_name'), field: 'name' }
  if (!category.trim()) return { error: message('accessscreen.enter_the_business_type'), field: 'category' }
  if (logo.size > 2 * 1024 * 1024) {
    return { error: message('accessscreen.the_logo_must_be_no_larger_than_2_mb'), field: 'logo' }
  }
  const logoBytes = logo.name ? new Uint8Array(await logo.arrayBuffer()) : null
  return { input: { name, category, password, confirmation, theme, logo: logoBytes } }
}

export default function AccessScreen({ isSetup, initialMessage, notice, onSubmit, onForgot }) {
  useLanguage()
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
        setError(responseMessage(result))
        const field = result.field && form.elements.namedItem(result.field)
        if (!isSetup && field) field.value = ''
        requestAnimationFrame(() => field?.focus?.())
      }
    } catch {
      setError(message('accessscreen.could_not_complete_the_request_try_again'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="access-page" data-theme={theme}>
      <section className={`access-card${isSetup ? ' access-card-wide' : ''}`} aria-labelledby="access-heading">
        <header className="access-header">
          <span className="access-brand">MyDesk</span>
          <h1 id="access-heading">{isSetup ? t('accessscreen.set_up_your_business') : t('accessscreen.sign_in_to_mydesk')}</h1>
          <p>{isSetup ? t('accessscreen.enter_your_business_details_and_create_your_password') : t('accessscreen.enter_the_business_password_to_continue')}</p>
        </header>

        {notice && <p className="access-notice" role="status">{display(notice)}</p>}
        <form onSubmit={handleSubmit} aria-busy={busy} noValidate>
          <fieldset className="access-fields" disabled={busy}>
            {isSetup && (
              <div className="field-grid">
                <label className="access-field">{t('accessscreen.business_name')}<input name="name" placeholder={t('accessscreen.enter_the_business_name_2')} required maxLength={100} autoComplete="organization" autoFocus />
                </label>
                <label className="access-field">{t('accessscreen.business_type')}<input name="category" placeholder={t('accessscreen.enter_the_business_type_2')} required maxLength={100} />
                </label>
              </div>
            )}

            <div className={isSetup ? 'field-grid' : undefined}>
              <label className="access-field">{t('accessscreen.access_password')}<input
                  type="password" name="password" placeholder={t('accessscreen.enter_the_password')} required maxLength={128}
                  minLength={isSetup ? 8 : undefined}
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  autoFocus={!isSetup} aria-describedby={isSetup ? 'password-hint' : undefined}
                />
                {isSetup && <small id="password-hint">{t('accessscreen.use_at_least_8_characters')}</small>}
              </label>
              {isSetup && (
                <label className="access-field">{t('accessscreen.confirm_the_password')}<input type="password" name="confirmation" placeholder={t('accessscreen.re_enter_the_password')} required maxLength={128} autoComplete="new-password" />
                </label>
              )}
            </div>
            {!isSetup && (
              <button type="button" className="access-link access-forgot" onClick={onForgot}>{t('accessscreen.forgot_your_password')}</button>
            )}

            {isSetup && (
              <>
                <fieldset className="theme-picker">
                  <legend>{t('accessscreen.primary_color')}</legend>
                  <div className="theme-options">
                    {themes().map(([value, label]) => (
                      <label className="theme-option" key={value}>
                        <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} />
                        <span className="theme-swatch" data-theme={value} aria-hidden="true" />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="access-field">
                  <span>{t('accessscreen.business_logo') + ' '}<small>{t('accessscreen.optional')}</small></span>
                  <input type="file" name="logo" accept="image/png,image/jpeg" aria-describedby="logo-hint" />
                  <small id="logo-hint">{t('accessscreen.png_or_jpg_up_to_2_mb_and_4096_pixels_per_side')}</small>
                </label>
              </>
            )}
          </fieldset>

          {error && <p className="access-error" role="alert">{display(error)}</p>}
          <div className="access-actions">
            <button className="primary-button" type="submit" disabled={busy}>
              {busy ? (isSetup ? t('common.saving') : t('accessscreen.verifying')) : (isSetup ? t('accessscreen.save_and_sign_in') : t('accessscreen.sign_in'))}
            </button>
          </div>
        </form>
      </section>
    </main>
  )
}
