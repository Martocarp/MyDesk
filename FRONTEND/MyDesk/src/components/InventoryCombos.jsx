import { useEffect, useMemo, useState } from 'react'
import ComboContents from './ComboContents.jsx'
import InventoryConfirm from './InventoryConfirm.jsx'
import Modal from './Modal.jsx'
import { decimalInput, money } from '../utils/commercial.js'

const reviewText = 'Revisión necesaria: el precio de venta es inferior al costo del combo'
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
const currency = value => value == null ? '—' : money(value)
const percent = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2, style: 'percent' })
const makeRow = (itemId = '', amount = '') => ({ id: crypto.randomUUID(), itemId, amount })

function Metrics({ combo, detailed = false }) {
  const values = [
    ['Costo total', currency(combo?.cost)],
    ...(detailed ? [['Precio acumulado', currency(combo?.accrued)], ['Descuento aplicado', currency(combo?.discount)]] : []),
    ['Precio final', currency(combo?.price)],
    ['Ganancia bruta', currency(combo?.profit)],
    ['Margen', combo?.margin == null ? '—' : percent.format(combo.margin / 100)],
    ...(detailed ? [['Ahorro actual', currency(combo?.savings)]] : []),
    ['Combos disponibles', combo?.available ?? '—'],
  ]
  return <dl className="combo-metrics">{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd className={label === 'Ganancia bruta' && combo?.needsReview ? 'combo-loss' : undefined}>{value}</dd>
  </div>)}</dl>
}

function ReviewWarning({ combo }) {
  return combo.needsReview && <p className="combo-warning"><span aria-hidden="true">⚠</span> {reviewText}</p>
}

function ComboForm({ combo, products, onClose, onSaved }) {
  const [rows, setRows] = useState(() => combo?.components.map(row => makeRow(String(row.itemId), decimalInput(row.quantity / 1000))) ?? [makeRow()])
  const [mode, setMode] = useState(combo?.discountMode ?? 'percent')
  const [discount, setDiscount] = useState(combo ? decimalInput(combo.discountValue / 100) : '10')
  const [reprice, setReprice] = useState(false)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useMemo(() => ({ id: combo?.id, revision: combo?.revision, discountMode: mode, discount, reprice,
    components: rows.map(row => ({ itemId: Number(row.itemId), quantity: row.amount })) }), [combo, discount, mode, reprice, rows])
  const complete = Boolean(discount.trim() && rows.length && rows.every(row => row.itemId && row.amount.trim()))
  const calculated = preview?.input === input ? preview.result : null

  useEffect(() => {
    if (!complete) return
    let current = true
    const timer = setTimeout(() => {
      window.mydesk.previewInventoryCombo(input).then(result => {
        if (current) setPreview({ input, result })
      }).catch(() => {
        if (current) setPreview({ input, result: { ok: false, message: 'No se pudieron calcular los importes del combo.' } })
      })
    }, 120)
    return () => { current = false; clearTimeout(timer) }
  }, [complete, input])

  function updateRow(id, changes) {
    setRows(previous => previous.map(row => row.id === id ? { ...row, ...changes } : row))
  }

  async function save(event) {
    event.preventDefault()
    if (busy) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (!fields.name.trim()) { setError('Completá el nombre del combo.'); return }
    setBusy(true)
    setError('')
    try {
      const confirmation = calculated ?? await window.mydesk.previewInventoryCombo(input)
      if (!confirmation.ok) { setError(confirmation.message); return }
      const result = await window.mydesk.saveInventoryCombo({ ...input, name: fields.name, sku: fields.sku, expectedPrice: confirmation.data.price })
      if (!result.ok) {
        setError(result.message)
        setPreview({ input, result: await window.mydesk.previewInventoryCombo(input) })
        return
      }
      await onSaved(combo ? 'Combo actualizado.' : 'Combo creado.')
    } catch {
      setError('No se pudo guardar el combo. Volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={combo ? 'Editar combo' : 'Nuevo combo'} onClose={onClose} busy={busy} warnOnChanges>
    {(requestClose, markChanged) => <form onSubmit={save} aria-busy={busy} onChange={() => { if (error) setError('') }}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          <label className="inventory-field">Nombre<input name="name" defaultValue={combo?.name} placeholder="Ingresá el nombre del combo" maxLength={120} required autoFocus /></label>
          <label className="inventory-field">Código SKU (opcional)<input name="sku" defaultValue={combo?.sku} placeholder="Automático si lo dejás vacío" maxLength={64} /></label>
          <fieldset className="combo-editor-components inventory-field-wide">
            <legend>Productos</legend>
            {rows.map((row, index) => {
              const known = products.some(product => String(product.itemId) === row.itemId)
              const old = combo?.components.find(component => String(component.itemId) === row.itemId)
              return <div className="combo-editor-row" key={row.id}>
                <label className="inventory-field">Producto
                  <select aria-label={`Producto ${index + 1}`} name={`product-${index}`} value={row.itemId} required onChange={event => updateRow(row.id, { itemId: event.target.value })}>
                    <option value="">Elegí un producto</option>
                    {!known && old && <option value={row.itemId}>{old.name} (eliminado)</option>}
                    {products.map(product => <option key={product.itemId} value={product.itemId}>
                      {product.name} · {product.sku}{product.active ? '' : ' (inactivo)'}
                    </option>)}
                  </select>
                </label>
                <label className="inventory-field">Cantidad<input aria-label={`Cantidad ${index + 1}`} name={`quantity-${index}`} inputMode="decimal" maxLength={14}
                  placeholder="Ingresá la cantidad" value={row.amount} required onChange={event => updateRow(row.id, { amount: event.target.value })} /></label>
                <button className="inventory-quiet inventory-remove" type="button" aria-label={`Quitar producto ${index + 1}`} onClick={() => {
                  markChanged(); setRows(previous => previous.filter(entry => entry.id !== row.id))
                }}>Quitar</button>
              </div>
            })}
            <button className="inventory-secondary" type="button" onClick={() => { markChanged(); setRows(previous => [...previous, makeRow()]) }}>+ Agregar producto</button>
          </fieldset>
          <label className="inventory-field">Tipo de descuento<select name="discountMode" value={mode} onChange={event => setMode(event.target.value)}>
            <option value="percent">Porcentaje</option><option value="fixed">Importe fijo</option>
          </select></label>
          <label className="inventory-field">Descuento {mode === 'percent' ? '(%)' : '(ARS)'}<input name="discount" value={discount} inputMode="decimal" maxLength={13}
            placeholder="0,00" required onChange={event => setDiscount(event.target.value)} /></label>
          {combo && <label className="combo-reprice inventory-field-wide"><input name="reprice" type="checkbox" checked={reprice}
            onChange={event => setReprice(event.target.checked)} /> Recalcular el precio final con los precios actuales</label>}
        </fieldset>
        <Metrics combo={calculated?.data} detailed />
        {calculated?.data && <ReviewWarning combo={calculated.data} />}
        {(error || calculated?.message) && <p className="inventory-error" role="alert">{error || calculated.message}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" onClick={requestClose} disabled={busy}>Cancelar</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Guardando…' : 'Guardar combo'}</button>
      </footer>
    </form>}
  </Modal>
}

export default function InventoryCombos({ navigation }) {
  const [catalog, setCatalog] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [editor, setEditor] = useState(null)
  const [detail, setDetail] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    window.mydesk.listInventoryCombos().then(data => { if (current) setCatalog(data) })
      .catch(() => { if (current) setError('No se pudieron cargar los combos.') })
    return () => { current = false }
  }, [attempt])

  function refresh(message) {
    setNotice(message)
    setError('')
    setAttempt(previous => previous + 1)
  }

  async function changeStatus(combo) {
    if (pending) return
    setPending(true)
    setError('')
    try {
      const result = await window.mydesk.setInventoryComboActive({ id: combo.id, revision: combo.revision, active: !combo.active })
      if (!result.ok) setError(result.message)
      else refresh(combo.active ? 'Combo desactivado.' : 'Combo reactivado.')
    } catch {
      setError('No se pudo cambiar el estado del combo.')
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    const result = await window.mydesk.deleteInventoryCombo({ id: deletion.id, revision: deletion.revision })
    if (result.ok) { setDeletion(null); refresh('Combo eliminado.') }
    return result
  }

  const term = normalize(query.trim())
  const visible = (catalog?.combos ?? []).filter(combo =>
    (status === 'all' || (status === 'review' ? combo.needsReview : combo.active === (status === 'active'))) &&
    [combo.name, combo.sku, ...combo.components.map(row => row.name)].some(value => normalize(value).includes(term)))

  return <div className="inventory-layout">
    <header className="inventory-header"><h1>Inventario</h1>
      <button type="button" className="primary-button" disabled={!catalog || !catalog.products.length} onClick={() => setEditor({})}>Nuevo combo</button>
    </header>
    {navigation}
    {notice && <p className="inventory-notice" role="status">{notice}</p>}
    {error && <div className="inventory-error" role="alert">{error} <button type="button" className="inventory-quiet"
      onClick={() => refresh('')}>Actualizar</button></div>}
    {!catalog && !error && <p role="status">Cargando combos…</p>}
    {catalog && <>
      <div className="inventory-search">
        <label className="inventory-field">Buscar combos<input type="search" value={query} placeholder="Nombre, SKU o producto"
          onChange={event => setQuery(event.target.value)} /></label>
        <label className="inventory-field">Estado<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">Todos</option><option value="active">Activos</option><option value="inactive">Inactivos</option>
          <option value="review">Requieren revisión</option>
        </select></label>
      </div>
      {!visible.length && <p className="inventory-empty" role="status">{!catalog.products.length
        ? 'Creá un producto en Inventario para armar un combo.' : 'No hay combos para mostrar.'}</p>}
      <div className="combo-cards">{visible.map(combo => <article className="inventory-group combo-card" key={combo.id}>
        <header><div><h2>{combo.name}</h2><small>{combo.sku}</small></div><span className="combo-state">{combo.active ? 'Activo' : 'Inactivo'}</span></header>
        <ComboContents components={combo.components} />
        <Metrics combo={combo} />
        {combo.active && combo.reason && <p className="inventory-meta">{combo.reason}</p>}
        <ReviewWarning combo={combo} />
        <div className="inventory-actions">
          <button type="button" className="inventory-quiet" onClick={() => setDetail(combo)}>Ver detalle</button>
          <button type="button" className="inventory-quiet" onClick={() => setEditor({ combo })}>Editar</button>
          <button type="button" className="inventory-quiet" disabled={pending} onClick={() => changeStatus(combo)}>{combo.active ? 'Desactivar' : 'Reactivar'}</button>
          <button type="button" className="inventory-quiet inventory-remove" onClick={() => setDeletion(combo)}>Eliminar</button>
        </div>
      </article>)}</div>
    </>}
    {editor && <ComboForm combo={editor.combo} products={catalog.products} onClose={() => setEditor(null)} onSaved={message => {
      setEditor(null); refresh(message)
    }} />}
    {detail && <Modal title={detail.name} onClose={() => setDetail(null)} subtitle={<p className="inventory-meta">{detail.sku} · {detail.active ? 'Activo' : 'Inactivo'}</p>}>
      {requestClose => <><div className="inventory-dialog-body"><ComboContents components={detail.components} />
        <Metrics combo={detail} detailed /><ReviewWarning combo={detail} />
        {detail.reason && <p className="inventory-meta">{detail.reason}</p>}</div>
        <div className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={requestClose}>Cerrar</button></div></>}
    </Modal>}
    {deletion && <InventoryConfirm title="¿Eliminar definitivamente este combo?" confirmLabel="Eliminar definitivamente" onConfirm={remove}
      onClose={() => setDeletion(null)} description={<><p><strong>{deletion.name}</strong></p>
        <p>Se retirará del catálogo. Sus componentes y los tickets anteriores se conservarán.</p></>} />}
  </div>
}
