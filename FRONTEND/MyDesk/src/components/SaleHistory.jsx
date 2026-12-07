import { paymentLabel } from '../i18n/labels.js'
import { message, t, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useState } from 'react'
import DateFilter from './DateFilter.jsx'
import SaleDetail from './SaleDetail.jsx'
import { money, saleStatus, statusNames, timestamp } from '../utils/commercial.js'
import { presetPeriod } from '../utils/date-period.js'

const emptyFilters = { customer: '', ticket: '', method: '', status: '' }

export default function SaleHistory({ saleId, debtOnly, cashOpen, onPayment, version = 0, businessName, period, onPeriodChange }) {
  useLanguage()
  const [rows, setRows] = useState(null)
  const [summary, setSummary] = useState(null)
  const [paymentMethods, setPaymentMethods] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState(saleId ?? null)
  const [filters, setFilters] = useState(emptyFilters)
  const [resetKey, setResetKey] = useState(0)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let current = true
    const request = debtOnly ? window.mydesk.listSales({ debtOnly }) : window.mydesk.getSalesHistory({ ...filters, ...period })
    request.then(result => {
      if (!current) return
      if (!result.ok) { setError(responseMessage(result)); return }
      setError('')
      if (debtOnly) {
        setRows(result.data)
        setHasMore(result.data.length === 40)
      } else {
        setRows(result.data.rows)
        setHasMore(result.data.hasMore)
        setSummary(result.data.summary)
        setPaymentMethods(result.data.methods)
      }
    }).catch(() => { if (current) setError(message('salehistory.could_not_load_the_history')) })
    return () => { current = false }
  }, [debtOnly, period, filters, refresh, version])

  function startQuery() {
    setRows(null)
    setSummary(null)
    setError('')
    setHasMore(false)
  }

  async function more() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const before = rows.at(-1).id
      const result = debtOnly ? await window.mydesk.listSales({ debtOnly, before })
        : await window.mydesk.getSalesHistory({ ...filters, ...period, before })
      if (!result.ok) { setError(responseMessage(result)); return }
      setRows(previous => [...previous, ...(debtOnly ? result.data : result.data.rows)])
      setHasMore(debtOnly ? result.data.length === 40 : result.data.hasMore)
    } catch { setError(message('salehistory.could_not_load_more_sales')) }
    finally { setBusy(false) }
  }

  return (
    <section aria-label={debtOnly ? t('salehistory.debtors') : t('salehistory.sales_history')}>
      {!debtOnly && <div className="commercial-panel history-toolbar">
        <DateFilter key={`period-${resetKey}`} period={period} initialPreset="month" onChange={next => {
          startQuery()
          onPeriodChange(next)
        }} disabled={busy} />
        <form className="history-filters" onSubmit={event => {
          event.preventDefault()
          const values = Object.fromEntries(new FormData(event.currentTarget))
          const ticket = values.ticket.trim()
          if (ticket && (!/^\d+$/.test(ticket) || !Number.isSafeInteger(Number(ticket)) || Number(ticket) <= 0)) {
            setError(message('sales.enter_a_valid_receipt_number'))
            return
          }
          startQuery()
          setFilters({ ...values, ticket, customer: values.customer.trim() })
        }} key={`filters-${resetKey}`}>
          <label className="inventory-field">{t('salehistory.customer')}<input type="search" name="customer" placeholder={t('salehistory.search_by_name')} maxLength={120} /></label>
          <label className="inventory-field">{t('salehistory.receipt')}<input name="ticket" inputMode="numeric" placeholder={t('salehistory.enter_the_receipt_number')} maxLength={16} /></label>
          <label className="inventory-field">{t('common.status')}<select name="status">
            <option value="">{t('common.all')}</option>
            {Object.entries(statusNames()).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select></label>
          <label className="inventory-field">{t('common.payment_method')}<select name="method">
            <option value="">{t('common.all_2')}</option>
            {paymentMethods.map(method => <option value={method.id} key={method.id}>{paymentLabel(method)}</option>)}
          </select></label>
          <div className="commercial-actions">
            <button type="submit" className="primary-button" disabled={busy}>{t('purchaselist.search')}</button>
            <button type="button" className="inventory-secondary" disabled={busy} onClick={() => {
              startQuery()
              setFilters(emptyFilters)
              onPeriodChange(presetPeriod('month'))
              setResetKey(previous => previous + 1)
            }}>{t('purchaselist.reset')}</button>
          </div>
        </form>
        {summary && <dl className="history-summary">
          {[
            [t('salehistory.transactions'), summary.count], [t('salehistory.recorded_sales'), money(summary.registered)],
            [t('salehistory.collected_from_those_sales'), money(summary.paid)], [t('salehistory.outstanding_balance'), money(summary.outstanding)],
          ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>)}
        </dl>}
      </div>}
      {error && <p role="alert" className="inventory-error">{display(error)}</p>}
      {!rows && !error && <p role="status">{t('salehistory.loading_sales')}</p>}
      {rows?.length === 0 && <p className="commercial-panel">{debtOnly ? t('salehistory.no_outstanding_debts_yet') : t('salehistory.no_sales_match_the_selected_filters')}</p>}
      {rows?.length > 0 && <div className="commercial-panel transaction-scroll">
        <table className="transaction-table history-table">
          <thead><tr>
            {[t('salehistory.receipt'), t('common.date'), t('salehistory.customer'), t('cashtransfer.total'), t('saledetail.collected'), t('common.pending'), t('common.payment'), t('common.status'), t('salehistory.attachments'), t('salehistory.action')].map(label => <th key={label} scope="col">{label}</th>)}
          </tr></thead>
          <tbody>{rows.map(sale => {
            const status = sale.status ?? saleStatus(sale)
            const labels = (sale.paymentLabels ?? sale.payments ?? []).map(paymentLabel)
            const files = sale.documents?.length !== undefined
              ? sale.documents.length + sale.payments.filter(payment => payment.attachmentName).length : sale.documents
            return <tr key={sale.id}>
              <th scope="row">#{sale.id}{files > 0 && <small className="history-compact-docs"> · {files}{' ' + t('salehistory.att')}</small>}</th>
              <td>{timestamp(sale.createdAt)}</td><td>{sale.debtor || t('saledetail.walk_in_customer')}</td>
              <td className="transaction-amount">{money(sale.total)}</td><td className="transaction-amount">{money(sale.paid)}</td>
              <td className="transaction-amount">{money(sale.balance)}</td>
              <td>{[...new Set(labels)].join(', ') || '—'}</td>
              <td><span className={`history-status history-${status}`}>{statusNames()[status]}</span></td>
              <td>{files || '—'}</td>
              <td><button type="button" className="inventory-quiet" aria-label={t('salehistory.view_receipt_v1_details', { v1: sale.id })}
                onClick={() => setSelected(sale.id)}>{t('inventorycombos.view_details')}</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>}
      {hasMore && <button type="button" className="inventory-secondary" disabled={busy} onClick={more}>{t('salehistory.view_previous_sales')}</button>}
      {selected && <SaleDetail key={selected} id={selected} cashOpen={cashOpen} businessName={businessName} onClose={() => setSelected(null)}
        onPayment={sale => { setSelected(null); onPayment(sale) }} onChange={() => setRefresh(previous => previous + 1)} />}
    </section>
  )
}
