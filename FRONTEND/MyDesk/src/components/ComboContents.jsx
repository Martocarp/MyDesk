import { t, useLanguage } from '../i18n/language.js'
import { quantity } from '../utils/commercial.js'

export default function ComboContents({ components }) {
  useLanguage()
  return <ul className="combo-contents" aria-label={t('combocontents.products_per_bundle')}>
    {components.map(row => <li key={row.itemId}>{quantity(row.quantity)} × {row.name}</li>)}
  </ul>
}
