import { t } from '../i18n/language.js'
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })

export function presentationText(format, reference, language) {
  if (!format?.name) return ''
  const systemUnit = format.id === 1 && format.name === 'UNITARIO'
  if (!reference) return systemUnit ? t('system_labels.unit', undefined, language) : format.name
  const unit = systemUnit ? t(reference === 1 ? 'inventory_repository.unit' : 'inventory_repository.units', undefined, language) : format.name
  return quantity.format(reference) + ' ' + unit
}
