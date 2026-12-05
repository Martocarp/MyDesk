import { useRef, useState } from 'react'
import { presentationText } from '../utils/inventory-presentation.js'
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
  return (
    <label className="inventory-field">
      {label}
      <select name={name} value={value} required={!optional} aria-invalid={error === name}
        onChange={(event) => change(name, event.target.value)}>
        <option value="">{optional ? 'Sin formato' : 'Seleccioná una opción'}</option>
        {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        <option value="new">{addLabel}</option>
      </select>
    </label>
  )
}

export default function InventoryProductForm({ options, product, categoryId, onSave, onCancel, onBusy }) {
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
  const selectedFormat = draft.formatId === 'new' ? draft.formatName.trim().replace(/\s+/gu, ' ').toLocaleUpperCase('es')
    : options.formats.find(format => String(format.id) === draft.formatId)?.name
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
      [!draft.name.trim(), 'name', 'Completá el nombre.'],
      [cost === null, 'cost', 'Ingresá un costo válido desde cero, con hasta dos decimales.'],
      [price === null && draft.priceMode === 'price', 'price', 'Ingresá un precio válido desde cero, con hasta dos decimales.'],
      [price === null && draft.priceMode === 'margin', 'margin', 'Ingresá un margen inferior al 100 % que produzca un precio válido.'],
      [stock === null, 'stock', 'Ingresá un stock válido desde cero, con hasta tres decimales.'],
      [minimumStock === null, 'minimumStock', 'Ingresá un stock mínimo válido desde cero, con hasta tres decimales.'],
      [draft.categoryId === 'new' && !draft.categoryName.trim(), 'categoryName', 'Completá el nombre de la categoría.'],
      [draft.formatId === 'new' && !draft.formatName.trim(), 'formatName', 'Completá el nombre del formato.'],
      [draft.formatReference.trim() && (!reference || !draft.formatId), 'formatReference', 'Elegí un formato e ingresá una referencia mayor a cero, con hasta tres decimales.'],
      [needsReason && !draft.reason.trim(), 'reason', 'Completá el motivo del ajuste.'],
    ].find(([condition]) => condition)
    if (invalid) {
      const [, field, message] = invalid
      setError({ field, message })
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
      setError({ message: 'No se pudo guardar el producto. Volvé a intentar.' })
    } finally {
      setBusy(false)
      onBusy?.(false)
    }
  }

  const fields = { draft, change, error: error?.field }
  const name = <Field key="name" {...fields} name="name" label="Nombre" placeholder="Ingresá el nombre" maxLength={120} required autoFocus={Boolean(product)} />
  const sku = <Field key="sku" {...fields} name="sku" label="Código (opcional)" maxLength={64} placeholder="Automático si lo dejás vacío" />
  return (
    <form className="inventory-product-form" onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          {product ? [sku, name] : [name, sku]}
          <Field {...fields} name="brand" label="MARCA" placeholder="Ingresá la marca" maxLength={80} />
          <Field {...fields} name="cost" label="Costo unitario" placeholder="0,00" numeric maxLength={13} required />
          <Field {...fields} draft={draft.priceMode === 'margin' ? { price: price === null ? '' : money(price / 100) } : draft}
            name="price" label="Precio de venta" placeholder="0,00" numeric maxLength={13} required={draft.priceMode === 'price'} />
          <Field {...fields} draft={{ margin: draft.priceMode === 'margin' ? draft.margin : margin }}
            name="margin" label="Margen sobre venta (%)" placeholder="Ingresá el porcentaje" numeric maxLength={13} />
          <Field {...fields} name="stock" label="Stock" placeholder="0" numeric maxLength={14} required />
          <Field {...fields} name="minimumStock" label="Stock mínimo" placeholder="0" numeric maxLength={14} required />
          <Choice name="categoryId" label="Categoría" value={draft.categoryId} error={error?.field} change={change}
            options={options.categories.filter(category => category.active || String(category.id) === draft.categoryId)}
            addLabel="Crear categoría…" />
          {draft.categoryId === 'new' && <Field {...fields} name="categoryName" label="Nombre de la nueva categoría" placeholder="Ingresá el nombre de la categoría" maxLength={100} required />}
          <Choice name="formatId" label="Formato" value={draft.formatId} error={error?.field} change={change}
            options={options.formats} addLabel="Crear formato…" optional={Boolean(product && !product.formatId)} />
          {draft.formatId === 'new' && <Field {...fields} name="formatName" label="Nombre del nuevo formato" placeholder="Ingresá el nombre del formato" maxLength={40} required />}
          <Field {...fields} name="formatReference" label="Referencia del formato (opcional)" placeholder="Ingresá la referencia" numeric maxLength={14} />
          <p className="inventory-help inventory-field-wide">
            {preview && <><strong>Presentación</strong> · {preview}<br /></>}
            La referencia describe la presentación. El stock y el precio se cargan por separado.
          </p>
          {needsReason && (
            <label className="inventory-field inventory-field-wide">
              Motivo del ajuste
              <textarea name="reason" value={draft.reason} onChange={(event) => change('reason', event.target.value)}
                aria-invalid={error?.field === 'reason'} placeholder="Escribí el motivo del ajuste" rows={2} maxLength={250} required />
            </label>
          )}
        </fieldset>
        {error && <p className="inventory-error" role="alert">{error.message}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={onCancel}>{product ? 'Cancelar' : 'Volver a Inventario'}</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar producto'}</button>
      </footer>
    </form>
  )
}
