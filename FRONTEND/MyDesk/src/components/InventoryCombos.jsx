import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useMemo, useState } from 'react'
import ComboContents from './ComboContents.jsx'
import InventoryConfirm from './InventoryConfirm.jsx'
import Modal from './Modal.jsx'
import { decimalInput, money } from '../utils/commercial.js'

const reviewText = () => (t('inventorycombos.review_required_the_selling_price_is_below_the_bundle_cost'))
const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
const currency = value => value == null ? '—' : money(value)
const percent = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2, style: 'percent' })
const makeRow = (itemId = '', amount = '') => ({ id: crypto.randomUUID(), itemId, amount })

function Metrics({ combo, detailed = false }) {
  useLanguage()
  const values = [
    [t('inventorycombos.total_cost'), currency(combo?.cost)],
    ...(detailed ? [[t('inventorycombos.combined_price'), currency(combo?.accrued)], [t('inventorycombos.discount_applied'), currency(combo?.discount)]] : []),
    [t('inventorycombos.final_price'), currency(combo?.price)],
    [t('inventorycombos.gross_profit'), currency(combo?.profit)],
    [t('inventorycombos.margin'), combo?.margin == null ? '—' : percent.format(combo.margin / 100)],
    ...(detailed ? [[t('inventorycombos.current_savings'), currency(combo?.savings)]] : []),
    [t('inventorycombos.available_bundles'), combo?.available ?? '—'],
  ]
  return <dl className="combo-metrics">{values.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd className={label === t('inventorycombos.gross_profit') && combo?.needsReview ? 'combo-loss' : undefined}>{value}</dd>
  </div>)}</dl>
}

function ReviewWarning({ combo }) {
  useLanguage()
  return combo.needsReview && <p className="combo-warning">{reviewText()}</p>
}

function ComboForm({ combo, products, onClose, onSaved }) {
  useLanguage()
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
        if (current) setPreview({ input, result: { ok: false, message: message('inventorycombos.could_not_calculate_the_bundle_amounts') } })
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
    if (!fields.name.trim()) { setError(message('inventorycombos.enter_the_bundle_name')); return }
    setBusy(true)
    setError('')
    try {
      const confirmation = calculated ?? await window.mydesk.previewInventoryCombo(input)
      if (!confirmation.ok) { setError(responseMessage(confirmation)); return }
      const result = await window.mydesk.saveInventoryCombo({ ...input, name: fields.name, sku: fields.sku, expectedPrice: confirmation.data.price })
      if (!result.ok) {
        setError(responseMessage(result))
        setPreview({ input, result: await window.mydesk.previewInventoryCombo(input) })
        return
      }
      await onSaved(message(combo ? 'inventorycombos.bundle_updated' : 'inventorycombos.bundle_created'))
    } catch {
      setError(message('inventorycombos.could_not_save_the_bundle_try_again'))
    } finally {
      setBusy(false)
    }
  }

  return <Modal title={combo ? t('inventorycombos.edit_bundle') : t('inventorycombos.new_bundle')} onClose={onClose} busy={busy} warnOnChanges>
    {(requestClose, markChanged) => <form onSubmit={save} aria-busy={busy} onChange={() => { if (error) setError('') }}>
      <div className="inventory-dialog-body">
        <fieldset className="inventory-fields" disabled={busy}>
          <label className="inventory-field">{t('common.name')}<input name="name" defaultValue={combo?.name} placeholder={t('inventorycombos.enter_the_bundle_name_2')} maxLength={120} required autoFocus /></label>
          <label className="inventory-field">{t('inventorycombos.sku_optional')}<input name="sku" defaultValue={combo?.sku} placeholder={t('inventorycombos.generated_automatically_if_left_blank')} maxLength={64} /></label>
          <fieldset className="combo-editor-components inventory-field-wide">
            <legend>{t('common.products')}</legend>
            {rows.map((row, index) => {
              const known = products.some(product => String(product.itemId) === row.itemId)
              const old = combo?.components.find(component => String(component.itemId) === row.itemId)
              return <div className="combo-editor-row" key={row.id}>
                <label className="inventory-field">{t('common.product')}<select aria-label={t('inventorycombos.product_v1', { v1: index + 1 })} name={`product-${index}`} value={row.itemId} required onChange={event => updateRow(row.id, { itemId: event.target.value })}>
                    <option value="">{t('inventorycombos.choose_a_product')}</option>
                    {!known && old && <option value={row.itemId}>{old.name}{' ' + t('inventorycombos.deleted')}</option>}
                    {products.map(product => <option key={product.itemId} value={product.itemId}>
                      {product.name} · {product.sku}{product.active ? '' : t('inventorycombos.inactive')}
                    </option>)}
                  </select>
                </label>
                <label className="inventory-field">{t('common.quantity')}<input aria-label={t('inventorycombos.quantity_v1', { v1: index + 1 })} name={`quantity-${index}`} inputMode="decimal" maxLength={14}
                  placeholder={t('common.enter_the_quantity')} value={row.amount} required onChange={event => updateRow(row.id, { amount: event.target.value })} /></label>
                <button className="inventory-quiet inventory-remove" type="button" aria-label={t('inventorycombos.remove_product_v1', { v1: index + 1 })} onClick={() => {
                  markChanged(); setRows(previous => previous.filter(entry => entry.id !== row.id))
                }}>{t('common.remove')}</button>
              </div>
            })}
            <button className="inventory-secondary" type="button" onClick={() => { markChanged(); setRows(previous => [...previous, makeRow()]) }}>{t('inventorycombos.add_product')}</button>
          </fieldset>
          <label className="inventory-field">{t('inventorycombos.discount_type')}<select name="discountMode" value={mode} onChange={event => setMode(event.target.value)}>
            <option value="percent">{t('inventorycombos.percentage')}</option><option value="fixed">{t('inventorycombos.fixed_amount')}</option>
          </select></label>
          <label className="inventory-field">{t('common.discount') + ' '}{mode === 'percent' ? '(%)' : t('inventorycombos.ars')}<input name="discount" value={discount} inputMode="decimal" maxLength={13}
            placeholder="0,00" required onChange={event => setDiscount(event.target.value)} /></label>
          {combo && <label className="combo-reprice inventory-field-wide"><input name="reprice" type="checkbox" checked={reprice}
            onChange={event => setReprice(event.target.checked)} />{' ' + t('inventorycombos.recalculate_the_final_price_using_current_prices')}</label>}
        </fieldset>
        <Metrics combo={calculated?.data} detailed />
        {calculated?.data && <ReviewWarning combo={calculated.data} />}
        {(error || calculated?.message) && <p className="inventory-error" role="alert">{display(error || responseMessage(calculated))}</p>}
      </div>
      <footer className="inventory-dialog-footer">
        <button type="button" className="inventory-secondary" onClick={requestClose} disabled={busy}>{t('common.cancel')}</button>
        <button type="submit" className="primary-button" disabled={busy}>{busy ? t('common.saving') : t('inventorycombos.save_bundle')}</button>
      </footer>
    </form>}
  </Modal>
}

export default function InventoryCombos({ navigation }) {
  useLanguage()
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
      .catch(() => { if (current) setError(message('inventorycombos.could_not_load_bundles')) })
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
      if (!result.ok) setError(responseMessage(result))
      else refresh(message(combo.active ? 'inventorycombos.bundle_deactivated' : 'inventorycombos.bundle_reactivated'))
    } catch {
      setError(message('inventorycombos.could_not_change_the_bundle_status'))
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    const result = await window.mydesk.deleteInventoryCombo({ id: deletion.id, revision: deletion.revision })
    if (result.ok) { setDeletion(null); refresh(message('inventorycombos.bundle_deleted')) }
    return result
  }

  const term = normalize(query.trim())
  const visible = (catalog?.combos ?? []).filter(combo =>
    (status === 'all' || (status === 'review' ? combo.needsReview : combo.active === (status === 'active'))) &&
    [combo.name, combo.sku, ...combo.components.map(row => row.name)].some(value => normalize(value).includes(term)))

  return <div className="inventory-layout">
    <header className="inventory-header"><h1>{t('common.inventory')}</h1>
      <button type="button" className="primary-button" disabled={!catalog || !catalog.products.length} onClick={() => setEditor({})}>{t('inventorycombos.new_bundle')}</button>
    </header>
    {navigation}
    {notice && <p className="inventory-notice" role="status">{display(notice)}</p>}
    {error && <div className="inventory-error" role="alert">{display(error)} <button type="button" className="inventory-quiet"
      onClick={() => refresh('')}>{t('inventorycombos.refresh')}</button></div>}
    {!catalog && !error && <p role="status">{t('inventorycombos.loading_bundles')}</p>}
    {catalog && <>
      <div className="inventory-search">
        <label className="inventory-field">{t('inventorycombos.search_bundles')}<input type="search" value={query} placeholder={t('inventorycombos.name_sku_or_product')}
          onChange={event => setQuery(event.target.value)} /></label>
        <label className="inventory-field">{t('common.status')}<select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">{t('common.all')}</option><option value="active">{t('inventorycombos.active')}</option><option value="inactive">{t('inventorycombos.inactive_2')}</option>
          <option value="review">{t('inventorycombos.review_required')}</option>
        </select></label>
      </div>
      {!visible.length && <p className="inventory-empty" role="status">{!catalog.products.length
        ? t('inventorycombos.create_a_product_in_inventory_to_build_a_bundle') : t('inventorycombos.no_bundles_to_display')}</p>}
      <div className="combo-cards">{visible.map(combo => <article className="inventory-group combo-card" key={combo.id}>
        <header><div><h2>{combo.name}</h2><small>{combo.sku}</small></div><span className="combo-state">{combo.active ? t('inventorycombos.active_2') : t('common.inactive')}</span></header>
        <ComboContents components={combo.components} />
        <Metrics combo={combo} />
        {combo.active && combo.reason && <p className="inventory-meta">{display(responseMessage(combo, 'reason'))}</p>}
        <ReviewWarning combo={combo} />
        <div className="inventory-actions">
          <button type="button" className="inventory-quiet" onClick={() => setDetail(combo)}>{t('inventorycombos.view_details')}</button>
          <button type="button" className="inventory-quiet" onClick={() => setEditor({ combo })}>{t('common.edit')}</button>
          <button type="button" className="inventory-quiet" disabled={pending} onClick={() => changeStatus(combo)}>{combo.active ? t('common.deactivate') : t('common.reactivate')}</button>
          <button type="button" className="inventory-quiet inventory-remove" onClick={() => setDeletion(combo)}>{t('common.delete')}</button>
        </div>
      </article>)}</div>
    </>}
    {editor && <ComboForm combo={editor.combo} products={catalog.products} onClose={() => setEditor(null)} onSaved={message => {
      setEditor(null); refresh(message)
    }} />}
    {detail && <Modal title={detail.name} onClose={() => setDetail(null)} subtitle={<p className="inventory-meta">{detail.sku} · {detail.active ? t('inventorycombos.active_2') : t('common.inactive')}</p>}>
      {requestClose => <><div className="inventory-dialog-body"><ComboContents components={detail.components} />
        <Metrics combo={detail} detailed /><ReviewWarning combo={detail} />
        {detail.reason && <p className="inventory-meta">{display(responseMessage(detail, 'reason'))}</p>}</div>
        <div className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={requestClose}>{t('common.close')}</button></div></>}
    </Modal>}
    {deletion && <InventoryConfirm title={t('inventorycombos.permanently_delete_this_bundle')} confirmLabel={t('inventorycombos.delete_permanently')} onConfirm={remove}
      onClose={() => setDeletion(null)} description={<><p><strong>{deletion.name}</strong></p>
        <p>{t('inventorycombos.it_will_be_removed_from_the_catalog_its_components_and_previous_receipts_wi')}</p></>} />}
  </div>
}
