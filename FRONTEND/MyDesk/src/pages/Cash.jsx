import { useEffect, useRef, useState } from 'react'
import { methods, money, timestamp } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'
import Modal from '../components/Modal.jsx'
import CashCapital from '../components/CashCapital.jsx'
import CashTransfer from '../components/CashTransfer.jsx'
import DateFilter from '../components/DateFilter.jsx'
import { presetPeriod } from '../utils/date-period.js'
import usePaymentMethods from '../hooks/usePaymentMethods.js'
import '../styles/Commercial.css'
import '../styles/Cash.css'

const concepts = [
  ['expense', 'Gasto operativo'], ['withdrawal', 'Retiro de efectivo'], ['contribution', 'Aporte de efectivo'],
  ['supplier', 'Pago a proveedor'], ['other_income', 'Otro ingreso'], ['other_expense', 'Otro egreso'],
]
const conceptNames = { ...Object.fromEntries(concepts), sale_payment: 'Cobro de venta', debt_payment: 'Cobro de deuda',
  internal_transfer: 'Traslado interno', purchase_payment: 'Pago de mercadería', purchase_shipping: 'Pago de envío', supplier_refund: 'Reintegro de proveedor' }
const methodNames = Object.fromEntries(methods)
const dayFormatter = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' })
const timeFormatter = new Intl.DateTimeFormat('es-AR', { timeStyle: 'short' })
const movementTime = value => timeFormatter.format(new Date(value.replace(' ', 'T') + 'Z'))

function Funds({ available, formatMoney, hidden, onToggle, onTransfer }) {
  return (
    <section className="cash-funds" aria-label="Dinero disponible registrado">
      <div className="cash-hero">
        <div className="cash-hero-content">
          <h2>Dinero total</h2>
          <small>Saldos actuales</small>
          <strong>{formatMoney(available.total)}</strong>
        </div>
        <button type="button" className="inventory-secondary cash-visibility" onClick={onToggle}
          aria-label={hidden ? 'Mostrar importes' : 'Ocultar importes'} title={hidden ? 'Mostrar importes' : 'Ocultar importes'}>
          <span className={`cash-eye${hidden ? ' cash-eye-hidden' : ''}`} aria-hidden="true" />
        </button>
        <div className="cash-wallet" aria-hidden="true"><span /></div>
      </div>
      <div className="cash-balances">
        <div className="cash-balance"><span className="cash-icon" aria-hidden="true">▤</span>
          <div><h2>Dinero virtual</h2><strong>{formatMoney(available.virtual)}</strong></div>
        </div>
        <button type="button" className="inventory-secondary cash-transfer" title="Trasladar dinero" aria-label="Trasladar dinero" onClick={onTransfer}>⇄</button>
        <div className="cash-balance"><span className="cash-icon" aria-hidden="true">▣</span>
          <div><h2>Dinero en efectivo</h2><strong>{formatMoney(available.physical)}</strong></div>
        </div>
      </div>
      {available.unverifiedCardIncome > 0 && <p className="cash-card-note">
        Cobros con tarjeta sin acreditación verificable · {formatMoney(available.unverifiedCardIncome)}
      </p>}
    </section>
  )
}

function DaySummary({ session, open, formatMoney, onAction }) {
  const metrics = [
    ['Saldo inicial', session?.opening, '⚑', 'neutral'],
    ['Ventas cobradas', session?.sales, '▤', 'positive'],
    ['Cobros posteriores', session?.debtPayments, '↳', 'positive'],
    ['Otros ingresos', session?.otherIncome, '+', 'positive'],
    ['Egresos', session?.expenses ? -session.expenses : 0, '−', 'negative'],
    ['Saldo teórico final', session?.expected, '=', 'accent'],
  ]
  return (
    <section className="commercial-panel cash-day">
      <div className="cash-section-heading">
        <div><h2>Caja del día</h2>
          {session && <p className="commercial-muted">Sesión #{session.id} · Apertura {timestamp(session.openedAt)}</p>}
        </div>
        <span className={`cash-status${open ? ' cash-status-open' : ''}`}>{open ? 'Abierta' : 'Cerrada'}</span>
      </div>
      {session ? <dl className="cash-metrics">
        {metrics.map(([label, value, icon, tone]) => (
          <div key={label} data-tone={tone}>
            <span className="cash-metric-icon" aria-hidden="true">{icon}</span>
            <dt>{label}</dt><dd>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl> : <p className="commercial-muted">Todavía no hay una sesión de Caja para esta jornada.</p>}
      <div className="commercial-actions">
        {open ? <>
          <button type="button" className="primary-button" onClick={() => onAction('movement')}>Registrar movimiento</button>
          <button type="button" className="inventory-secondary" onClick={() => onAction('close')}>Hacer arqueo</button>
        </> : <button type="button" className="primary-button" onClick={() => onAction('open')}>Abrir Caja</button>}
      </div>
    </section>
  )
}

function Movements({ rows, formatMoney, onDetails, onMore, busy, showDate }) {
  if (!rows.length) return <p className="commercial-muted">Todavía no hay movimientos registrados.</p>
  return (
    <>
      <div className="cash-table-scroll">
        <table className="cash-table">
          <thead><tr>{[showDate ? 'Fecha y hora' : 'Hora', 'Concepto', 'Tipo', 'Forma de pago', 'Importe'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.id}>
              <td>{showDate ? timestamp(row.createdAt) : movementTime(row.createdAt)}</td>
              <td>{onDetails
                ? <button type="button" className="cash-detail-link" onClick={() => onDetails(row)}>{conceptNames[row.concept]}</button>
                : <>{conceptNames[row.concept]}{row.note && <small>{row.note}</small>}</>}</td>
              <td>{row.concept === 'internal_transfer' ? (row.direction === 1 ? 'Entrada interna' : 'Salida interna') : row.direction === 1 ? 'Ingreso' : 'Egreso'}</td>
              <td>{row.methodName ?? methodNames[row.method]}</td>
              <td className={row.direction === 1 ? 'cash-positive' : 'cash-negative'}>{formatMoney(row.amount * row.direction)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {onMore && <button type="button" className="inventory-secondary cash-more" onClick={onMore} disabled={busy}>Ver movimientos anteriores</button>}
    </>
  )
}

function SessionDetail({ session, formatMoney, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  useEffect(() => {
    let current = true
    window.mydesk.getCashSession({ sessionId: session.id }).then(result => {
      if (!current) return
      if (result.ok) {
        setData(result.data)
        setHasMore(result.data.movements.length === 60)
      } else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo consultar esta sesión.') })
    return () => { current = false }
  }, [session.id])

  async function more() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.getCashSession({ sessionId: session.id, before: data.movements.at(-1).id })
      if (result.ok) {
        setData(previous => ({ ...previous, movements: [...previous.movements, ...result.data.movements] }))
        setHasMore(result.data.movements.length === 60)
      } else setError(result.message)
    } catch {
      setError('No se pudieron cargar los movimientos anteriores.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={`Sesión #${session.id}`} onClose={onClose}
      subtitle={<p className="inventory-meta">{session.closedAt ? `Cierre ${timestamp(session.closedAt)}` : `Apertura ${timestamp(session.openedAt)} · Abierta`}</p>}>
      <div className="inventory-dialog-body">
        <dl className="commercial-grid commercial-totals">
          <div><dt>Efectivo inicial</dt><dd>{formatMoney(session.opening)}</dd></div>
          <div><dt>Efectivo esperado</dt><dd>{data || session.closedAt ? formatMoney(data?.session.expected ?? session.expected) : '—'}</dd></div>
          {session.closedAt && <>
            <div><dt>Efectivo contado</dt><dd>{formatMoney(session.counted)}</dd></div>
            <div><dt>Diferencia</dt><dd>{formatMoney(session.counted - session.expected)}</dd></div>
          </>}
          {data?.session.totals.filter(row => row.method !== 'cash').map(row => <div key={row.method}>
            <dt>{row.method === 'transfer' ? 'Transferencias y otras formas virtuales' : methodNames[row.method]}</dt>
            <dd>{formatMoney(row.income - row.expense)}</dd></div>)}
        </dl>
        {session.closingNote && <p>Observación · {session.closingNote}</p>}
        {!data && !error && <p role="status">Consultando movimientos de la sesión…</p>}
        {error && <p className="inventory-error" role="alert">{error}</p>}
        {data && <Movements rows={data.movements} formatMoney={formatMoney} busy={busy} onMore={hasMore ? more : null} />}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={onClose}>Cerrar</button></footer>
    </Modal>
  )
}

const actionLabels = {
  open: ['Abrir Caja', 'Abrir Caja', 'Caja abierta.'],
  movement: ['Registrar movimiento', 'Guardar movimiento', 'Movimiento registrado.'],
  close: ['Arqueo y cierre', 'Confirmar cierre', 'Caja cerrada.'],
}

function CashPeriod({ period, formatMoney, onDetails, onSession }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    window.mydesk.getCashPeriod(period).then(result => {
      if (!current) return
      if (result.ok) setData(result.data)
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo consultar el período.') })
    return () => { current = false }
  }, [period])

  async function more(sessions) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const cursor = sessions ? { sessionsBefore: data.sessions.at(-1).id } : { before: data.rows.at(-1).id }
      const result = await window.mydesk.getCashPeriod({ ...period, ...cursor })
      if (!result.ok) setError(result.message)
      else setData(previous => sessions
        ? { ...previous, sessions: [...previous.sessions, ...result.data.sessions], hasMoreSessions: result.data.hasMoreSessions }
        : { ...previous, rows: [...previous.rows, ...result.data.rows], hasMore: result.data.hasMore })
    } catch { setError('No se pudo cargar la siguiente página.') }
    finally { setBusy(false) }
  }

  const title = period.from === period.to ? 'Caja del día' : 'Resumen del período'
  return <>
    <section className="commercial-panel">
      <h2>{title}</h2>
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!data && !error && <p role="status">Consultando Caja…</p>}
      {data && <dl className="commercial-grid commercial-totals">
        {[
          ['Ventas cobradas', data.flows.sales], ['Cobros posteriores', data.flows.debtPayments],
          ['Otros ingresos', data.flows.otherIncome], ['Egresos', data.flows.expenses ? -data.flows.expenses : 0],
        ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>)}
      </dl>}
    </section>
    {data && <>
      <section className="commercial-panel">
        <h2>Movimientos {period.from === period.to ? 'del día' : 'del período'}</h2>
        <Movements rows={data.rows} formatMoney={formatMoney} busy={busy} onDetails={onDetails} showDate={period.from !== period.to}
          onMore={data.hasMore ? () => more(false) : null} />
      </section>
      <section className="commercial-panel">
        <h2>Sesiones del período</h2>
        {!data.sessions.length && <p className="commercial-muted">No se encontraron sesiones para estas fechas.</p>}
        <ul className="commercial-list">{data.sessions.map(session => <li key={session.id} className="cash-session-row">
          <strong>Sesión #{session.id}</strong><span>Apertura {timestamp(session.openedAt)}</span>
          <span>{session.closedAt ? `Cierre ${timestamp(session.closedAt)}` : 'Abierta'}</span>
          <button type="button" className="inventory-secondary" onClick={() => onSession(session)}>Ver sesión #{session.id}</button>
        </li>)}</ul>
        {data.hasMoreSessions && <button type="button" className="inventory-secondary" disabled={busy} onClick={() => more(true)}>Ver más sesiones</button>}
      </section>
    </>}
  </>
}

function CashOperation({ mode, active, available, preferredPayment, formatMoney, onClose, onSaved }) {
  const { rows: paymentMethods, loadError: methodsError, reload: reloadMethods } = usePaymentMethods()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [counted, setCounted] = useState('')
  const operationKey = useRef(null)
  const opening = mode === 'open'
  const closing = mode === 'close'
  const methodsUnavailable = mode === 'movement' && (!paymentMethods || methodsError)
  const countedCents = parseDecimal(counted, 2)
  const difference = closing && countedCents !== null ? countedCents - active.expected : null
  const [title, button, success] = actionLabels[mode]

  async function submit(event) {
    event.preventDefault()
    if (busy || methodsUnavailable) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const amount = parseDecimal(opening ? data.opening : closing ? data.counted : data.amount, 2)
    if (amount === null || (!opening && !closing && amount === 0)) {
      setError(`Ingresá ${opening ? 'el efectivo inicial' : closing ? 'el efectivo contado' : 'un importe mayor a cero'} con hasta dos decimales.`)
      return
    }
    if (opening && amount > Math.max(0, available.physical)) {
      setError('El efectivo inicial supera el saldo disponible del negocio.')
      return
    }
    if (!opening && !closing && ['expense', 'withdrawal', 'supplier', 'other_expense'].includes(data.concept)) {
      const method = paymentMethods.find(item => String(item.id) === data.method)?.ledgerMethod
      const limit = method === 'cash' ? Math.min(available.physical, active.expected)
        : method === 'transfer' ? available.virtual : 0
      if (amount > limit) {
        setError('El medio elegido no tiene fondos disponibles suficientes para el egreso.')
        return
      }
    }
    if (!opening && (!closing || difference !== 0) && !data.note.trim()) {
      setError(closing ? 'Ingresá una observación para la diferencia de Caja.' : 'Completá el motivo del movimiento.')
      return
    }
    setBusy(true)
    setError('')
    try {
      let result
      if (opening) result = await window.mydesk.openCash(data)
      else if (closing) result = await window.mydesk.closeCash({ ...data, sessionId: active.id, expected: active.expected })
      else {
        operationKey.current ??= crypto.randomUUID()
        result = await window.mydesk.addCashMovement({ ...data, sessionId: active.id, operationKey: operationKey.current })
      }
      if (result.ok) onSaved(success)
      else setError(result.message)
    } catch {
      setError('No se pudo completar la operación de Caja. Volvé a intentar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact={opening} busy={busy} warnOnChanges onClose={onClose}
      subtitle={closing && <p className="inventory-meta">Efectivo esperado para arqueo · {formatMoney(active.expected)}</p>}>
      {requestClose => <form onSubmit={submit} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset className="inventory-fields" disabled={busy}>
            {opening ? <label className="inventory-field inventory-field-wide">Efectivo inicial (ARS)
              <input name="opening" inputMode="decimal" placeholder="0,00" maxLength={13} required autoFocus />
            </label> : closing ? <>
              <label className="inventory-field">Efectivo contado (ARS)
                <input name="counted" inputMode="decimal" value={counted} placeholder="0,00" maxLength={13} required autoFocus
                  onChange={event => setCounted(event.target.value)} />
              </label>
              {difference !== null && <p>Diferencia · {formatMoney(difference)}</p>}
              <label className="inventory-field inventory-field-wide">Observación
                <textarea name="note" rows={2} maxLength={250} placeholder="Escribí una observación" required={difference !== null && difference !== 0} />
              </label>
            </> : <>
              <label className="inventory-field">Clasificación
                <select name="concept" autoFocus>{concepts.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              </label>
              <label className="inventory-field">Medio de pago
                {paymentMethods && <select name="method" defaultValue={preferredPayment}>
                  {paymentMethods.filter(method => method.active).map(method => <option key={method.id} value={method.id}>{method.name}</option>)}
                </select>}
                {!paymentMethods && !methodsError && <small>Cargando formas de pago…</small>}
              </label>
              <label className="inventory-field">Importe (ARS)<input name="amount" inputMode="decimal" placeholder="0,00" maxLength={13} required /></label>
              <label className="inventory-field inventory-field-wide">Motivo<textarea name="note" placeholder="Escribí el motivo del movimiento" maxLength={250} required /></label>
            </>}
          </fieldset>
          {mode === 'movement' && methodsError && <p className="inventory-error" role="alert">No se pudieron cargar las formas de pago. <button
            type="button" className="inventory-quiet" onClick={reloadMethods}>Volver a intentar</button></p>}
          {error && <p className="inventory-error" role="alert">{error}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>Cancelar</button>
          <button type="submit" className="primary-button" disabled={busy || methodsUnavailable}>{busy ? 'Guardando…' : button}</button>
        </footer>
      </form>}
    </Modal>
  )
}

export default function Cash({ preferredPayment, period, onPeriodChange }) {
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [hidden, setHidden] = useState(false)
  const [modal, setModal] = useState(null)
  const [capitalDismissed, setCapitalDismissed] = useState(false)
  const [moreSessions, setMoreSessions] = useState(true)
  const today = presetPeriod('today').from
  const showToday = period.from === today && period.to === today
  const formatMoney = value => hidden ? '••••••' : money(value)

  useEffect(() => {
    let current = true
    window.mydesk.getCash().then(data => {
      if (current) {
        setSnapshot(data)
        setMoreSessions(true)
      }
    }).catch(() => {
      if (current) setError('No se pudo actualizar Caja.')
    })
    return () => { current = false }
  }, [attempt])

  function refresh() {
    setError('')
    setAttempt(previous => previous + 1)
  }

  async function more(kind) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (kind === 'movements') {
        const result = await window.mydesk.getCashDayMovements({ day: snapshot.day.start, before: snapshot.day.rows.at(-1).id })
        if (result.ok) setSnapshot(previous => ({ ...previous, day: { ...previous.day, ...result.data,
          rows: [...previous.day.rows, ...result.data.rows] } }))
        else setError(result.message)
      } else {
        const result = await window.mydesk.listCashSessions(snapshot.sessions.at(-1).id)
        if (result.ok) {
          setSnapshot(previous => ({ ...previous, sessions: [...previous.sessions, ...result.data] }))
          setMoreSessions(result.data.length === 30)
        } else setError(result.message)
      }
    } catch {
      setError('No se pudo cargar el historial de Caja.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="commercial-layout cash-layout">
      <header className="cash-page-heading">
        <h1><span className="cash-icon" aria-hidden="true">▤</span> Caja</h1>
        {snapshot && <div className="cash-date">
          <time dateTime={period.from}>{dayFormatter.format(new Date(period.from + 'T00:00:00'))}</time>
          {period.to !== period.from && <> al <time dateTime={period.to}>{dayFormatter.format(new Date(period.to + 'T00:00:00'))}</time></>}
        </div>}
      </header>
      {notice && <p className="inventory-notice" role="status">{notice}</p>}
      {error && <p className="inventory-error" role="alert">{error} <button type="button" className="inventory-quiet" onClick={refresh}>Volver a consultar</button></p>}
      {!snapshot && !error && <p role="status">Consultando Caja…</p>}
      {snapshot && !snapshot.initialized && <>
        <section className="commercial-panel">
          <h2>Capital inicial pendiente</h2>
          <p>Configurá el dinero disponible para comenzar a operar en Caja.</p>
          <button type="button" className="primary-button" onClick={() => setCapitalDismissed(false)}>Configurar capital inicial</button>
        </section>
        {!capitalDismissed && <CashCapital onClose={() => setCapitalDismissed(true)} onSaved={() => {
          setCapitalDismissed(true)
          setNotice('Capital inicial configurado.')
          refresh()
        }} />}
      </>}
      {snapshot?.initialized && <>
        <Funds available={snapshot.available} hidden={hidden} formatMoney={formatMoney} onToggle={() => setHidden(previous => !previous)}
          onTransfer={() => setModal({ type: 'transfer' })} />
        <div className="commercial-panel commercial-actions">
          <DateFilter period={period} onChange={onPeriodChange} />
          {snapshot.capital && <button type="button" className="inventory-secondary" onClick={() => setModal({ type: 'capital' })}>Ver capital inicial</button>}
        </div>
        {!showToday && <CashPeriod key={`${period.from}:${period.to}`} period={period} formatMoney={formatMoney}
          onDetails={row => setModal({ type: 'movement', row })} onSession={session => setModal({ type: 'session', session })} />}
        {showToday && <>
        <DaySummary session={snapshot.day.session} open={Boolean(snapshot.active)} formatMoney={formatMoney}
          onAction={mode => setModal({ type: 'operation', mode })} />
        <section className="commercial-panel">
          <h2>Movimientos del día</h2>
          <Movements rows={snapshot.day.rows} formatMoney={formatMoney} busy={busy}
            onMore={snapshot.day.hasMore ? () => more('movements') : null} onDetails={row => setModal({ type: 'movement', row })} />
        </section>
        <section className="commercial-panel" aria-label="Historial de Caja">
          <h2>Sesiones anteriores</h2>
          {snapshot.sessions.length === 0 && <p className="commercial-muted">Todavía no hay cierres registrados.</p>}
          <ul className="commercial-list">
            {snapshot.sessions.map(session => <li key={session.id} className="cash-session-row">
              <strong>Sesión #{session.id}</strong><span>{timestamp(session.closedAt)}</span>
              <button type="button" className="inventory-secondary" onClick={() => setModal({ type: 'session', session })}>Ver sesión #{session.id}</button>
            </li>)}
          </ul>
          {moreSessions && snapshot.sessions.length >= 30 && <button type="button" className="inventory-secondary cash-more"
            disabled={busy} onClick={() => more('sessions')}>Ver sesiones anteriores</button>}
        </section>
        </>}
      </>}
      {modal?.type === 'capital' && <Modal title="Capital inicial" compact onClose={() => setModal(null)}
        subtitle={<p className="inventory-meta">{timestamp(snapshot.capital.createdAt)}</p>}>
        <div className="inventory-dialog-body">
          <p>Dinero virtual · {formatMoney(snapshot.capital.virtual)}</p>
          <p>Dinero en efectivo · {formatMoney(snapshot.capital.physical)}</p>
          <p><strong>Total · {formatMoney(snapshot.capital.virtual + snapshot.capital.physical)}</strong></p>
        </div>
        <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={() => setModal(null)}>Cerrar</button></footer>
      </Modal>}
      {modal?.type === 'operation' && <CashOperation mode={modal.mode} active={snapshot.active} available={snapshot.available} preferredPayment={preferredPayment}
        formatMoney={formatMoney} onClose={() => setModal(null)} onSaved={message => {
          setModal(null)
          setNotice(message)
          refresh()
        }} />}
      {modal?.type === 'transfer' && <CashTransfer snapshot={snapshot} formatMoney={formatMoney} onClose={() => setModal(null)} onSaved={() => {
        setModal(null); setNotice('Traslado interno registrado.'); refresh()
      }} />}
      {modal?.type === 'movement' && <Modal title={conceptNames[modal.row.concept]} compact onClose={() => setModal(null)}
        subtitle={<p className="inventory-meta">{timestamp(modal.row.createdAt)}</p>}>
        <div className="inventory-dialog-body">
          <p>{modal.row.methodName ?? methodNames[modal.row.method]} · {formatMoney(modal.row.amount * modal.row.direction)}</p>
          {modal.row.note && <p>{modal.row.note}</p>}
        </div>
        <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={() => setModal(null)}>Cerrar</button></footer>
      </Modal>}
      {modal?.type === 'session' && <SessionDetail session={modal.session} formatMoney={formatMoney} onClose={() => setModal(null)} />}
    </div>
  )
}
