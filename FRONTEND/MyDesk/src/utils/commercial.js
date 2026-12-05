const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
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
export const timestamp = (value) => dateTime.format(new Date(value.replace(' ', 'T') + 'Z'))
export const decimalInput = (value) => String(value).replace('.', ',')
export const percent = (rate) => percentFormatter.format(rate / 10000)
export const methods = [
  ['cash', 'Efectivo'],
  ['transfer', 'Transferencia'],
  ['card', 'Tarjeta'],
]
export const saleStatus = sale => sale.canceledAt ? 'canceled' : sale.balance <= 0 ? 'paid' : sale.paid > 0 ? 'partial' : 'pending'
export const statusNames = { paid: 'Pagada', partial: 'Parcial', pending: 'Pendiente', canceled: 'Anulada' }
