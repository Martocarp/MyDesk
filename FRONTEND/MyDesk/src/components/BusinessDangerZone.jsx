import { useState } from 'react'
import { display, message, responseMessage, t, useLanguage } from '../i18n/language.js'
import Modal from './Modal.jsx'

const losses = ['products', 'categories', 'bundles', 'sales', 'purchases', 'suppliers', 'debts', 'cash', 'history',
  'attachments', 'credentials', 'backups', 'settings']

export default function BusinessDangerZone({ onDeleted }) {
  const language = useLanguage()
  const [step, setStep] = useState(0)
  const [acknowledged, setAcknowledged] = useState(false)
  const [word, setWord] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [restart, setRestart] = useState(false)
  const expected = language === 'en' ? 'DELETE' : 'ELIMINAR'
  const ready = password.length > 0 && word === expected && !busy && !restart

  function cancel() {
    if (busy || restart) return
    if (token) void window.mydesk.cancelBusinessReset(token).catch(() => {})
    setStep(0)
    setAcknowledged(false)
    setWord('')
    setPassword('')
    setToken(null)
    setError(null)
  }

  async function continueReset() {
    if (!acknowledged || busy) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.prepareBusinessReset(acknowledged)
      if (result.ok) {
        setToken(result.token)
        setStep(2)
      } else setError(responseMessage(result))
    } catch { setError(message('reset.start_failed')) }
    finally { setBusy(false) }
  }

  async function remove(event) {
    event.preventDefault()
    if (!ready) return
    setBusy(true)
    setError(null)
    try {
      const result = await window.mydesk.resetBusiness({ token, password, word })
      if (result.ok) onDeleted()
      else {
        setError(responseMessage(result))
        setRestart(Boolean(result.restart))
      }
    } catch { setError(message('reset.restart_required')); setRestart(true) }
    finally { setPassword(''); setBusy(false) }
  }

  return <section className="settings-panel settings-danger" aria-labelledby="danger-heading">
    <h2 id="danger-heading">{t('reset.zone')}</h2>
    <h3>{t('reset.title')}</h3>
    <p className="settings-note">{t('reset.summary')}</p>
    <button type="button" className="inventory-danger" onClick={() => setStep(1)}>{t('reset.title')}</button>
    {step === 1 && <Modal key="warning" title={t('reset.warning_title')} onClose={cancel} busy={busy}>
      <div className="inventory-dialog-body">
        <p>{t('reset.warning')}</p>
        <ul className="business-reset-losses">{losses.map(item => <li key={item}>{t('reset.loss.' + item)}</li>)}</ul>
        <label className="access-confirm"><input type="checkbox" checked={acknowledged} disabled={busy}
          onChange={event => setAcknowledged(event.target.checked)} />{t('reset.acknowledge')}</label>
        {error && <p role="alert" className="inventory-error">{display(error)}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" onClick={cancel} disabled={busy}>{t('common.cancel')}</button>
        <button type="button" className="primary-button" onClick={continueReset} disabled={!acknowledged || busy}>{t('recoveryscreen.continue')}</button>
      </footer>
    </Modal>}
    {step === 2 && <Modal key="confirmation" title={t('reset.title')} onClose={cancel} busy={busy || restart}>
      <form onSubmit={remove} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <label className="inventory-field">{t('settings.current_password')}
            <input name="password" type="password" autoComplete="current-password" maxLength={128}
              value={password} onChange={event => setPassword(event.target.value)} disabled={busy || restart} autoFocus required />
          </label>
          <label className="inventory-field">{t('reset.type_word', { word: expected })}
            <input name="word" value={word} onChange={event => setWord(event.target.value)} disabled={busy || restart}
              autoComplete="off" spellCheck={false} maxLength={16} required />
          </label>
          {error && <p role="alert" className="inventory-error">{display(error)}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" onClick={cancel} disabled={busy || restart}>{t('common.cancel')}</button>
          <button type="submit" className="inventory-danger" disabled={!ready}>{t(busy ? 'reset.processing' : 'reset.confirm')}</button>
        </footer>
      </form>
    </Modal>}
  </section>
}
