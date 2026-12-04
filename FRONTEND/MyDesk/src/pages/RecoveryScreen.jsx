import { useState } from 'react'

const email = 'martogithub@gmail.com'
const titles = {
  'verify-recovery': 'Recuperá tu contraseña',
  'reset-password': 'Elegí una nueva contraseña',
  'recovery-code': 'Guardá tu código de recuperación',
  'recovery-contact': 'Contactar al desarrollador',
}

export default function RecoveryScreen({ screen, onContinue, onVerified, onReset, onLogin, onSupport, onBackToCode }) {
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const { view, code, theme } = screen

  async function run(action, success, form) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await action()
      if (result?.ok === false) {
        setFeedback(result)
        requestAnimationFrame(() => form?.elements.namedItem(result.field)?.focus())
      } else {
        success?.(result)
      }
    } catch {
      setFeedback({ ok: false, message: 'No se pudo completar la solicitud. Volvé a intentar.' })
    } finally {
      setBusy(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    if (view === 'verify-recovery') {
      run(() => window.mydesk.verifyRecoveryCode(data.get('code').trim()), onVerified, form)
    } else {
      run(() => window.mydesk.resetAccessPassword(Object.fromEntries(data)), (result) => onReset(result.recoveryCode), form)
    }
  }

  const status = (message) => setFeedback({ ok: true, message })
  const feedbackMessage = feedback && (
    <p className={feedback.ok ? 'access-notice' : 'access-error'} role={feedback.ok ? 'status' : 'alert'}>
      {feedback.message}
    </p>
  )

  return (
    <main className="access-page" data-theme={theme}>
      <section className="access-card" aria-labelledby="access-heading">
        <header className="access-header">
          <span className="access-brand">MyDesk</span>
          <h1 id="access-heading">{titles[view]}</h1>
          {view === 'verify-recovery' && <p>Ingresá el código de 8 caracteres respetando mayúsculas y minúsculas.</p>}
          {view === 'reset-password' && <p>Ingresá y confirmá la nueva contraseña de acceso.</p>}
          {view === 'recovery-contact' && <p>El correo abre un borrador para solicitar asistencia al desarrollador.</p>}
        </header>

        {view === 'recovery-code' && (
          <>
            <div className="access-code">
              <code aria-label="Código de recuperación">{code}</code>
              <button type="button" className="access-link" disabled={busy}
                onClick={() => run(window.mydesk.copyRecoveryCode, () => status('Código copiado.'))}>Copiar código</button>
            </div>
            <ul className="access-guidance">
              <li>Guardá el código en un lugar seguro fuera de esta PC.</li>
              <li>El código es de un solo uso. Guardá el nuevo cuando lo reemplaces.</li>
              <li>Usá un gestor de contraseñas o guardá una copia impresa bajo llave.</li>
              <li>Guardá tu contraseña en un gestor y evitá compartirla o reutilizarla.</li>
            </ul>
            <label className="access-confirm">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              Confirmo que guardé mi código de recuperación en un lugar seguro
            </label>
            {feedbackMessage}
            <div className="access-actions">
              <button className="primary-button" type="button" disabled={!confirmed || busy} onClick={() => run(onContinue)}>
                Continuar
              </button>
            </div>
          </>
        )}

        {(view === 'verify-recovery' || view === 'reset-password') && (
          <form onSubmit={submit} aria-busy={busy}>
            <fieldset className="access-fields" disabled={busy}>
              {view === 'verify-recovery' ? (
                <label className="access-field">
                  Código de recuperación
                  <input name="code" placeholder="Ingresá el código de recuperación" required autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} />
                </label>
              ) : (
                <>
                  <label className="access-field">
                    Nueva contraseña
                    <input name="password" placeholder="Ingresá la nueva contraseña" type="password" minLength={8} maxLength={128} autoComplete="new-password" required autoFocus />
                    <small>Usá al menos 8 caracteres.</small>
                  </label>
                  <label className="access-field">
                    Confirmá la nueva contraseña
                    <input name="confirmation" placeholder="Repetí la nueva contraseña" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
                  </label>
                </>
              )}
            </fieldset>
            {feedbackMessage}
            <div className="access-actions access-recovery-actions">
              <button type="button" className="access-link" disabled={busy} onClick={() => run(onLogin)}>Volver al ingreso</button>
              <button type="submit" className="primary-button" disabled={busy}>
                {view === 'verify-recovery' ? 'Verificar código' : 'Restablecer contraseña'}
              </button>
            </div>
            {view === 'verify-recovery' && (
              <button type="button" className="access-link access-support-link" disabled={busy} onClick={onSupport}>
                ¿No tenés tu código de recuperación?
              </button>
            )}
          </form>
        )}

        {view === 'recovery-contact' && (
          <>
            <p className="access-email">{email}</p>
            <p>Si el correo no abre, copiá la dirección y usá tu servicio de correo habitual.</p>
            {feedbackMessage}
            <div className="access-actions access-recovery-actions">
              <button type="button" className="access-link" disabled={busy}
                onClick={() => run(window.mydesk.copyRecoveryEmail, () => status('Dirección copiada.'))}>Copiar dirección</button>
              <button type="button" className="primary-button" disabled={busy}
                onClick={() => run(window.mydesk.openRecoveryEmail)}>Enviar solicitud por correo</button>
            </div>
            <button type="button" className="access-link access-support-link" disabled={busy} onClick={onBackToCode}>
              Volver a recuperación
            </button>
          </>
        )}
      </section>
    </main>
  )
}
