import { useEffect, useRef, useState } from 'react'
import { methods, money, timestamp } from './commercial.js'
import './Commercial.css'

const concepts = [
  ['expense', 'Gasto operativo'], ['withdrawal', 'Retiro de efectivo'], ['contribution', 'Aporte de efectivo'],
  ['supplier', 'Pago a proveedor'], ['other_income', 'Otro ingreso'], ['other_expense', 'Otro egreso'],
]
const conceptName = { ...Object.fromEntries(concepts), sale_payment: 'Cobro de venta', debt_payment: 'Cobro de deuda' }
const methodName = Object.fromEntries(methods)

function CashTotals({ session }) {
  return (
    <>
      <dl className="commercial-grid commercial-totals commercial-number">
        <div><dt>Efectivo inicial</dt><dd>{money(session.opening)}</dd></div>
        <div><dt>Efectivo ingresado</dt><dd>{money(session.income)}</dd></div>
        <div><dt>Efectivo retirado</dt><dd>{money(session.expense)}</dd></div>
        <div><dt>Efectivo esperado</dt><dd>{money(session.expected)}</dd></div>
        {session.closedAt && (
          <>
            <div><dt>Efectivo contado</dt><dd>{money(session.counted)}</dd></div>
            <div><dt>Diferencia</dt><dd>{money(session.difference)}</dd></div>
          </>
        )}
      </dl>
      {session.closingNote && <p>Observación · {session.closingNote}</p>}
      <dl className="commercial-grid commercial-totals">
        {methods.filter(([method]) => method !== 'cash').map(([method, label]) => {
          const total = session.totals.find(row => row.method === method)
          return <div key={method}><dt>{label} · saldo del turno</dt><dd>{money((total?.income ?? 0) - (total?.expense ?? 0))}</dd></div>
        })}
      </dl>
    </>
  )
}

function Movements({ rows, onMore, busy }) {
  return (
    <>
      {rows.length === 0 && <p className="commercial-muted">Esta sesión todavía no tiene movimientos registrados.</p>}
      <ul className="commercial-list">
        {rows.map(row => (
          <li key={row.id} className="commercial-line">
            <div><strong>{conceptName[row.concept]}</strong>
              <p className="commercial-muted">{timestamp(row.createdAt)}{row.note && ` · ${row.note}`}</p>
            </div>
            <span>{methodName[row.method]}</span><strong>{money(row.amount * row.direction)}</strong>
          </li>
        ))}
      </ul>
      {onMore && <button className="inventory-secondary" type="button" disabled={busy} onClick={onMore}>Ver movimientos anteriores</button>}
    </>
  )
}

function ClosedSession({ row }) {
  const [details, setDetails] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState(false)

  async function load(before) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await window.mydesk.getCashSession({ sessionId: row.id, before })
      if (result.ok) {
        setDetails(previous => ({ ...result.data, movements: [...(before ? previous.movements : []), ...result.data.movements] }))
        setMore(result.data.movements.length === 60)
      } else setError(result.message)
    } catch {
      setError('No se pudo consultar esta sesión.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <details className="commercial-panel sale-detail" onToggle={(event) => { if (event.currentTarget.open && !details) load() }}>
      <summary>
        <strong>Sesión #{row.id}</strong><span>{timestamp(row.openedAt)}</span>
        <span>Cierre {timestamp(row.closedAt)}</span><strong>{money(row.counted - row.expected)}</strong>
      </summary>
      {busy && !details && <p role="status">Consultando sesión…</p>}
      {error && <p className="inventory-error" role="alert">{error}</p>}
      {details && (
        <>
          <CashTotals session={details.session} />
          <Movements rows={details.movements} busy={busy}
            onMore={more ? () => load(details.movements.at(-1).id) : null} />
        </>
      )}
    </details>
  )
}

export default function Cash({ preferredPayment }) {
  const [snapshot, setSnapshot] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState(null)
  const [moreMovements, setMoreMovements] = useState(true)
  const [moreSessions, setMoreSessions] = useState(true)
  const [counted, setCounted] = useState('')
  const operationKey = useRef(null)

  useEffect(() => {
    let current = true
    window.mydesk.getCash().then((data) => {
      if (current) setSnapshot(data)
    }).catch(() => {
      if (current) setError('No se pudo consultar Caja.')
    })
    return () => { current = false }
  }, [attempt])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const sessionId = snapshot.active?.id
    setBusy(true)
    setError('')
    try {
      if (mode === 'movement') operationKey.current ??= crypto.randomUUID()
      const result = mode === 'close' ? await window.mydesk.closeCash({ ...data, sessionId, expected: snapshot.active.expected })
        : (mode === 'movement' ? await window.mydesk.addCashMovement({ ...data, sessionId, operationKey: operationKey.current }) : await window.mydesk.openCash(data))
      if (result.ok) {
        setNotice(mode === 'close' ? 'Caja cerrada.' : (mode === 'movement' ? 'Movimiento registrado.' : 'Caja abierta.'))
        setMode(null)
        setMoreMovements(true)
        setMoreSessions(true)
        setSnapshot(await window.mydesk.getCash())
      } else setError(result.message)
    } catch {
      setError('No se pudo completar la operación de Caja. Volvé a consultar e intentá de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  const active = snapshot?.active
  const difference = active && counted.trim() ? Math.round(Number(counted.replace(',', '.')) * 100) - active.expected : null
  async function more(kind) {
    setBusy(true)
    setError('')
    try {
      const isMovement = kind === 'movements'
      const before = snapshot[kind].at(-1).id
      const result = isMovement ? await window.mydesk.getCashSession({ sessionId: active.id, before })
        : await window.mydesk.listCashSessions(before)
      if (result.ok) {
        const rows = isMovement ? result.data.movements : result.data
        setSnapshot(previous => ({ ...previous, [kind]: [...previous[kind], ...rows] }))
        if (isMovement) setMoreMovements(rows.length === 60)
        else setMoreSessions(rows.length === 30)
      } else setError(result.message)
    } catch {
      setError('No se pudo cargar el historial de Caja.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="commercial-layout">
      <h1>Caja</h1>
      {notice && <p className="inventory-notice" role="status">{notice}</p>}
      {error && <p className="inventory-error" role="alert">{error}</p>}
      {!snapshot && (error
        ? <button type="button" className="inventory-secondary" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</button>
        : <p role="status">Consultando Caja…</p>)}
      {snapshot && !active && (
        <section className="commercial-panel">
          <h2>Caja cerrada</h2>
          <form className="commercial-form" onSubmit={submit}>
            <label className="inventory-field">
              Efectivo inicial (ARS)
              <input name="opening" inputMode="decimal" defaultValue="0,00" maxLength={13} required />
            </label>
            <div className="commercial-actions"><button className="primary-button" type="submit" disabled={busy}>Abrir Caja</button></div>
          </form>
        </section>
      )}
      {active && (
        <section className="commercial-panel">
          <h2>Caja abierta</h2>
          <p className="commercial-muted">Apertura {timestamp(active.openedAt)}</p>
          <CashTotals session={active} />
          <div className="commercial-actions">
            <button className="inventory-secondary" type="button" disabled={busy} onClick={() => { operationKey.current = null; setMode('movement') }}>Registrar movimiento</button>
            <button className="primary-button" type="button" disabled={busy} onClick={() => { setMode('close'); setCounted('') }}>Hacer arqueo</button>
          </div>
        </section>
      )}
      {active && mode && (
        <section className="commercial-panel">
          <h2>{mode === 'close' ? 'Arqueo y cierre' : 'Movimiento manual'}</h2>
          <form className="commercial-form" onSubmit={submit} key={mode}>
            <fieldset className="inventory-fields" disabled={busy}>
              {mode === 'movement' ? (
                <>
                  <label className="inventory-field">Clasificación
                    <select name="concept">{concepts.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
                  </label>
                  <label className="inventory-field">Medio de pago
                    <select name="method" defaultValue={preferredPayment}>{methods.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
                  </label>
                  <label className="inventory-field">Importe (ARS)<input name="amount" inputMode="decimal" maxLength={13} required /></label>
                  <label className="inventory-field inventory-field-wide">Motivo<textarea name="note" maxLength={250} required /></label>
                </>
              ) : (
                <>
                  <label className="inventory-field">Efectivo contado
                    <input name="counted" inputMode="decimal" value={counted} maxLength={13} required
                      onChange={event => setCounted(event.target.value)} />
                  </label>
                  {difference !== null && Number.isFinite(difference) && <p>Diferencia · {money(difference)}</p>}
                  <label className="inventory-field inventory-field-wide">Observación
                    <textarea name="note" rows={2} maxLength={250} required={Number.isFinite(difference) && difference !== 0} />
                  </label>
                </>
              )}
            </fieldset>
            <div className="commercial-actions">
              <button type="button" className="inventory-secondary" disabled={busy} onClick={() => setMode(null)}>Cancelar</button>
              <button type="submit" className="primary-button" disabled={busy}>{mode === 'close' ? 'Confirmar cierre' : 'Guardar movimiento'}</button>
            </div>
          </form>
        </section>
      )}
      {active && (
        <section className="commercial-panel">
          <h2>Movimientos de la sesión</h2>
          <Movements rows={snapshot.movements} busy={busy} onMore={moreMovements && snapshot.movements.length >= 60
            ? () => more('movements') : null} />
        </section>
      )}
      {snapshot && (
        <section aria-label="Historial de Caja">
          <h2>Sesiones anteriores</h2>
          {snapshot.sessions.length === 0 && <p className="commercial-panel">Todavía no hay cierres registrados.</p>}
          {snapshot.sessions.map(row => <ClosedSession key={row.id} row={row} />)}
          {moreSessions && snapshot.sessions.length >= 30 && <button type="button" className="inventory-secondary"
            disabled={busy} onClick={() => more('sessions')}>Ver sesiones anteriores</button>}
        </section>
      )}
    </div>
  )
}
