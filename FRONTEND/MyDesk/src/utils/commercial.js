import { t, formatDate } from '../i18n/language.js'
const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantityFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const percentFormatter = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 2 })

export function money(cents) {
  if (Number.isSafeInteger(cents)) {
    if (Math.abs(cents) < 2 ** 46) return currency.format(cents / 100)
  } else if (typeof cents !== 'string' || !/^-?\d+$/.test(cents)) {
    return currency.format(Number(cents) / 100)
  }
  const digits = String(cents).replace('-', '').padStart(3, '0')
  const sign = String(cents).startsWith('-') ? '-' : ''
  return currency.format(`${sign}${digits.slice(0, -2)}.${digits.slice(-2)}`)
}
export const quantity = (units) => quantityFormatter.format(units / 1000)
export const timestamp = value => formatDate(new Date(value.replace(' ', 'T') + 'Z'), 'short', 'short')
export const decimalInput = (value) => String(value).replace('.', ',')
export const percent = (rate) => percentFormatter.format(rate / 10000)
export const methods = () => ([
  ['cash', t('cashtransfer.cash')],
  ['transfer', t('commercial.bank_transfer')],
  ['card', t('commercial.card')],
])
export const saleStatus = sale => sale.canceledAt ? 'canceled' : sale.balance <= 0 ? 'paid' : sale.paid > 0 ? 'partial' : 'pending'
export const statusNames = () => ({ paid: t('commercial.paid'), partial: t('commercial.partial'), pending: t('common.pending'), canceled: t('commercial.canceled') })
