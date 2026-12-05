import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { methods, money, quantity, timestamp } from '../utils/commercial.js'
import DateFilter from '../components/DateFilter.jsx'
import '../styles/Commercial.css'
import '../styles/Dashboard.css'

const methodNames = Object.fromEntries(methods)
function paymentChartRows(rows) {
  const amounts = new Map()
  for (const row of rows) {
    const name = row.methodName ?? methodNames[row.method]
    amounts.set(name, (amounts.get(name) ?? 0n) + BigInt(row.amount))
  }
  return [...amounts].map(([name, amount]) => ({ name, amount: amount.toString() }))
}
const displayDay = (day) => day.split('-').reverse().join('/')
const shortDay = (day) => day.slice(5).split('-').reverse().join('/')
const compactMoney = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 })

function Chart({ title, rows, field, time = false }) {
  const trend = time && rows.length > 1
  const format = field === 'quantity' ? quantity : money
  const axis = field === 'quantity' ? quantity : (cents) => compactMoney.format(cents / 100)
  const data = rows.map(row => ({ ...row, ...(time ? { name: shortDay(row.day) } : {}), plotValue: Number(row[field]) }))
  const tooltip = (value, _name, item) => [format(item?.payload?.[field] ?? value), title]
  return (
    <section className="commercial-panel report-chart">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="commercial-muted">Sin datos en el período.</p> : (
        <div className="report-chart-inner">
          <ResponsiveContainer width="100%" height="100%">
            {trend ? (
              <LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} minTickGap={18} />
                <YAxis tickFormatter={axis} width={60} tick={{ fontSize: 11 }} />
                <Tooltip formatter={tooltip} />
                <Line dataKey="plotValue" type="linear" stroke="var(--accent)" strokeWidth={2}
                  dot={data.length <= 15} isAnimationActive={false} />
              </LineChart>
            ) : (
              <BarChart data={data} layout="vertical" margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
                <XAxis type="number" tickFormatter={axis} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 11 }}
                  tickFormatter={(name) => name.length > 15 ? name.slice(0, 14) + '…' : name} />
                <Tooltip formatter={tooltip} />
                <Bar dataKey="plotValue" fill="var(--accent)" radius={3} maxBarSize={23} isAnimationActive={false} />
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {rows.length > 0 && (
        <table className="report-chart-data">
          <thead><tr><th scope="col">{time ? 'Fecha' : 'Nombre'}</th><th scope="col">{title}</th></tr></thead>
          <tbody>{data.map((row, index) => (
            <tr key={row.day ?? index}><td>{time ? displayDay(row.day) : row.name}</td><td>{format(row[field])}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  )
}

function AlertList({ title, rows, count = rows.length, detail }) {
  return (
    <section className="commercial-panel report-alert">
      <h2>{title} <small>{count}</small></h2>
      {rows.length === 0 ? <p className="commercial-muted">Sin alertas.</p> : (
        <ul className="commercial-list">
          {rows.slice(0, 12).map(row => (
            <li key={row.id}><strong>{row.name ?? row.debtor}</strong>
              <p className="commercial-muted">{detail(row)}</p>
            </li>
          ))}
        </ul>
      )}
      {count > 12 && <p className="commercial-muted">Se muestran las primeras 12 alertas.</p>}
    </section>
  )
}

export default function Dashboard({ period, onPeriodChange }) {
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
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudieron cargar las estadísticas.') })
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
    flushSync(() => setExportDate(new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date())))
    try {
      const result = await window.mydesk.exportDashboard()
      if (!result.canceled) setNotice('Reporte PDF guardado.')
    } catch {
      setError('No se pudo guardar el PDF. Elegí un archivo nuevo.')
    } finally {
      setExporting(false)
    }
  }

  const summary = data?.summary
  const indicators = summary && [
    ['Ventas del período', money(summary.sales), `${summary.saleCount} ${summary.saleCount === 1 ? 'operación' : 'operaciones'}`],
    ['Unidades vendidas', quantity(summary.units)], ['Dinero cobrado', money(summary.received)],
    ['Ganancia bruta estimada', money(summary.gross)], ['Costo de mercadería vendida', money(summary.cost)],
    ['Deuda pendiente del período', money(summary.pendingDebt)], ['Cobros posteriores', money(summary.debtPayments)],
    ['SKU con stock bajo', summary.lowCount], ['Productos activos', summary.activeProducts],
  ]

  return (
    <div className="commercial-layout report-page">
      <h1>Inicio</h1>
      <div className="report-print-heading">
        <h2>Informe comercial</h2>
        <p>Período {displayDay(period.from)} al {displayDay(period.to)} · Generado {exportDate}</p>
      </div>
      <div className="commercial-panel commercial-actions report-filter">
        <DateFilter period={period} onChange={filter} initialPreset="month" />
        <button className="primary-button" type="button" disabled={exporting || !data} onClick={exportPdf}>Exportar PDF</button>
      </div>
      {error && <p className="inventory-error report-feedback" role="alert">{error}</p>}
      {notice && <p className="inventory-notice report-feedback" role="status">{notice}</p>}
      {!data && (error
        ? <button type="button" className="inventory-secondary report-feedback" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</button>
        : <p className="report-feedback" role="status">Consultando indicadores…</p>)}
      {data && (
        <>
          <dl className="report-kpis">
            {indicators.map(([label, value, detail]) => (
              <div key={label} className="commercial-panel"><dt>{label}</dt><dd>{value}</dd>{detail && <small>{detail}</small>}</div>
            ))}
          </dl>
          <div className="report-grid">
            <Chart title="Evolución de ventas" rows={data.salesByDay} field="amount" time />
            <Chart title="Ventas por categoría" rows={data.categories} field="amount" />
            <Chart title="Productos más vendidos" rows={data.bestSelling} field="quantity" />
            <Chart title="Medios de pago utilizados" rows={paymentChartRows(data.methods)} field="amount" />
            <Chart title="Productos más rentables" rows={data.mostProfitable} field="profit" />
            {data.income.length > 1 && <Chart title="Ingresos de Caja" rows={data.income} field="amount" time />}
          </div>
          <h2>Alertas</h2>
          <div className="report-grid">
            <AlertList title="Stock igual o inferior al mínimo" rows={data.alerts.low} count={data.alerts.counts?.low}
              detail={row => `SKU ${row.sku} · ${quantity(row.stock)} disponibles · Mín. ${quantity(row.minimum)}`} />
            <AlertList title="Costos sin actualizar" rows={data.alerts.stale} count={data.alerts.counts?.stale}
              detail={row => row.costUpdatedAt ? `SKU ${row.sku} · ${timestamp(row.costUpdatedAt)}` : `SKU ${row.sku} · Sin fecha registrada`} />
            <AlertList title="Productos sin ventas en el período" rows={data.alerts.lowRotation}
              detail={() => 'Producto activo'} />
            <AlertList title="Deudas pendientes" rows={data.alerts.debts} count={data.alerts.counts?.debts}
              detail={row => `Venta #${row.id} · ${money(row.balance)}`} />
          </div>
        </>
      )}
    </div>
  )
}
