import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useRef, useState } from 'react'
import { presentationText } from '../utils/inventory-presentation.js'
import { formatLabel } from '../i18n/labels.js'
import { parseDecimal } from '../validators/form-values.js'

const money = (value) => value.toFixed(2).replace('.', ',')
const decimal = (value) => value == null ? '' : String(value).replace('.', ',')

function calculatePrice(cost, margin) {
  if (cost === null || margin === null || margin >= 10000 || (cost === 0 && margin !== 0)) return null
  const divisor = BigInt(10000 - margin)
  const cents = Number((BigInt(cost) * 10000n + divisor / 2n) / divisor)
  return cents <= 999999999999 && (cents > 0 || cost === 0) ? cents : null
}

function Field({ name, label, draft, change, error, numeric, maxLength, placeholder, required, autoFocus }) {
  useLanguage()
  return (
    <label className="inventory-field">
      {label}
      <input name={name} value={draft[name]} maxLength={maxLength} inputMode={numeric ? 'decimal' : undefined}
        placeholder={placeholder} required={required} aria-invalid={error === name} autoFocus={autoFocus}
        onChange={(event) => change(name, event.target.value)} />
    </label>
  )
}

function Choice({ name, label, options, value, error, change, addLabel, optional }) {
  useLanguage()
  return (
    <label className="inventory-field">
      {label}
      <select name={name} value={value} required={!optional} aria-invalid={error === name}
        onChange={(event) => change(name, event.target.value)}>
        <option value="">{optional ? t('inventoryproductform.no_format') : t('inventoryproductform.select_an_option')}</option>
        {options.map(option => <option key={option.id} value={option.id}>{name === 'formatId' ? formatLabel(option) : option.name}</option>)}
        <option value="new">{addLabel}</option>
      </select>
    </label>
  )
}

export default function InventoryProductForm({ options, product, categoryId, onSave, onCancel, onBusy }) {
  useLanguage()
  const [draft, setDraft] = useState(() => ({
    sku: product?.sku ?? '', name: product?.name ?? '', brand: product?.brand ?? '',
    cost: product ? money(product.cost) : '', price: product ? money(product.price) : '',
    stock: decimal(product?.stock), minimumStock: decimal(product?.minimumStock),
    categoryId: String(product?.categoryId ?? categoryId ?? ''), categoryName: '',
    formatId: String(product ? product.formatId ?? '' : options.formats.find(format => format.name === 'UNITARIO')?.id ?? ''),
    formatName: '', formatReference: decimal(product?.formatReference),
    margin: '', priceMode: 'price', reason: '',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const operationKey = useRef(null)
  const cost = parseDecimal(draft.cost, 2)
  const stock = parseDecimal(draft.stock, 3)
  const minimumStock = parseDecimal(draft.minimumStock, 3)
  const reference = parseDecimal(draft.formatReference, 3)
  const marginPrice = calculatePrice(cost, parseDecimal(draft.margin, 2, { signed: true, digits: 9 }))
  const price = draft.priceMode === 'price' ? parseDecimal(draft.price, 2) : marginPrice
  const selectedFormat = draft.formatId === 'new' ? { name: draft.formatName.trim().replace(/\s+/gu, ' ').toLocaleUpperCase('es') }
    : options.formats.find(format => String(format.id) === draft.formatId)
  const preview = presentationText(selectedFormat, reference / 1000)
  const margin = price > 0 && cost !== null ? money((price - cost) / price * 100) : ''
  const needsReason = product && cost !== null && stock !== null &&
    (Math.round(product.cost * 100) !== cost || Math.round(product.stock * 1000) !== stock)

  function change(name, value) {
    if (error?.field === name) setError(null)
    setDraft(previous => {
      if (name === 'margin') {
        const nextPrice = calculatePrice(parseDecimal(previous.cost, 2), parseDecimal(value, 2, { signed: true, digits: 9 }))
        return { ...previous, margin: value, priceMode: value.trim() ? 'margin' : 'price',
          price: nextPrice === null ? previous.price : money(nextPrice / 100) }
      }
      if (name === 'price' || name === 'cost') return { ...previous, [name]: value, priceMode: 'price' }
      return { ...previous, [name]: value }
    })
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const invalid = [
      [!draft.name.trim(), 'name', message('inventoryproductform.enter_the_name')],
      [cost === null, 'cost', message('inventorymovement.enter_a_valid_nonnegative_cost_with_up_to_two_decimal_places')],
      [price === null && draft.priceMode === 'price', 'price', message('inventoryproductform.enter_a_valid_nonnegative_price_with_up_to_two_decimal_places')],
      [price === null && draft.priceMode === 'margin', 'margin', message('inventoryproductform.enter_a_margin_below_100_that_produces_a_valid_price')],
      [stock === null, 'stock', message('inventoryproductform.enter_a_valid_nonnegative_stock_quantity_with_up_to_three_decimal_places')],
      [minimumStock === null, 'minimumStock', message('inventoryproductform.enter_a_valid_nonnegative_minimum_stock_with_up_to_three_decimal_places')],
      [draft.categoryId === 'new' && !draft.categoryName.trim(), 'categoryName', message('inventoryeditor.enter_the_category_name')],
      [draft.formatId === 'new' && !draft.formatName.trim(), 'formatName', message('inventoryproductform.enter_the_format_name')],
      [draft.formatReference.trim() && (!reference || !draft.formatId), 'formatReference', message('inventoryproductform.choose_a_format_and_enter_a_reference_greater_than_zero_with_up_to_three_de')],
      [needsReason && !draft.reason.trim(), 'reason', message('inventoryproductform.enter_the_adjustment_reason')],
    ].find(([condition]) => condition)
    if (invalid) {
      const [, field, validationMessage] = invalid
      setError({ field, message: validationMessage })
      form.elements.namedItem(field)?.focus()
      return
    }
    setBusy(true)
    onBusy?.(true)
    setError(null)
    try {
      const result = await window.mydesk.saveInventoryProduct({
        ...draft,
        id: product?.productId, itemId: product?.id, revision: product?.revision,
        operationKey: product ? (operationKey.current ??= crypto.randomUUID()) : undefined,
        categoryId: draft.categoryId === 'new' ? undefined : Number(draft.categoryId),
        categoryName: draft.categoryId === 'new' ? draft.categoryName : undefined,
        formatId: !draft.formatId || draft.formatId === 'new' ? null : Number(draft.formatId),
        formatName: draft.formatId === 'new' ? draft.formatName : undefined,
        formatReference: draft.formatReference.trim(),
      })
      if (result.ok) {
        await onSave(result.item)
      } else {
        const field = (result.field === 'categoryId' && draft.categoryId === 'new') ? 'categoryName' : result.field
        setError({ ...result, field })
        if (field) requestAnimationFrame(() => form.elements.namedItem(field)?.focus())
      }
    } catch {
      setError({ message: message('inventoryproductform.could_not_save_the_product_try_again') })
    } finally {
      setBusy(false)
      onBusy?.(false)
    }
  }

  const fields = { draft, change, error: error?.field }
  const name = <Field key="name" {...fields} name="name" label={t('common.name')} placeholder={t('common.enter_the_name')} maxLength={120} required autoFocus={Boolean(product)} />
  const sku = <Field key="sku" {...fields} name="sku" label={t('inventoryproductform.code_optional')} maxLength={64} placeholder={t('inventorycombos.generated_automatically_if_left_blank')} />
  return (
    <form className="inventory-product-form" onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          {product ? [sku, name] : [name, sku]}
          <Field {...fields} name="brand" label={t('inventoryproductform.brand')} placeholder={t('inventoryproductform.enter_the_brand')} maxLength={80} />
          <Field {...fields} name="cost" label={t('common.unit_cost')} placeholder="0,00" numeric maxLength={13} required />
          <Field {...fields} draft={draft.priceMode === 'margin' ? { price: price === null ? '' : money(price / 100) } : draft}
            name="price" label={t('inventoryproductform.selling_price')} placeholder="0,00" numeric maxLength={13} required={draft.priceMode === 'price'} />
          <Field {...fields} draft={{ margin: draft.priceMode === 'margin' ? draft.margin : margin }}
            name="margin" label={t('inventoryproductform.sales_margin')} placeholder={t('inventoryproductform.enter_the_percentage')} numeric maxLength={13} />
          <Field {...fields} name="stock" label={t('common.stock')} placeholder="0" numeric maxLength={14} required />
          <Field {...fields} name="minimumStock" label={t('inventoryproductform.minimum_stock')} placeholder="0" numeric maxLength={14} required />
          <Choice name="categoryId" label={t('inventoryproductform.category')} value={draft.categoryId} error={error?.field} change={change}
            options={options.categories.filter(category => category.active || String(category.id) === draft.categoryId)}
            addLabel={t('inventoryproductform.create_category')} />
          {draft.categoryId === 'new' && <Field {...fields} name="categoryName" label={t('inventoryproductform.new_category_name')} placeholder={t('inventoryeditor.enter_the_category_name_2')} maxLength={100} required />}
          <Choice name="formatId" label={t('inventoryproductform.format')} value={draft.formatId} error={error?.field} change={change}
            options={options.formats} addLabel={t('inventoryproductform.create_format')} optional={Boolean(product && !product.formatId)} />
          {draft.formatId === 'new' && <Field {...fields} name="formatName" label={t('inventoryproductform.new_format_name')} placeholder={t('inventoryproductform.enter_the_format_name_2')} maxLength={40} required />}
          <Field {...fields} name="formatReference" label={t('inventoryproductform.format_reference_optional')} placeholder={t('inventoryproductform.enter_the_reference')} numeric maxLength={14} />
          <p className="inventory-help inventory-field-wide">
            {preview && <><strong>{t('inventoryproductform.presentation')}</strong> · {preview}<br /></>}{t('inventoryproductform.the_reference_describes_the_presentation_stock_and_price_are_entered_separa')}</p>
          {needsReason && (
            <label className="inventory-field inventory-field-wide">{t('inventoryproductform.adjustment_reason')}<textarea name="reason" value={draft.reason} onChange={(event) => change('reason', event.target.value)}
                aria-invalid={error?.field === 'reason'} placeholder={t('inventoryproductform.enter_the_adjustment_reason_2')} rows={2} maxLength={250} required />
            </label>
          )}
        </fieldset>
        {error && <p className="inventory-error" role="alert">{display(responseMessage(error))}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={onCancel}>{product ? t('common.cancel') : t('inventoryproductform.back_to_inventory')}</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('inventoryproductform.save_product')}</button>
      </footer>
    </form>
  )
}
