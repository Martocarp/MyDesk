import { paymentLabel } from '../i18n/labels.js'
import { t, useLanguage } from '../i18n/language.js'
import { useState } from 'react'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import { decimalInput, money } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'

export default function PurchasePayments({ total, single }) {
  useLanguage()
  const { rows: methods, loadError, reload } = usePaymentMethods()
  const [payments, setPayments] = useState(() => [{ id: crypto.randomUUID(), amount: decimalInput(total / 100) }])
  const available = methods?.filter(method => method.active && ['cash', 'transfer'].includes(method.ledgerMethod))
  const assigned = payments.reduce((sum, row) => sum + (parseDecimal(row.amount, 2) ?? 0), 0)
  if (loadError) return <p role="alert" className="inventory-error">{t('common.could_not_load_payment_methods') + ' '}<button type="button" className="inventory-quiet" onClick={reload}>{t('purchasepayments.retry')}</button></p>
  if (!available) return <p role="status">{t('common.loading_payment_methods')}</p>
  return <fieldset className="inventory-fields inventory-field-wide">
    <legend>{single ? t('purchasepayments.refund_method') : t('paymentmethodssettings.payment_methods')}</legend>
    {payments.map((row, index) => <div className="purchase-payment inventory-field-wide" key={row.id}>
      <label className="inventory-field">{t('purchasepayments.method') + ' '}{index + 1}<select name="purchaseMethod" required>
        {available.map(method => <option value={method.id} key={method.id}>{paymentLabel(method)}</option>)}
      </select></label>
      <label className="inventory-field">{t('common.amount_ars')}<input name="purchaseAmount" inputMode="decimal" placeholder="0,00" maxLength={13}
        value={row.amount} required onChange={event => setPayments(previous => previous.map(entry => entry.id === row.id ? { ...entry, amount: event.target.value } : entry))} /></label>
      {payments.length > 1 && <button type="button" className="inventory-quiet inventory-remove"
        onClick={() => setPayments(previous => previous.filter(entry => entry.id !== row.id))}>{t('purchasepayments.remove_payment')}</button>}
    </div>)}
    {!single && <button type="button" className="inventory-secondary" onClick={() => setPayments(previous => [...previous, {
      id: crypto.randomUUID(), amount: assigned < total ? decimalInput((total - assigned) / 100) : '',
    }])}>{t('purchasepayments.add_payment')}</button>}
    <p className="inventory-meta inventory-field-wide">{t('purchasepayments.allocated') + ' '}{money(assigned)}{' ' + t('purchaselist.of') + ' '}{money(total)}.</p>
  </fieldset>
}
