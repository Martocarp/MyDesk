import { useEffect, useRef, useState } from 'react'

const moneyInput = (value = 0) => value.toFixed(2).replace('.', ',')
const stockInput = (value = 0) => String(value).replace('.', ',')
const number = (value) => Number(value.replace(',', '.'))

function draft(item = {}) {
  return {
    key: item.id ?? crypto.randomUUID(),
    id: item.id, valueOne: item.valueOne ?? '', valueTwo: item.valueTwo ?? '',
    sku: item.sku ?? '', barcode: item.barcode ?? '', active: item.active ?? true,
    price: moneyInput(item.price), cost: moneyInput(item.cost), margin: '', priceMode: 'price',
    stock: stockInput(item.stock), minimumStock: stockInput(item.minimumStock), reason: '',
  }
}

function ItemFields({ item, original, attributeOne, attributeTwo, onChange, onRemove, errorField }) {
  const cost = number(item.cost)
  const price = number(item.price)
  const margin = price > 0 && Number.isFinite(cost) ? (price - cost) / price * 100 : null
  const needsReason = original && (cost !== original.cost || number(item.stock) !== original.stock)
  const text = (name, label, maxLength, optional = false) => (
    <label className="inventory-field">
      {label}
      <input name={name} value={item[name]} maxLength={maxLength}
        aria-invalid={errorField === name} required={!optional} onChange={(event) => onChange({ [name]: event.target.value })} />
    </label>
  )
  const numeric = (name, label, maxLength, extra = {}) => (
    <label className="inventory-field">
      {label}
      <input name={name} inputMode="decimal" value={item[name]} maxLength={maxLength}
        aria-invalid={errorField === name} required onChange={(event) => onChange({ [name]: event.target.value, ...extra })} />
    </label>
  )

  function changeMargin(value) {
    const percent = number(value)
    const rawPrice = cost / (1 - percent / 100)
    const valid = value.trim() && percent < 100 && Number.isFinite(rawPrice) && rawPrice >= 0 && rawPrice < 10 ** 10
    onChange({ margin: value, priceMode: 'margin', price: valid ? moneyInput(rawPrice) : item.price })
  }

  return (
    <>
      {attributeOne && text('valueOne', attributeOne, 40)}
      {attributeTwo && text('valueTwo', attributeTwo, 40)}
      {text('sku', 'SKU', 64)}
      {text('barcode', 'Código de barras (opcional)', 64, true)}
      {numeric('cost', 'Costo unitario', 13, { priceMode: 'price' })}
      {numeric('price', 'Precio de venta', 13, { priceMode: 'price' })}
      <label className="inventory-field">
        Margen sobre venta (%)
        <input name="margin" inputMode="decimal" maxLength={13} value={item.priceMode === 'margin'
          ? item.margin : (margin == null ? '' : moneyInput(margin))}
          onChange={(event) => changeMargin(event.target.value)} aria-invalid={errorField === 'margin'} />
      </label>
      {numeric('stock', 'Stock', 14)}
      {numeric('minimumStock', 'Stock mínimo', 14)}
      {attributeOne && (
        <label className="inventory-check">
          <input type="checkbox" checked={item.active} onChange={(event) => onChange({ active: event.target.checked })} />
          Variante activa
        </label>
      )}
      {needsReason && (
        <label className="inventory-field inventory-field-wide">
          Motivo del ajuste
          <textarea name="reason" maxLength={250} rows={2} value={item.reason} aria-invalid={errorField === 'reason'}
            onChange={(event) => onChange({ reason: event.target.value })} required />
        </label>
      )}
      {onRemove && <button type="button" className="inventory-quiet" onClick={onRemove}>Quitar variante nueva</button>}
    </>
  )
}

export default function InventoryEditor({ editor, categories, measures, onClose, onSave }) {
  const dialogRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { type, item, categoryId } = editor
  const isProduct = type === 'product'
  const isMeasure = type === 'measure'
  const [attributeOne, setAttributeOne] = useState(item?.attributeOne ?? '')
  const [attributeTwo, setAttributeTwo] = useState(item?.attributeTwo ?? '')
  const [items, setItems] = useState(() => item?.items?.map(draft) ?? [draft()])
  const [variable, setVariable] = useState(Boolean(item?.attributeOne))
  const title = isProduct ? (item ? 'Editar producto' : 'Agregar producto')
    : (isMeasure ? 'Nueva unidad de medida' : (item ? 'Editar categoría' : 'Nueva categoría'))

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    dialog.querySelector('[name="name"]').focus({ preventScroll: true })
    return () => dialog.close()
  }, [])

  function close() {
    dialogRef.current.close()
    onClose()
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const formData = new FormData(form)
    let input
    let save
    if (isProduct) {
      input = {
        name: formData.get('name'), description: formData.get('description'), brand: formData.get('brand'),
        categoryId: Number(formData.get('categoryId')), measureId: Number(formData.get('measureId')),
        active: formData.has('active'), attributeOne: variable ? attributeOne : '',
        attributeTwo: variable ? attributeTwo : '',
        items,
      }
      if (item) Object.assign(input, { id: item.id, revision: item.revision })
      save = window.mydesk.saveInventoryProduct
    } else {
      input = { name: formData.get('name') }
      if (isMeasure) input.fractional = formData.has('fractional')
      if (item) Object.assign(input, { id: item.id, active: formData.has('active') })
      save = isMeasure ? window.mydesk.saveInventoryMeasure : window.mydesk.saveInventoryCategory
    }
    setError(null)
    setBusy(true)
    try {
      const result = await save(input)
      if (result.ok) {
        dialogRef.current.close()
        onSave(result.item)
      } else {
        setError(result)
        if (result.field) requestAnimationFrame(() => form.querySelector(`[name="${result.field}"]`)?.focus())
      }
    } catch {
      setError({ message: 'No se pudo guardar. Volvé a intentar.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog ref={dialogRef} className="inventory-dialog" aria-labelledby="inventory-editor-heading"
      onCancel={(event) => { event.preventDefault(); if (!busy) close() }}>
      <form onSubmit={submit} aria-busy={busy}>
        <header className="inventory-dialog-header"><h2 id="inventory-editor-heading">{title}</h2></header>
        <div className="inventory-dialog-body">
          <fieldset className={isProduct ? 'inventory-fields' : 'inventory-fields inventory-fields-single'} disabled={busy}>
            <label className="inventory-field">
              {isProduct ? 'Nombre' : (isMeasure ? 'Nombre de la unidad' : 'Nombre de la categoría')}
              <input name="name" maxLength={isProduct ? 120 : (isMeasure ? 40 : 100)}
                defaultValue={item?.name} aria-invalid={error?.field === 'name'} required autoFocus />
            </label>
            {isProduct && (
              <>
                <label className="inventory-field">
                  Categoría
                  <select name="categoryId" defaultValue={item?.categoryId ?? categoryId ?? ''}
                    aria-invalid={error?.field === 'categoryId'} required>
                    <option value="" disabled>Seleccioná una categoría</option>
                    {categories.filter(category => category.active || category.id === item?.categoryId).map(category => (
                      <option value={category.id} key={category.id}>{category.name}</option>
                    ))}
                  </select>
                </label>
                <label className="inventory-field">
                  Marca (opcional)
                  <input name="brand" maxLength={80} defaultValue={item?.brand} />
                </label>
                <label className="inventory-field">
                  Unidad de medida
                  <select name="measureId" defaultValue={item?.measureId ?? 1} aria-invalid={error?.field === 'measureId'}>
                    {measures.map(measure => <option value={measure.id} key={measure.id}>{measure.name}</option>)}
                  </select>
                </label>
                <label className="inventory-field inventory-field-wide">
                  Descripción (opcional)
                  <textarea name="description" maxLength={1000} rows={2} defaultValue={item?.description} />
                </label>
                <label className="inventory-check inventory-field-wide">
                  <input type="checkbox" checked={variable} disabled={items.length > 1}
                    onChange={(event) => setVariable(event.target.checked)} />
                  Tiene variantes
                </label>
                {variable && (
                  <>
                    <label className="inventory-field">
                      Primer atributo
                      <input name="attributeOne" maxLength={40} value={attributeOne}
                        onChange={(event) => setAttributeOne(event.target.value)} required />
                    </label>
                    <label className="inventory-field">
                      Segundo atributo (opcional)
                      <input name="attributeTwo" maxLength={40} value={attributeTwo}
                        onChange={(event) => setAttributeTwo(event.target.value)} />
                    </label>
                  </>
                )}
                <div className="inventory-field-wide">
                  {items.map((entry, index) => (
                    <fieldset className="inventory-fields inventory-variant" key={entry.key}>
                      {variable && <legend>Variante {index + 1}</legend>}
                      <ItemFields item={entry} original={item?.items.find(current => current.id === entry.id)}
                        attributeOne={variable ? (attributeOne.trim() || 'Primer valor') : ''} attributeTwo={variable ? attributeTwo.trim() : ''}
                        errorField={error?.field}
                        onChange={(next) => setItems(previous => previous.map(value => value.key === entry.key ? { ...value, ...next } : value))}
                        onRemove={items.length > 1 && !entry.id ? () => setItems(previous => previous.filter(value => value.key !== entry.key)) : null} />
                    </fieldset>
                  ))}
                  {variable && <button type="button" className="inventory-secondary" disabled={items.length >= 100}
                    onClick={() => setItems(previous => [...previous, draft()])}>Agregar variante</button>}
                </div>
              </>
            )}
            {(isProduct || item) && (
              <label className="inventory-check">
                <input type="checkbox" name="active" defaultChecked={Boolean(item?.active ?? true)} />
                {isProduct ? 'Producto activo' : 'Categoría activa'}
              </label>
            )}
            {isMeasure && (
              <label className="inventory-check">
                <input type="checkbox" name="fractional" /> Admite cantidades fraccionadas
              </label>
            )}
          </fieldset>
          {error && <p className="inventory-error" role="alert">{error.message}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={close}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </footer>
      </form>
    </dialog>
  )
}
