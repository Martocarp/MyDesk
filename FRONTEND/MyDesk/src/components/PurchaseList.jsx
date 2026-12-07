import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useState } from 'react'
import PurchaseDetail from './PurchaseDetail.jsx'
import DateFilter from './DateFilter.jsx'
import { money, quantity, timestamp } from '../utils/commercial.js'
import { financialLabels, purchaseFinancialLabel, receptionLabels } from '../utils/purchases.js'

const empty = { query: '', status: '', financial: '' }

export default function PurchaseList({ version = 0, supplierId, period, onPeriodChange, onSelect, onCommand }) {
  useLanguage()
  const [filters, setFilters] = useState(empty)
  const [applied, setApplied] = useState(empty)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState(null)

  useEffect(() => {
    let current = true
    window.mydesk.listPurchases({ ...period, supplierId, ...applied }).then(response => {
      if (!current) return
      if (response.ok) { setResult(response.data); setError('') }
      else setError(responseMessage(response))
    }).catch(() => { if (current) setError(message('purchaselist.could_not_load_orders')) })
    return () => { current = false }
  }, [applied, period, supplierId, version])

  async function more() {
    if (busy) return
    setBusy(true)
    try {
      const response = await window.mydesk.listPurchases({ ...period, supplierId, ...applied, before: result.rows.at(-1).id })
      if (response.ok) setResult(previous => ({ ...response.data, rows: [...previous.rows, ...response.data.rows] }))
      else setError(responseMessage(response))
    } catch { setError(message('purchaselist.could_not_load_more_orders')) }
    finally { setBusy(false) }
  }

  function view(id) {
    if (onSelect) onSelect(id)
    else setDetail(id)
  }

  return <section aria-label={t('purchaselist.purchase_orders')}>
    {period && <DateFilter period={period} onChange={onPeriodChange} initialPreset="month" disabled={busy} />}
    <form className="inventory-search purchase-filters" onSubmit={event => { event.preventDefault(); setApplied({ ...filters }); setResult(null); setError('') }}>
      <label className="inventory-field">{t('purchaselist.search_order')}<input type="search" placeholder={t('purchaselist.supplier_or_order_no')} maxLength={120} value={filters.query}
        onChange={event => setFilters(previous => ({ ...previous, query: event.target.value }))} /></label>
      <label className="inventory-field inventory-filter">{t('purchaselist.receipt_status')}<select value={filters.status} onChange={event => setFilters(previous => ({ ...previous, status: event.target.value }))}>
        <option value="">{t('common.all_2')}</option>{Object.entries(receptionLabels()).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>
      <label className="inventory-field inventory-filter">{t('common.payment')}<select value={filters.financial} onChange={event => setFilters(previous => ({ ...previous, financial: event.target.value }))}>
        <option value="">{t('common.all')}</option>{Object.entries(financialLabels()).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select></label>
      <button type="submit" className="primary-button" disabled={busy}>{t('purchaselist.search')}</button>
      <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setFilters(empty); setApplied({ ...empty }) }}>{t('purchaselist.reset')}</button>
    </form>
    {error && <p role="alert" className="inventory-error">{display(error)}</p>}
    {!result && !error && <p role="status">{t('purchaselist.loading_orders')}</p>}
    {result?.rows.length === 0 && <p className="commercial-muted">{t('purchaselist.no_orders_match_the_selected_filters')}</p>}
    <div className="purchase-cards">{result?.rows.map(order => <article className="commercial-panel purchase-card" key={order.id}>
      <h2>{t('purchaseaction.order')}{order.id} · {order.supplier.name}</h2>
      <p className="inventory-meta">{timestamp(order.createdAt)}</p>
      <p><strong>{receptionLabels()[order.status]}</strong> · {purchaseFinancialLabel(order)}</p>
      <p><strong>{money(order.total)}</strong> · {quantity(order.received)}{' ' + t('purchaselist.of') + ' '}{quantity(order.quantity)}{' ' + t('purchaselist.units_received')}</p>
      {order.canceled > 0 && <p className="inventory-meta">{quantity(order.canceled)}{' ' + t('purchaselist.units_canceled')}</p>}
      {order.shippingDue > 0 && <p>{t('purchaselist.outstanding_shipping_payments') + ' '}{money(order.shippingDue)}</p>}
      <div className="commercial-actions">
        <button type="button" className="inventory-secondary" onClick={() => view(order.id)}>{t('purchaselist.view_order')}</button>
        {onCommand && ['pending', 'partial'].includes(order.status) && <button type="button" className="inventory-quiet" onClick={() => onCommand('receive', order.id)}>{t('common.record_receipt')}</button>}
        {onCommand && order.balance > 0 && <button type="button" className="inventory-quiet" onClick={() => onCommand('payment', order.id)}>{t('common.record_payment')}</button>}
        {onCommand && order.refund > 0 && <button type="button" className="inventory-quiet" onClick={() => onCommand('refund', order.id)}>{t('common.record_refund')}</button>}
      </div>
    </article>)}</div>
    {result?.hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>{t('purchaselist.view_more_orders')}</button>}
    {detail && <PurchaseDetail id={detail} onClose={() => setDetail(null)} />}
  </section>
}
