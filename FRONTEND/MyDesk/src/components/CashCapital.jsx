import { message, t, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useState } from 'react'
import Modal from './Modal.jsx'
import { money } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

export default function CashCapital({ onClose, onSaved }) {
  useLanguage()
  const [mode, setMode] = useState('zero')
  const [virtual, setVirtual] = useState('')
  const [physical, setPhysical] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const virtualCents = virtual.trim() ? parseDecimal(virtual, 2) : 0
  const physicalCents = physical.trim() ? parseDecimal(physical, 2) : 0
  const valid = mode === 'zero' || (virtualCents !== null && physicalCents !== null)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (!valid) {
      setError(message('cashcapital.enter_nonnegative_amounts_with_up_to_two_decimal_places'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.initializeCashCapital({ capitalMode: mode, capitalVirtual: virtual, capitalCash: physical })
      if (result.ok) onSaved()
      else setError(responseMessage(result))
    } catch {
      setError(message('cashcapital.could_not_set_up_initial_capital_try_again'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={t('cashcapital.welcome_to_cash')} busy={busy} warnOnChanges onClose={onClose}
    subtitle={<p className="inventory-meta">{t('cashcapital.before_getting_started_we_need_to_know_your_business_s_available_funds')}</p>}>
    {requestClose => <form onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy} aria-label={t('cashcapital.initial_capital')}>
          {[
            ['zero', t('cashcapital.start_from_zero'), t('cashcapital.start_with_0_in_cash_and_virtual_funds')],
            ['existing', t('cashcapital.i_already_have_capital'), t('cashcapital.enter_the_funds_you_have_available')],
          ].map(([value, title, description]) => <label className="cash-capital-option" key={value}>
            <input type="radio" name="capitalMode" value={value} checked={mode === value} autoFocus={value === 'zero'}
              onChange={() => { setMode(value); setError('') }} />
            <span><strong>{title}</strong><small>{description}</small></span>
          </label>)}
          {mode === 'existing' && <>
            <label className="inventory-field">{t('cashcapital.virtual_funds')}<input name="capitalVirtual" inputMode="decimal" maxLength={13} placeholder="0,00" value={virtual}
                aria-invalid={virtualCents === null} onChange={event => { setVirtual(event.target.value); setError('') }} />
            </label>
            <label className="inventory-field">{t('cashcapital.cash_on_hand')}<input name="capitalCash" inputMode="decimal" maxLength={13} placeholder="0,00" value={physical}
                aria-invalid={physicalCents === null} onChange={event => { setPhysical(event.target.value); setError('') }} />
            </label>
          </>}
        </fieldset>
        <output className="cash-capital-total">
          <span>{t('cashcapital.total_initial_capital')}</span>
          <strong>{valid ? money(mode === 'zero' ? 0 : virtualCents + physicalCents) : '—'}</strong>
        </output>
        {error && <p className="inventory-error" role="alert">{display(error)}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{t('cashcapital.not_now')}</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('cashcapital.confirm_and_start')}</button>
      </footer>
    </form>}
  </Modal>
}
