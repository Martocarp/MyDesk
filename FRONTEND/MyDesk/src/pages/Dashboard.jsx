import { paymentLabel, paymentName } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage, formatDate, plural } from '../i18n/language.js'
import { useEffect, useId, useState } from 'react'
import { flushSync } from 'react-dom'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, quantity, timestamp } from '../utils/commercial.js'
import DateFilter from '../components/DateFilter.jsx'
import '../styles/Commercial.css'
import '../styles/Dashboard.css'

function paymentChartRows(rows) {
  const amounts = new Map()
  for (const row of rows) {
    const original = paymentName(row)
    const previous = amounts.get(original)
    const name = paymentLabel(row)
    amounts.set(original, {
      name: previous && previous.name !== name ? original : name,
      amount: (previous?.amount ?? 0n) + BigInt(row.amount),
    })
  }
  return [...amounts.values()].map(({ name, amount }) => ({ name, amount: amount.toString() }))
}
const displayDay = (day) => day.split('-').reverse().join('/')
const shortDay = (day) => day.slice(5).split('-').reverse().join('/')
const compactMoney = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', notation: 'compact', maximumFractionDigits: 1 })
const includeZero = ([min, max]) => [Math.min(0, min), max || min ? Math.max(0, max) : 1]
const axisLine = { stroke: 'var(--line)' }
const ticks = { fill: 'var(--muted)', fontSize: 11 }
const hoverRow = { fill: 'var(--accent-soft)' }

function ChartTooltip({ active, payload, title, format, field }) {
  const point = payload?.[0]?.payload
  if (!active || !point) return null
  const label = point.day ? formatDate(new Date(`${point.day}T12:00:00`), 'long') : point.name
  return <div className="report-tooltip"><strong>{label}</strong><span>{title}</span><b>{format(point[field])}</b></div>
}

function Chart({ title, rows, field, type = 'bar' }) {
  const time = type !== 'bar'
  const gradient = useId()
  const format = field === 'quantity' ? quantity : money
  const axis = field === 'quantity' ? quantity : cents => compactMoney.format(cents / 100)
  const data = rows.map(row => ({ ...row, ...(time ? { name: shortDay(row.day) } : {}), plotValue: Number(row[field]) }))
  const numericTicks = data.every(row => row.plotValue === 0) ? [0] : undefined
  const tooltip = <Tooltip content={<ChartTooltip title={title} field={field} format={format} />}
    cursor={time ? axisLine : hoverRow} isAnimationActive={false} />
  const timeline = <>
    <CartesianGrid strokeDasharray="3 4" vertical={false} stroke="var(--line)" />
    <XAxis dataKey="name" tick={ticks} tickLine={false} axisLine={axisLine} minTickGap={24} />
    <YAxis type="number" domain={includeZero} ticks={numericTicks} tickFormatter={axis} width="auto" tick={ticks} tickLine={false} axisLine={false} />
    <ReferenceLine y={0} stroke="var(--line-strong)" />
    {tooltip}
  </>
  const dot = rows.length <= 14 ? { r: 2.5, fill: 'var(--surface)', stroke: 'var(--accent)', strokeWidth: 1.5 } : false
  return (
    <section className="commercial-panel report-chart" aria-label={title}>
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="report-empty">{t('dashboard.no_data_for_this_period')}</p> : (
        <div className="report-chart-inner">
          <ResponsiveContainer width="100%" height="100%" debounce={80}>
            {type === 'line' ? (
              <LineChart data={data} margin={{ top: 8, right: 12, left: 2, bottom: 0 }}>
                {timeline}
                <Line dataKey="plotValue" type="linear" stroke="var(--accent)" strokeWidth={2} dot={dot} isAnimationActive={false} />
              </LineChart>
            ) : type === 'area' ? (
              <AreaChart data={data} margin={{ top: 8, right: 12, left: 2, bottom: 0 }}>
                <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.26} />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.04} />
                </linearGradient></defs>
                {timeline}
                <Area dataKey="plotValue" type="linear" baseValue={0} stroke="var(--accent)" fill={`url(#${gradient})`}
                  strokeWidth={2} dot={dot} isAnimationActive={false} />
              </AreaChart>
            ) : (
              <BarChart data={data} layout="vertical" margin={{ top: 8, right: 12, left: 2, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 4" horizontal={false} stroke="var(--line)" />
                <XAxis type="number" domain={includeZero} ticks={numericTicks} tickFormatter={axis} tick={ticks} tickLine={false} axisLine={axisLine} minTickGap={18} />
                <YAxis type="category" dataKey="name" width={108} tick={ticks} tickLine={false} axisLine={false}
                  tickFormatter={name => name.length > 16 ? name.slice(0, 15) + '…' : name} />
                <ReferenceLine x={0} stroke="var(--line-strong)" />
                {tooltip}
                <Bar dataKey="plotValue" fill="var(--accent)" radius={4} maxBarSize={21} isAnimationActive={false} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {rows.length > 0 && (
        <table className="report-chart-data">
          <thead><tr><th scope="col">{time ? t('common.date') : t('common.name')}</th><th scope="col">{title}</th></tr></thead>
          <tbody>{data.map((row, index) => (
            <tr key={row.day ?? index}><td>{time ? displayDay(row.day) : row.name}</td><td>{format(row[field])}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  )
}

function AlertList({ title, rows, count = rows.length, detail }) {
  useLanguage()
  return (
    <section className="commercial-panel report-alert">
      <h2>{title} <small>{count}</small></h2>
      {rows.length === 0 ? <p className="commercial-muted">{t('dashboard.no_alerts')}</p> : (
        <ul className="commercial-list">
          {rows.slice(0, 12).map(row => (
            <li key={row.id}><strong>{row.name ?? row.debtor}</strong>
              <p className="commercial-muted">{detail(row)}</p>
            </li>
          ))}
        </ul>
      )}
      {count > 12 && <p className="commercial-muted">{t('dashboard.showing_the_first_12_alerts')}</p>}
    </section>
  )
}

export default function Dashboard({ period, onPeriodChange }) {
  useLanguage()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportDate, setExportDate] = useState('')
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    window.mydesk.getDashboard({ ...period, compact: true }).then(result => {
      if (!current) return
      if (result.ok) setData(result.data)
      else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('dashboard.could_not_load_statistics')) })
    return () => { current = false }
  }, [period, attempt])

  function filter(next) {
    setData(null)
    setError('')
    setNotice('')
    onPeriodChange(next)
  }

  async function exportPdf() {
    setExporting(true)
    setError('')
    setNotice('')
    flushSync(() => setExportDate(formatDate(new Date(), 'medium', 'short')))
    try {
      const result = await window.mydesk.exportDashboard()
      if (!result.canceled) setNotice(message('dashboard.pdf_report_saved'))
    } catch {
      setError(message('dashboard.could_not_save_the_pdf_choose_a_new_file'))
    } finally {
      setExporting(false)
    }
  }

  const summary = data?.summary
  const indicators = summary && [
    [t('dashboard.sales_for_the_period'), money(summary.sales), plural('dashboard.operation_count', summary.saleCount)],
    [t('dashboard.units_sold'), quantity(summary.units)], [t('dashboard.money_collected'), money(summary.received)],
    [t('dashboard.estimated_gross_profit'), money(summary.gross)], [t('dashboard.cost_of_goods_sold'), money(summary.cost)],
    [t('dashboard.outstanding_debt_for_the_period'), money(summary.pendingDebt)], [t('cash.subsequent_payments'), money(summary.debtPayments)],
    [t('dashboard.low_stock_skus'), summary.lowCount], [t('dashboard.active_products'), summary.activeProducts],
  ]

  return (
    <div className="commercial-layout report-page">
      <h1>{t('app.home')}</h1>
      <div className="report-print-heading">
        <h2>{t('dashboard.business_report')}</h2>
        <p>{t('datefilter.period') + ' '}{displayDay(period.from)}{' ' + t('cash.to') + ' '}{displayDay(period.to)}{' ' + t('dashboard.generated') + ' '}{exportDate}</p>
      </div>
      <div className="commercial-panel commercial-actions report-filter">
        <DateFilter period={period} onChange={filter} initialPreset="month" />
        <button className="primary-button" type="button" disabled={exporting || !data} onClick={exportPdf}>{t('dashboard.export_pdf')}</button>
      </div>
      {error && <p className="inventory-error report-feedback" role="alert">{display(error)}</p>}
      {notice && <p className="inventory-notice report-feedback" role="status">{display(notice)}</p>}
      {!data && (error
        ? <button type="button" className="inventory-secondary report-feedback" onClick={() => { setError(''); setAttempt(attempt + 1) }}>{t('common.try_again')}</button>
        : <p className="report-feedback" role="status">{t('dashboard.loading_indicators')}</p>)}
      {data && (
        <>
          <dl className="report-kpis">
            {indicators.map(([label, value, detail]) => (
              <div key={label} className="commercial-panel"><dt>{label}</dt><dd>{value}</dd>{detail && <small>{detail}</small>}</div>
            ))}
          </dl>
          <div className="report-grid">
            <Chart title={t('dashboard.sales_trend')} rows={data.salesByDay} field="amount" type="line" />
            <Chart title={t('dashboard.sales_by_category')} rows={data.categories.map(row => row.bundle ? { ...row, name: t('system_labels.bundles') } : row)} field="amount" />
            <Chart title={t('dashboard.best_selling_products')} rows={data.bestSelling} field="quantity" />
            <Chart title={t('dashboard.payment_methods_used')} rows={paymentChartRows(data.methods)} field="amount" />
            <Chart title={t('dashboard.most_profitable_products')} rows={data.mostProfitable} field="profit" />
            {data.income.length > 1 && <Chart title={t('dashboard.cash_inflows')} rows={data.income} field="amount" type="area" />}
          </div>
          <h2>{t('dashboard.alerts')}</h2>
          <div className="report-grid">
            <AlertList title={t('dashboard.stock_at_or_below_minimum')} rows={data.alerts.low} count={data.alerts.counts?.low}
              detail={row => t('dashboard.sku_v1_v2_available_min_v3', { v1: row.sku, v2: quantity(row.stock), v3: quantity(row.minimum) })} />
            <AlertList title={t('dashboard.costs_not_updated')} rows={data.alerts.stale} count={data.alerts.counts?.stale}
              detail={row => row.costUpdatedAt ? t('dashboard.sku_v1_v2', { v1: row.sku, v2: timestamp(row.costUpdatedAt) }) : t('dashboard.sku_v1_no_recorded_date', { v1: row.sku })} />
            <AlertList title={t('dashboard.products_without_sales_in_this_period')} rows={data.alerts.lowRotation}
              detail={() => t('dashboard.active_product')} />
            <AlertList title={t('dashboard.outstanding_debts')} rows={data.alerts.debts} count={data.alerts.counts?.debts}
              detail={row => t('dashboard.sale_v1_v2', { v1: row.id, v2: money(row.balance) })} />
          </div>
        </>
      )}
    </div>
  )
}
