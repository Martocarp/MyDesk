import { message, t, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'

const email = 'martogithub@gmail.com'
const titles = () => ({
  'verify-recovery': t('recoveryscreen.recover_your_password'),
  'reset-password': t('recoveryscreen.choose_a_new_password'),
  'recovery-code': t('recoveryscreen.save_your_recovery_code'),
  'recovery-contact': t('recoveryscreen.contact_the_developer'),
})

export default function RecoveryScreen({ screen, onContinue, onVerified, onReset, onLogin, onSupport, onBackToCode }) {
  useLanguage()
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
      setFeedback({ ok: false, message: message('accessscreen.could_not_complete_the_request_try_again') })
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
      {display(responseMessage(feedback))}
    </p>
  )

  return (
    <main className="access-page" data-theme={theme}>
      <section className="access-card" aria-labelledby="access-heading">
        <header className="access-header">
          <span className="access-brand">MyDesk</span>
          <h1 id="access-heading">{titles()[view]}</h1>
          {view === 'verify-recovery' && <p>{t('recoveryscreen.enter_the_8_character_code_exactly_matching_uppercase_and_lowercase_letters')}</p>}
          {view === 'reset-password' && <p>{t('recoveryscreen.enter_and_confirm_your_new_password')}</p>}
          {view === 'recovery-contact' && <p>{t('recoveryscreen.email_opens_a_draft_requesting_help_from_the_developer')}</p>}
        </header>

        {view === 'recovery-code' && (
          <>
            <div className="access-code">
              <code aria-label={t('recoveryscreen.recovery_code')}>{code}</code>
              <button type="button" className="access-link" disabled={busy}
                onClick={() => run(window.mydesk.copyRecoveryCode, () => status(message('recoveryscreen.code_copied')))}>{t('recoveryscreen.copy_code')}</button>
            </div>
            <ul className="access-guidance">
              <li>{t('recoveryscreen.keep_the_code_in_a_safe_place_outside_this_pc')}</li>
              <li>{t('recoveryscreen.the_code_is_single_use_save_the_new_one_when_you_replace_it')}</li>
              <li>{t('recoveryscreen.use_a_password_manager_or_keep_a_printed_copy_locked_away')}</li>
              <li>{t('recoveryscreen.store_your_password_in_a_password_manager_and_avoid_sharing_or_reusing_it')}</li>
            </ul>
            <label className="access-confirm">
              <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />{t('recoveryscreen.i_confirm_that_i_saved_my_recovery_code_in_a_safe_place')}</label>
            {feedbackMessage}
            <div className="access-actions">
              <button className="primary-button" type="button" disabled={!confirmed || busy} onClick={() => run(onContinue)}>{t('recoveryscreen.continue')}</button>
            </div>
          </>
        )}

        {(view === 'verify-recovery' || view === 'reset-password') && (
          <form onSubmit={submit} aria-busy={busy}>
            <fieldset className="access-fields" disabled={busy}>
              {view === 'verify-recovery' ? (
                <label className="access-field">{t('recoveryscreen.recovery_code')}<input name="code" placeholder={t('recoveryscreen.enter_the_recovery_code')} required autoFocus autoComplete="off" autoCapitalize="none" spellCheck={false} />
                </label>
              ) : (
                <>
                  <label className="access-field">{t('recoveryscreen.new_password')}<input name="password" placeholder={t('recoveryscreen.enter_the_new_password')} type="password" minLength={8} maxLength={128} autoComplete="new-password" required autoFocus />
                    <small>{t('accessscreen.use_at_least_8_characters')}</small>
                  </label>
                  <label className="access-field">{t('recoveryscreen.confirm_the_new_password')}<input name="confirmation" placeholder={t('recoveryscreen.re_enter_the_new_password')} type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
                  </label>
                </>
              )}
            </fieldset>
            {feedbackMessage}
            <div className="access-actions access-recovery-actions">
              <button type="button" className="access-link" disabled={busy} onClick={() => run(onLogin)}>{t('recoveryscreen.back_to_sign_in')}</button>
              <button type="submit" className="primary-button" disabled={busy}>
                {view === 'verify-recovery' ? t('recoveryscreen.verify_code') : t('recoveryscreen.reset_password')}
              </button>
            </div>
            {view === 'verify-recovery' && (
              <button type="button" className="access-link access-support-link" disabled={busy} onClick={onSupport}>{t('recoveryscreen.don_t_have_your_recovery_code')}</button>
            )}
          </form>
        )}

        {view === 'recovery-contact' && (
          <>
            <p className="access-email">{email}</p>
            <p>{t('recoveryscreen.if_email_does_not_open_copy_the_address_and_use_your_usual_email_service')}</p>
            {feedbackMessage}
            <div className="access-actions access-recovery-actions">
              <button type="button" className="access-link" disabled={busy}
                onClick={() => run(window.mydesk.copyRecoveryEmail, () => status(message('recoveryscreen.address_copied')))}>{t('recoveryscreen.copy_address')}</button>
              <button type="button" className="primary-button" disabled={busy}
                onClick={() => run(window.mydesk.openRecoveryEmail)}>{t('recoveryscreen.send_request_by_email')}</button>
            </div>
            <button type="button" className="access-link access-support-link" disabled={busy} onClick={onBackToCode}>{t('recoveryscreen.back_to_recovery')}</button>
          </>
        )}
      </section>
    </main>
  )
}
