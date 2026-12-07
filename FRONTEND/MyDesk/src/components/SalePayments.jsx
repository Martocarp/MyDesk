import { paymentLabel } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage, plural } from '../i18n/language.js'
import { useRef, useState } from 'react'
import { decimalInput, money, percent } from '../utils/commercial.js'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import Modal from './Modal.jsx'
import { fileTypes, readSaleFile, readSaleFiles } from '../services/sale-files.js'
import { parseDecimal } from '../validators/form-values.js'

function paymentRow(amount, method) {
  return { id: crypto.randomUUID(), amount, method, file: null }
}

export default function SalePayments({ checkout, debt, cashOpen, sessionId, preferredPayment = 'cash', onSubmit, onClose, inline = false }) {
  useLanguage()
  const { rows, loadError, reload } = usePaymentMethods()
  const operationKey = useRef(null)
  const [type, setType] = useState(debt || !cashOpen ? 'debt' : 'ticket')
  const total = debt?.balance ?? checkout.total
  const [payments, setPayments] = useState(() => cashOpen && total > 0
    ? [paymentRow(decimalInput(total / 100), preferredPayment)]
    : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [files, setFiles] = useState([])
  const methods = (rows ?? []).filter(method => method.active)
  const methodById = new Map(methods.map(method => [method.id, method]))
  const defaultMethod = methodById.get(preferredPayment) ?? methodById.get('cash')
  const priced = payments.map(payment => {
    const method = methodById.get(payment.method) ?? defaultMethod
    const base = parseDecimal(payment.amount, 2)
    const surcharge = base > 0 && method ? Number((BigInt(base) * BigInt(method.rate) + 5000n) / 10000n) : null
    return { ...payment, method, base, surcharge }
  })
  const validAmounts = priced.every(row => row.surcharge !== null && row.base + row.surcharge <= 999999999999)
  const paid = validAmounts ? priced.reduce((sum, row) => sum + row.base, 0) : null
  const surcharge = validAmounts ? priced.reduce((sum, row) => sum + row.surcharge, 0) : null

  function changeType(value) {
    setError('')
    setType(value)
    setPayments(value === 'ticket' && total ? [paymentRow(decimalInput(total / 100), preferredPayment)] : [])
  }

  function changeRow(id, changes) {
    setError('')
    setPayments(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || (cashOpen && (!rows || loadError))) return
    const debtor = new FormData(event.currentTarget).get('debtor')?.trim()
    if (!debt && type === 'debt' && !debtor) {
      setError(message('salepayments.enter_the_debtor_s_name'))
      return
    }
    if (!validAmounts) {
      setError(message('salepayments.enter_payment_amounts_greater_than_zero_with_up_to_two_decimal_places_and_w'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const entries = await Promise.all(priced.map(async ({ amount, method, file }) => ({
        amount, method: method.id, expectedRate: method.rate,
        attachment: file ? await readSaleFile(file) : null,
      })))
      operationKey.current ??= crypto.randomUUID()
      const input = { operationKey: operationKey.current, payments: entries, sessionId }
      const documents = debt ? [] : await readSaleFiles(files)
      const result = debt
        ? await window.mydesk.payDebt({ ...input, saleId: debt.id })
        : await window.mydesk.checkout({ ...input, documents, type, debtor, revision: checkout.revision, expectedTotal: total })
      if (result.ok) onSubmit(result.data)
      else setError(responseMessage(result))
    } catch (error) {
      setError(error.messageI18n ?? message('salepayments.could_not_confirm_the_operation_try_again_from_this_form'))
    } finally {
      setBusy(false)
    }
  }

  const title = debt ? t('saledetail.collect_debt') : t('salepayments.confirm_sale')
  const subtitle = <p className="inventory-meta">{debt ? t('salepayments.base_balance') : t('salepayments.base_sale_amount')} · {money(total)}</p>
  const paymentTotal = (
    <div className="ticket-payment-total">
      <span>{t('salepayments.total_to_collect')}</span><strong className="sale-accent">{validAmounts ? money(paid + surcharge) : '—'}</strong>
      {validAmounts && <small>{paid > total ? t('salepayments.payments_exceed_the_base_amount') : paid === total ? t('salepayments.full_payment') : paid > 0 ? t('salepayments.partial_payment') : t('salepayments.payment_pending')}</small>}
      {validAmounts && paid < total && <small>{t('salepayments.outstanding_balance') + ' '}{money(total - paid)}</small>}
    </div>
  )
  const feedback = error && <p className="inventory-error" role="alert">{display(error)}</p>
  const form = (requestClose, markChanged) => <form onSubmit={submit} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset disabled={busy} className="inventory-fields">
            {!debt && (
              <label className="inventory-field">{t('salepayments.sale_type')}<select value={type} onChange={(event) => changeType(event.target.value)}>
                  <option value="ticket" disabled={!cashOpen}>{t('salepayments.paid_receipt')}</option>
                  <option value="debt">{t('salepayments.sale_on_account')}</option>
                </select>
              </label>
            )}
            {!debt && (
              <label className="inventory-field">{type === 'debt' ? t('salepayments.debtor_name') : t('salepayments.customer_optional')}
                <input name="debtor" maxLength={120} placeholder={t('common.enter_the_name')} required={type === 'debt'} />
              </label>
            )}
            {!cashOpen && <p className="commercial-muted inventory-field-wide">{t('salepayments.cash_is_closed_you_can_record_a_sale_on_account_without_an_initial_payment')}</p>}
            {cashOpen && !rows && !loadError && <p role="status">{t('common.loading_payment_methods')}</p>}
            {cashOpen && loadError && <p role="alert" className="inventory-error">{t('common.could_not_load_payment_methods') + ' '}<button
              type="button" className="inventory-quiet" onClick={reload}>{t('common.try_again')}</button></p>}
            {cashOpen && rows && (
              <div className="inventory-field-wide">
                {priced.map((payment, index) => (
                  <fieldset key={payment.id} className="inventory-fields inventory-variant">
                    <legend>{t('common.payment') + ' '}{index + 1}</legend>
                    <label className="inventory-field">{t('common.payment_method')}<select value={payment.method?.id} onChange={event => changeRow(payment.id, { method: event.target.value })}>
                        {methods.map(method => <option value={method.id} key={method.id}>{paymentLabel(method)}</option>)}
                      </select>
                    </label>
                    <label className="inventory-field">{t('salepayments.base_amount_ars')}<input value={payment.amount} onChange={event => changeRow(payment.id, { amount: event.target.value })}
                        inputMode="decimal" maxLength={13} placeholder="0,00" required />
                    </label>
                    <p className="commercial-muted inventory-field-wide">{t('salepayments.surcharge') + ' '}{percent(payment.method?.rate ?? 0)}{payment.surcharge !== null && t('salepayments.v1_to_collect_v2', { v1: money(payment.surcharge), v2: money(payment.base + payment.surcharge) })}
                    </p>
                    <details className="sale-extras inventory-field-wide">
                      <summary>{t('salepayments.payment_receipt')}{payment.file && t('salepayments.selected')}</summary>
                      <label className="inventory-field">{t('salepayments.pdf_or_image')}<input type="file" accept={fileTypes} onChange={event => changeRow(payment.id, { file: event.target.files[0] })} />
                      </label>
                    </details>
                    <button type="button" className="inventory-quiet" onClick={() => {
                      markChanged()
                      setPayments(previous => previous.filter(row => row.id !== payment.id))
                    }}>{t('purchasepayments.remove_payment')}</button>
                  </fieldset>
                ))}
                <button type="button" className="inventory-secondary" disabled={payments.length >= 10} onClick={() => {
                  markChanged()
                  setPayments(previous => [...previous, paymentRow(validAmounts && paid < total ? decimalInput((total - paid) / 100) : '', preferredPayment)])
                }}>{t('purchasepayments.add_payment')}</button>
                {validAmounts && <p className="commercial-muted">{t('salepayments.base_payment_amounts') + ' '}{money(paid)}{' ' + t('salepayments.total_surcharge') + ' '}{money(surcharge)}</p>}
              </div>
            )}
          </fieldset>
          {!debt && <details className="sale-extras">
            <summary>{t('salepayments.sale_documents')}{files.length > 0 && plural('salepayments.selected_count', files.length)}</summary>
            <label className="inventory-field">{t('saledetail.pdf_or_images') + ' '}<input type="file" accept={fileTypes} multiple disabled={busy}
              onChange={event => setFiles([...event.target.files])} /></label>
          </details>}
          {!inline && <>{paymentTotal}{display(feedback)}</>}
        </div>
        <footer className="inventory-dialog-footer">
          {inline && <>{paymentTotal}{display(feedback)}</>}
          <div className="commercial-actions ticket-payment-buttons">
            <button type="button" className="inventory-secondary" onClick={requestClose} disabled={busy}>{inline ? t('salepayments.back_to_cart') : t('common.cancel')}</button>
            <button type="submit" className="primary-button" disabled={busy || (cashOpen && (!rows || loadError))}>
              {busy ? t('salepayments.confirming') : (debt ? t('salepayments.record_payment') : t('salepayments.confirm_sale'))}
            </button>
          </div>
        </footer>
      </form>
  return inline ? <div className="ticket-payment-panel"><h2>{title}</h2>{subtitle}{form(onClose, () => {})}</div>
    : <Modal title={title} busy={busy} onClose={onClose} warnOnChanges subtitle={subtitle}>{form}</Modal>
}
