export const receptionLabels = { pending: 'Pendiente', partial: 'Recibido parcialmente', received: 'Recibido', canceled: 'Cancelado' }
export const financialLabels = { pending: 'Pendiente de pago', paid: 'Pagado', refund: 'Reintegro pendiente' }
export const purchaseFinancialLabel = order => order.status === 'canceled' && order.financial === 'paid'
  ? 'Obligación cancelada' : financialLabels[order.financial]

export function purchasePayments(form) {
  const methods = form.getAll('purchaseMethod')
  return form.getAll('purchaseAmount').map((amount, index) => ({ method: methods[index], amount }))
}
