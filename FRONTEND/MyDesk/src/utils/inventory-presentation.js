const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })

export function presentationText(format, reference) {
  if (!format) return ''
  if (!reference) return format
  const unit = format === 'UNITARIO' ? (reference === 1 ? 'UNIDAD' : 'UNIDADES') : format
  return quantity.format(reference) + ' ' + unit
}
