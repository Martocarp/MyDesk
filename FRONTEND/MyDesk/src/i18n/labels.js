import { t } from './language.js'

const builtIns = {
  cash: ['Efectivo', 'system_labels.cash'],
  transfer: ['Transferencia', 'system_labels.bank_transfer'],
  card: ['Tarjeta', 'system_labels.card'],
}

export function paymentName(row) {
  return row.name ?? row.methodName ?? builtIns[row.method]?.[0] ?? row.method
}

export function paymentLabel(row) {
  const name = row.name ?? row.methodName
  const id = row.methodId ?? row.method ?? row.id
  const builtIn = Object.hasOwn(builtIns, id) && builtIns[id]
  return builtIn && (!name || name === builtIn[0]) ? t(builtIn[1]) : name ?? id
}

export function formatLabel(format) {
  return format.id === 1 && format.name === 'UNITARIO' ? t('system_labels.unit') : format.name
}

export function cashNote(row) {
  if (row.concept === 'internal_transfer') {
    return t(row.direction < 0 ? 'cash.cash_to_bank_transfer' : 'cash.bank_transfer_to_cash')
  }
  if (row.concept === 'sale_payment' || row.concept === 'debt_payment') {
    const match = /^Venta #(\d+)$/.exec(row.note)
    if (match) return t('sales.sale_v1', { v1: match[1] })
  }
  if (['purchase_payment', 'purchase_shipping', 'supplier_refund'].includes(row.concept)) {
    const match = /^(Mercadería|Reintegro|Envío · Recepción #(\d+)) · Pedido #(\d+)$/.exec(row.note)
    if (match) {
      const detail = row.concept === 'supplier_refund' ? t('purchases.refund') : row.concept === 'purchase_shipping'
        ? t('purchases.shipping_receipt_v1', { v1: match[2] }) : t('purchases.merchandise')
      return t('purchases.v1_order_v2', { v1: detail, v2: match[3] })
    }
  }
  return row.note
}

export function inventoryReason(row) {
  if (row.kind === 'initial' && row.reason === 'Alta de inventario') return t('inventory.inventory_entry')
  if (row.kind === 'sale') {
    const match = /^Venta #(\d+)$/.exec(row.reason)
    if (match) return t('sales.sale_v1', { v1: match[1] })
  }
  if (row.kind === 'restock' && row.purchaseReceipt) {
    const match = /^Recepción del pedido #(\d+)$/.exec(row.reason)
    if (match) return t('purchases.receipt_of_order_v1', { v1: match[1] })
  }
  return row.reason
}
