import { useState } from 'react'
import { presentationText } from './inventory-presentation.js'

const money = (value) => value.toFixed(2).replace('.', ',')
const decimal = (value) => value == null ? '' : String(value).replace('.', ',')
const number = (value) => Number(value.trim().replace(',', '.'))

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
    cost: money(product?.cost ?? 0), price: money(product?.price ?? 0),
    stock: decimal(product?.stock ?? 0), minimumStock: decimal(product?.minimumStock ?? 0),
    categoryId: String(product?.categoryId ?? categoryId ?? ''), categoryName: '',
    formatId: String(product ? product.formatId ?? '' : options.formats.find(format => format.name === 'UNITARIO')?.id ?? ''),
    formatName: '', formatReference: decimal(product?.formatReference),
    margin: '', priceMode: 'price', reason: '',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const cost = number(draft.cost)
  const price = number(draft.price)
  const selectedFormat = draft.formatId === 'new' ? draft.formatName.trim().replace(/\s+/gu, ' ').toLocaleUpperCase('es')
    : options.formats.find(format => String(format.id) === draft.formatId)?.name
  const preview = presentationText(selectedFormat, number(draft.formatReference))
  const margin = price > 0 && Number.isFinite(cost) ? money((price - cost) / price * 100) : ''
  const needsReason = product && (product.cost !== cost || product.stock !== number(draft.stock))

  function change(name, value) {
    setDraft(previous => {
      if (name === 'margin') {
        const nextPrice = cost / (1 - number(value) / 100)
        return { ...previous, margin: value, priceMode: value.trim() ? 'margin' : 'price',
          price: value.trim() && nextPrice >= 0 && nextPrice < 10 ** 10 ? money(nextPrice) : previous.price }
      }
      if (name === 'cost' || name === 'price') return { ...previous, [name]: value, priceMode: 'price' }
      return { ...previous, [name]: value }
    })
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    setBusy(true)
    onBusy?.(true)
    setError(null)
    try {
      const result = await window.mydesk.saveInventoryProduct({
        ...draft,
        id: product?.productId, itemId: product?.id, revision: product?.revision,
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
  return (
    <form className="inventory-product-form" onSubmit={submit} aria-busy={busy}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          <Field {...fields} name="sku" label="Código (opcional)" maxLength={64} placeholder="Automático si lo dejás vacío" />
          <Field {...fields} name="name" label="Nombre" maxLength={120} required autoFocus={Boolean(product)} />
          <Field {...fields} name="brand" label="MARCA" maxLength={80} />
          <Field {...fields} name="cost" label="Costo unitario" numeric maxLength={13} required />
          <Field {...fields} name="price" label="Precio de venta" numeric maxLength={13} required />
          <Field {...fields} draft={{ margin: draft.priceMode === 'margin' ? draft.margin : margin }}
            name="margin" label="Margen sobre venta (%)" numeric maxLength={13} />
          <Field {...fields} name="stock" label="Stock" numeric maxLength={14} required />
          <Field {...fields} name="minimumStock" label="Stock mínimo" numeric maxLength={14} required />
          <Choice name="categoryId" label="Categoría" value={draft.categoryId} error={error?.field} change={change}
            options={options.categories.filter(category => category.active || String(category.id) === draft.categoryId)}
            addLabel="Crear categoría…" />
          {draft.categoryId === 'new' && <Field {...fields} name="categoryName" label="Nombre de la nueva categoría" maxLength={100} required />}
          <Choice name="formatId" label="Formato" value={draft.formatId} error={error?.field} change={change}
            options={options.formats} addLabel="Crear formato…" optional={Boolean(product && !product.formatId)} />
          {draft.formatId === 'new' && <Field {...fields} name="formatName" label="Nombre del nuevo formato" maxLength={40} required />}
          <Field {...fields} name="formatReference" label="Referencia del formato (opcional)" numeric maxLength={14} />
          <p className="inventory-help inventory-field-wide">
            {preview && <><strong>Presentación</strong> · {preview}<br /></>}
            La referencia describe la presentación. El stock y el precio se cargan por separado.
          </p>
          {needsReason && (
            <label className="inventory-field inventory-field-wide">
              Motivo del ajuste
              <textarea name="reason" value={draft.reason} onChange={(event) => change('reason', event.target.value)}
                aria-invalid={error?.field === 'reason'} rows={2} maxLength={250} required />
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
