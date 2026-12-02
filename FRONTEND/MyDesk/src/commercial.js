const currency = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const dateTime = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })
const quantityFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })

export const money = (cents) => currency.format(cents / 100)
export const quantity = (units) => quantityFormatter.format(units / 1000)
export const timestamp = (value) => dateTime.format(new Date(value.replace(' ', 'T') + 'Z'))
export const decimalInput = (value) => String(value).replace('.', ',')
export const methods = [
  ['cash', 'Efectivo'],
  ['transfer', 'Transferencia'],
  ['card', 'Tarjeta'],
]
