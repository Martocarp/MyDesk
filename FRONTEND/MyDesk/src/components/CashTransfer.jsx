import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useRef, useState } from 'react'
import Modal from './Modal.jsx'
import { parseDecimal } from '../validators/form-values.js'

export default function CashTransfer({ snapshot, formatMoney, onClose, onSaved }) {
  useLanguage()
  const [from, setFrom] = useState('transfer')
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = useRef(null)
  const { available, active } = snapshot
  const origin = Math.max(0, from === 'cash' ? Math.min(available.physical, active?.expected ?? 0) : available.virtual)
  const cents = parseDecimal(amount, 2)
  const valid = cents !== null && cents > 0 && cents <= origin
  const delta = valid ? (from === 'cash' ? cents : -cents) : 0

  async function submit(event) {
    event.preventDefault()
    if (busy || !active) return
    if (!valid) { setError(message('cashtransfer.enter_an_amount_greater_than_zero_that_does_not_exceed_the_available_source')); return }
    key.current ??= crypto.randomUUID()
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.transferCash({ from, amount, sessionId: active.id, operationKey: key.current })
      if (result.ok) onSaved()
      else setError(responseMessage(result))
    } catch { setError(message('cashtransfer.could_not_confirm_the_transfer_try_again')) }
    finally { setBusy(false) }
  }

  return <Modal title={t('cashtransfer.internal_transfer')} compact busy={busy} onClose={onClose} warnOnChanges>
    {close => <form onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        {!active && <p className="inventory-error" role="alert">{t('cashtransfer.open_cash_so_the_transfer_can_be_recorded_in_the_session')}</p>}
        <fieldset className="inventory-fields inventory-fields-single" disabled={busy || !active}>
          <label className="inventory-field">{t('cashtransfer.transfer_direction')}<select value={from} onChange={event => { setFrom(event.target.value); setError('') }}>
            <option value="transfer">{t('cash.bank_transfer_to_cash')}</option><option value="cash">{t('cash.cash_to_bank_transfer')}</option>
          </select></label>
          <label className="inventory-field">{t('cashtransfer.amount_to_transfer')}<input inputMode="decimal" value={amount} placeholder="0,00" maxLength={13} required
            onChange={event => { setAmount(event.target.value); setError('') }} /></label>
          <p className="inventory-meta">{t('cashtransfer.available_at_source') + ' '}{formatMoney(origin)}</p>
        </fieldset>
        <dl className="commercial-grid commercial-totals">
          {[[t('cashtransfer.virtual'), available.virtual + delta], [t('cashtransfer.cash'), available.physical - delta], [t('cashtransfer.total'), available.total]].map(([label, value]) =>
            <div key={label}><dt>{label}{' ' + t('cashtransfer.resulting')}</dt><dd>{formatMoney(value)}</dd></div>)}
        </dl>
        {error && <p className="inventory-error" role="alert">{display(error)}</p>}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" disabled={busy} onClick={close}>{t('common.cancel')}</button>
        <button type="submit" className="primary-button" disabled={busy || !active}>{t('cashtransfer.confirm_transfer')}</button></footer>
    </form>}
  </Modal>
}
