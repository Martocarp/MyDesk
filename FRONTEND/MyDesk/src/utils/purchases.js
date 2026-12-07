import { t } from '../i18n/language.js'
export const receptionLabels = () => ({ pending: t('common.pending'), partial: t('purchases.partially_received'), received: t('purchasedetail.received'), canceled: t('purchasedetail.canceled') })
export const financialLabels = () => ({ pending: t('common.payment_pending'), paid: t('purchases.paid'), refund: t('purchasedetail.refund_pending') })
export const purchaseFinancialLabel = order => order.status === 'canceled' && order.financial === 'paid'
  ? t('purchases.obligation_canceled') : financialLabels()[order.financial]

export function purchasePayments(form) {
  const methods = form.getAll('purchaseMethod')
  return form.getAll('purchaseAmount').map((amount, index) => ({ method: methods[index], amount }))
}
