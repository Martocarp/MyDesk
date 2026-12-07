import { paymentLabel, cashNote } from '../i18n/labels.js'
import { t, message, useLanguage, display, responseMessage, formatDate } from '../i18n/language.js'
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

const concepts = () => ([
  ['expense', t('cash.operating_expense')], ['withdrawal', t('cash.cash_withdrawal')], ['contribution', t('cash.cash_contribution')],
  ['supplier', t('cash.supplier_payment')], ['other_income', t('cash.other_income')], ['other_expense', t('cash.other_expense')],
])
const conceptNames = () => ({ ...Object.fromEntries(concepts()), sale_payment: t('cash.sale_payment'), debt_payment: t('cash.debt_payment'),
  internal_transfer: t('cashtransfer.internal_transfer'), purchase_payment: t('cash.merchandise_payment'), purchase_shipping: t('cash.shipping_payment'), supplier_refund: t('cash.supplier_refund') })
const methodNames = () => (Object.fromEntries(methods()))
const movementTime = value => formatDate(new Date(value.replace(' ', 'T') + 'Z'), undefined, 'short')

function Funds({ available, formatMoney, hidden, onToggle, onTransfer }) {
  useLanguage()
  return (
    <section className="cash-funds" aria-label={t('cash.recorded_available_funds')}>
      <div className="cash-hero">
        <div className="cash-hero-content">
          <h2>{t('cash.total_funds')}</h2>
          <small>{t('cash.current_balances')}</small>
          <strong>{formatMoney(available.total)}</strong>
        </div>
        <button type="button" className="inventory-secondary cash-visibility" onClick={onToggle}
          aria-label={hidden ? t('cash.show_amounts') : t('cash.hide_amounts')} title={hidden ? t('cash.show_amounts') : t('cash.hide_amounts')}>
          <span className={`cash-eye${hidden ? ' cash-eye-hidden' : ''}`} aria-hidden="true" />
        </button>
        <div className="cash-wallet" aria-hidden="true"><span /></div>
      </div>
      <div className="cash-balances">
        <div className="cash-balance"><span className="cash-icon" aria-hidden="true"><span className="cash-nav-icon" /></span>
          <div><h2>{t('cashcapital.virtual_funds')}</h2><strong>{formatMoney(available.virtual)}</strong></div>
        </div>
        <button type="button" className="inventory-secondary cash-transfer" title={t('cash.transfer_funds')} aria-label={t('cash.transfer_funds')} onClick={onTransfer}>⇄</button>
        <div className="cash-balance"><span className="cash-icon" aria-hidden="true"><span className="cash-note-icon" /></span>
          <div><h2>{t('cashcapital.cash_on_hand')}</h2><strong>{formatMoney(available.physical)}</strong></div>
        </div>
      </div>
      {available.unverifiedCardIncome > 0 && <p className="cash-card-note">{t('cash.card_payments_without_verifiable_settlement') + ' '}{formatMoney(available.unverifiedCardIncome)}
      </p>}
    </section>
  )
}

function DaySummary({ session, open, formatMoney, onAction }) {
  useLanguage()
  const metrics = [
    [t('cash.opening_balance'), session?.opening, '→', 'neutral'],
    [t('cash.collected_sales'), session?.sales, '▤', 'positive'],
    [t('cash.subsequent_payments'), session?.debtPayments, '↳', 'positive'],
    [t('cash.other_income_2'), session?.otherIncome, '+', 'positive'],
    [t('cash.outflows'), session?.expenses ? -session.expenses : 0, '−', 'negative'],
    [t('cash.expected_closing_balance'), session?.expected, '=', 'accent'],
  ]
  return (
    <section className="commercial-panel cash-day">
      <div className="cash-section-heading">
        <div><h2>{t('cash.daily_cash_register')}</h2>
          {session && <p className="commercial-muted">{t('cash.session')}{session.id}{' ' + t('cash.opening') + ' '}{timestamp(session.openedAt)}</p>}
        </div>
        <span className={`cash-status${open ? ' cash-status-open' : ''}`}>{open ? t('cash.open') : t('cash.closed')}</span>
      </div>
      {session ? <dl className="cash-metrics">
        {metrics.map(([label, value, icon, tone]) => (
          <div key={label} data-tone={tone}>
            <span className="cash-metric-icon" aria-hidden="true">{icon}</span>
            <dt>{label}</dt><dd>{formatMoney(value)}</dd>
          </div>
        ))}
      </dl> : <p className="commercial-muted">{t('cash.there_is_no_cash_session_for_this_day_yet')}</p>}
      <div className="commercial-actions">
        {open ? <>
          <button type="button" className="primary-button" onClick={() => onAction('movement')}>{t('cash.record_movement')}</button>
          <button type="button" className="inventory-secondary" onClick={() => onAction('close')}>{t('cash.reconcile_cash')}</button>
        </> : <button type="button" className="primary-button" onClick={() => onAction('open')}>{t('cash.open_cash')}</button>}
      </div>
    </section>
  )
}

function Movements({ rows, formatMoney, onDetails, onMore, busy, showDate }) {
  useLanguage()
  if (!rows.length) return <p className="commercial-muted">{t('cash.no_recorded_movements_yet')}</p>
  return (
    <>
      <div className="cash-table-scroll">
        <table className="cash-table">
          <thead><tr>{[showDate ? t('cash.date_and_time') : t('cash.time'), t('cash.description'), t('cash.type'), t('common.payment_method'), t('cash.amount')].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.id}>
              <td>{showDate ? timestamp(row.createdAt) : movementTime(row.createdAt)}</td>
              <td>{onDetails
                ? <button type="button" className="cash-detail-link" onClick={() => onDetails(row)}>{conceptNames()[row.concept]}</button>
                : <>{conceptNames()[row.concept]}{row.note && <small>{cashNote(row)}</small>}</>}</td>
              <td>{row.concept === 'internal_transfer' ? (row.direction === 1 ? t('cash.internal_inflow') : t('cash.internal_outflow')) : row.direction === 1 ? t('cash.inflow') : t('cash.outflow')}</td>
              <td>{paymentLabel(row)}</td>
              <td className={row.direction === 1 ? 'cash-positive' : 'cash-negative'}>{formatMoney(row.amount * row.direction)}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {onMore && <button type="button" className="inventory-secondary cash-more" onClick={onMore} disabled={busy}>{t('inventorymovement.view_previous_movements')}</button>}
    </>
  )
}

function SessionDetail({ session, formatMoney, onClose }) {
  useLanguage()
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
      } else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('cash.could_not_load_this_session')) })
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
      } else setError(responseMessage(result))
    } catch {
      setError(message('cash.could_not_load_previous_movements'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={t('cash.session_v1', { v1: session.id })} onClose={onClose}
      subtitle={<p className="inventory-meta">{session.closedAt ? t('cash.closed_v1', { v1: timestamp(session.closedAt) }) : t('cash.opened_v1_open', { v1: timestamp(session.openedAt) })}</p>}>
      <div className="inventory-dialog-body">
        <dl className="commercial-grid commercial-totals">
          <div><dt>{t('cash.opening_cash')}</dt><dd>{formatMoney(session.opening)}</dd></div>
          <div><dt>{t('cash.expected_cash')}</dt><dd>{data || session.closedAt ? formatMoney(data?.session.expected ?? session.expected) : '—'}</dd></div>
          {session.closedAt && <>
            <div><dt>{t('cash.counted_cash')}</dt><dd>{formatMoney(session.counted)}</dd></div>
            <div><dt>{t('cash.discrepancy')}</dt><dd>{formatMoney(session.counted - session.expected)}</dd></div>
          </>}
          {data?.session.totals.filter(row => row.method !== 'cash').map(row => <div key={row.method}>
            <dt>{row.method === 'transfer' ? t('cash.bank_transfers_and_other_virtual_methods') : methodNames()[row.method]}</dt>
            <dd>{formatMoney(row.income - row.expense)}</dd></div>)}
        </dl>
        {session.closingNote && <p>{t('cash.note') + ' '}{session.closingNote}</p>}
        {!data && !error && <p role="status">{t('cash.loading_session_movements')}</p>}
        {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        {data && <Movements rows={data.movements} formatMoney={formatMoney} busy={busy} onMore={hasMore ? more : null} />}
      </div>
      <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={onClose}>{t('common.close')}</button></footer>
    </Modal>
  )
}

const actionLabels = () => ({
  open: [t('cash.open_cash'), t('cash.open_cash'), message('cash.cash_opened')],
  movement: [t('cash.record_movement'), t('cash.save_movement'), message('cash.movement_recorded')],
  close: [t('cash.cash_reconciliation_and_closing'), t('cash.confirm_closing'), message('cash.cash_closed')],
})

function CashPeriod({ period, formatMoney, onDetails, onSession }) {
  useLanguage()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let current = true
    window.mydesk.getCashPeriod(period).then(result => {
      if (!current) return
      if (result.ok) setData(result.data)
      else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('cash.could_not_load_the_period')) })
    return () => { current = false }
  }, [period])

  async function more(sessions) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const cursor = sessions ? { sessionsBefore: data.sessions.at(-1).id } : { before: data.rows.at(-1).id }
      const result = await window.mydesk.getCashPeriod({ ...period, ...cursor })
      if (!result.ok) setError(responseMessage(result))
      else setData(previous => sessions
        ? { ...previous, sessions: [...previous.sessions, ...result.data.sessions], hasMoreSessions: result.data.hasMoreSessions }
        : { ...previous, rows: [...previous.rows, ...result.data.rows], hasMore: result.data.hasMore })
    } catch { setError(message('cash.could_not_load_the_next_page')) }
    finally { setBusy(false) }
  }

  const title = period.from === period.to ? t('cash.daily_cash_register') : t('cash.period_summary')
  return <>
    <section className="commercial-panel">
      <h2>{title}</h2>
      {error && <p role="alert" className="inventory-error">{display(error)}</p>}
      {!data && !error && <p role="status">{t('cash.loading_cash')}</p>}
      {data && <dl className="commercial-grid commercial-totals">
        {[
          [t('cash.collected_sales'), data.flows.sales], [t('cash.subsequent_payments'), data.flows.debtPayments],
          [t('cash.other_income_2'), data.flows.otherIncome], [t('cash.outflows'), data.flows.expenses ? -data.flows.expenses : 0],
        ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{formatMoney(amount)}</dd></div>)}
      </dl>}
    </section>
    {data && <>
      <section className="commercial-panel">
        <h2>{t('cash.movements') + ' '}{period.from === period.to ? t('cash.for_the_day') : t('cash.for_the_period')}</h2>
        <Movements rows={data.rows} formatMoney={formatMoney} busy={busy} onDetails={onDetails} showDate={period.from !== period.to}
          onMore={data.hasMore ? () => more(false) : null} />
      </section>
      <section className="commercial-panel">
        <h2>{t('cash.sessions_in_the_period')}</h2>
        {!data.sessions.length && <p className="commercial-muted">{t('cash.no_sessions_found_for_these_dates')}</p>}
        <ul className="commercial-list">{data.sessions.map(session => <li key={session.id} className="cash-session-row">
          <strong>{t('cash.session')}{session.id}</strong><span>{t('cash.opening_2') + ' '}{timestamp(session.openedAt)}</span>
          <span>{session.closedAt ? t('cash.closed_v1', { v1: timestamp(session.closedAt) }) : t('cash.open')}</span>
          <button type="button" className="inventory-secondary" onClick={() => onSession(session)}>{t('cash.view_session')}{session.id}</button>
        </li>)}</ul>
        {data.hasMoreSessions && <button type="button" className="inventory-secondary" disabled={busy} onClick={() => more(true)}>{t('cash.view_more_sessions')}</button>}
      </section>
    </>}
  </>
}

function CashOperation({ mode, active, available, preferredPayment, formatMoney, onClose, onSaved }) {
  useLanguage()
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
  const [title, button, success] = actionLabels()[mode]

  async function submit(event) {
    event.preventDefault()
    if (busy || methodsUnavailable) return
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const amount = parseDecimal(opening ? data.opening : closing ? data.counted : data.amount, 2)
    if (amount === null || (!opening && !closing && amount === 0)) {
      setError(message('cash.enter_v1_with_up_to_two_decimal_places', { v1: opening ? message('cash.the_opening_cash_amount') : closing ? message('cash.the_counted_cash') : message('cash.an_amount_greater_than_zero') }))
      return
    }
    if (opening && amount > Math.max(0, available.physical)) {
      setError(message('cash.the_opening_cash_exceeds_the_business_s_available_balance'))
      return
    }
    if (!opening && !closing && ['expense', 'withdrawal', 'supplier', 'other_expense'].includes(data.concept)) {
      const method = paymentMethods.find(item => String(item.id) === data.method)?.ledgerMethod
      const limit = method === 'cash' ? Math.min(available.physical, active.expected)
        : method === 'transfer' ? available.virtual : 0
      if (amount > limit) {
        setError(message('cash.the_selected_method_has_insufficient_available_funds_for_the_outflow'))
        return
      }
    }
    if (!opening && (!closing || difference !== 0) && !data.note.trim()) {
      setError(closing ? message('cash.enter_a_note_for_the_cash_discrepancy') : message('cash.enter_the_movement_reason'))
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
      else setError(responseMessage(result))
    } catch {
      setError(message('cash.could_not_complete_the_cash_operation_try_again'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={title} compact={opening} busy={busy} warnOnChanges onClose={onClose}
      subtitle={closing && <p className="inventory-meta">{t('cash.expected_cash_for_reconciliation') + ' '}{formatMoney(active.expected)}</p>}>
      {requestClose => <form onSubmit={submit} aria-busy={busy}>
        <div className="inventory-dialog-body">
          <fieldset className="inventory-fields" disabled={busy}>
            {opening ? <label className="inventory-field inventory-field-wide">{t('cash.opening_cash_ars')}<input name="opening" inputMode="decimal" placeholder="0,00" maxLength={13} required autoFocus />
            </label> : closing ? <>
              <label className="inventory-field">{t('cash.counted_cash_ars')}<input name="counted" inputMode="decimal" value={counted} placeholder="0,00" maxLength={13} required autoFocus
                  onChange={event => setCounted(event.target.value)} />
              </label>
              {difference !== null && <p>{t('cash.discrepancy_2') + ' '}{formatMoney(difference)}</p>}
              <label className="inventory-field inventory-field-wide">{t('cash.note_2')}<textarea name="note" rows={2} maxLength={250} placeholder={t('common.enter_a_note')} required={difference !== null && difference !== 0} />
              </label>
            </> : <>
              <label className="inventory-field">{t('cash.classification')}<select name="concept" autoFocus>{concepts().map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
              </label>
              <label className="inventory-field">{t('cash.payment_method')}{paymentMethods && <select name="method" defaultValue={preferredPayment}>
                  {paymentMethods.filter(method => method.active).map(method => <option key={method.id} value={method.id}>{paymentLabel(method)}</option>)}
                </select>}
                {!paymentMethods && !methodsError && <small>{t('common.loading_payment_methods')}</small>}
              </label>
              <label className="inventory-field">{t('common.amount_ars')}<input name="amount" inputMode="decimal" placeholder="0,00" maxLength={13} required /></label>
              <label className="inventory-field inventory-field-wide">{t('common.reason')}<textarea name="note" placeholder={t('cash.enter_the_movement_reason_2')} maxLength={250} required /></label>
            </>}
          </fieldset>
          {mode === 'movement' && methodsError && <p className="inventory-error" role="alert">{t('common.could_not_load_payment_methods') + ' '}<button
            type="button" className="inventory-quiet" onClick={reloadMethods}>{t('common.try_again')}</button></p>}
          {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        </div>
        <footer className="inventory-dialog-footer">
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{t('common.cancel')}</button>
          <button type="submit" className="primary-button" disabled={busy || methodsUnavailable}>{busy ? t('common.saving') : button}</button>
        </footer>
      </form>}
    </Modal>
  )
}

export default function Cash({ preferredPayment, period, onPeriodChange }) {
  useLanguage()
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
      if (current) setError(message('cash.could_not_refresh_cash'))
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
        else setError(responseMessage(result))
      } else {
        const result = await window.mydesk.listCashSessions(snapshot.sessions.at(-1).id)
        if (result.ok) {
          setSnapshot(previous => ({ ...previous, sessions: [...previous.sessions, ...result.data] }))
          setMoreSessions(result.data.length === 30)
        } else setError(responseMessage(result))
      }
    } catch {
      setError(message('cash.could_not_load_cash_history'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="commercial-layout cash-layout">
      <header className="cash-page-heading">
        <h1><span className="cash-icon" aria-hidden="true"><span className="cash-nav-icon" /></span>{' ' + t('app.cash')}</h1>
        {snapshot && <div className="cash-date">
          <time dateTime={period.from}>{formatDate(new Date(period.from + 'T00:00:00'), 'long')}</time>
          {period.to !== period.from && <>{' ' + t('cash.to') + ' '}<time dateTime={period.to}>{formatDate(new Date(period.to + 'T00:00:00'), 'long')}</time></>}
        </div>}
      </header>
      {notice && <p className="inventory-notice" role="status">{display(notice)}</p>}
      {error && <p className="inventory-error" role="alert">{display(error)} <button type="button" className="inventory-quiet" onClick={refresh}>{t('cash.refresh_results')}</button></p>}
      {!snapshot && !error && <p role="status">{t('cash.loading_cash')}</p>}
      {snapshot && !snapshot.initialized && <>
        <section className="commercial-panel">
          <h2>{t('cash.initial_capital_pending')}</h2>
          <p>{t('cash.set_up_available_funds_to_start_operating_cash')}</p>
          <button type="button" className="primary-button" onClick={() => setCapitalDismissed(false)}>{t('cash.set_up_initial_capital')}</button>
        </section>
        {!capitalDismissed && <CashCapital onClose={() => setCapitalDismissed(true)} onSaved={() => {
          setCapitalDismissed(true)
          setNotice(message('cash.initial_capital_configured'))
          refresh()
        }} />}
      </>}
      {snapshot?.initialized && <>
        <Funds available={snapshot.available} hidden={hidden} formatMoney={formatMoney} onToggle={() => setHidden(previous => !previous)}
          onTransfer={() => setModal({ type: 'transfer' })} />
        <div className="commercial-panel commercial-actions">
          <DateFilter period={period} onChange={onPeriodChange} />
          {snapshot.capital && <button type="button" className="inventory-secondary" onClick={() => setModal({ type: 'capital' })}>{t('cash.view_initial_capital')}</button>}
        </div>
        {!showToday && <CashPeriod key={`${period.from}:${period.to}`} period={period} formatMoney={formatMoney}
          onDetails={row => setModal({ type: 'movement', row })} onSession={session => setModal({ type: 'session', session })} />}
        {showToday && <>
        <DaySummary session={snapshot.day.session} open={Boolean(snapshot.active)} formatMoney={formatMoney}
          onAction={mode => setModal({ type: 'operation', mode })} />
        <section className="commercial-panel">
          <h2>{t('cash.daily_movements')}</h2>
          <Movements rows={snapshot.day.rows} formatMoney={formatMoney} busy={busy}
            onMore={snapshot.day.hasMore ? () => more('movements') : null} onDetails={row => setModal({ type: 'movement', row })} />
        </section>
        <section className="commercial-panel" aria-label={t('cash.cash_history')}>
          <h2>{t('cash.previous_sessions')}</h2>
          {snapshot.sessions.length === 0 && <p className="commercial-muted">{t('cash.no_recorded_closings_yet')}</p>}
          <ul className="commercial-list">
            {snapshot.sessions.map(session => <li key={session.id} className="cash-session-row">
              <strong>{t('cash.session')}{session.id}</strong><span>{timestamp(session.closedAt)}</span>
              <button type="button" className="inventory-secondary" onClick={() => setModal({ type: 'session', session })}>{t('cash.view_session')}{session.id}</button>
            </li>)}
          </ul>
          {moreSessions && snapshot.sessions.length >= 30 && <button type="button" className="inventory-secondary cash-more"
            disabled={busy} onClick={() => more('sessions')}>{t('cash.view_previous_sessions')}</button>}
        </section>
        </>}
      </>}
      {modal?.type === 'capital' && <Modal title={t('cashcapital.initial_capital')} compact onClose={() => setModal(null)}
        subtitle={<p className="inventory-meta">{timestamp(snapshot.capital.createdAt)}</p>}>
        <div className="inventory-dialog-body">
          <p>{t('cash.virtual_funds') + ' '}{formatMoney(snapshot.capital.virtual)}</p>
          <p>{t('cash.cash_on_hand') + ' '}{formatMoney(snapshot.capital.physical)}</p>
          <p><strong>{t('cash.total') + ' '}{formatMoney(snapshot.capital.virtual + snapshot.capital.physical)}</strong></p>
        </div>
        <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={() => setModal(null)}>{t('common.close')}</button></footer>
      </Modal>}
      {modal?.type === 'operation' && <CashOperation mode={modal.mode} active={snapshot.active} available={snapshot.available} preferredPayment={preferredPayment}
        formatMoney={formatMoney} onClose={() => setModal(null)} onSaved={message => {
          setModal(null)
          setNotice(message)
          refresh()
        }} />}
      {modal?.type === 'transfer' && <CashTransfer snapshot={snapshot} formatMoney={formatMoney} onClose={() => setModal(null)} onSaved={() => {
        setModal(null); setNotice(message('cash.internal_transfer_recorded')); refresh()
      }} />}
      {modal?.type === 'movement' && <Modal title={conceptNames()[modal.row.concept]} compact onClose={() => setModal(null)}
        subtitle={<p className="inventory-meta">{timestamp(modal.row.createdAt)}</p>}>
        <div className="inventory-dialog-body">
          <p>{paymentLabel(modal.row)} · {formatMoney(modal.row.amount * modal.row.direction)}</p>
          {modal.row.note && <p>{cashNote(modal.row)}</p>}
        </div>
        <footer className="inventory-dialog-footer"><button type="button" className="inventory-secondary" onClick={() => setModal(null)}>{t('common.close')}</button></footer>
      </Modal>}
      {modal?.type === 'session' && <SessionDetail session={modal.session} formatMoney={formatMoney} onClose={() => setModal(null)} />}
    </div>
  )
}
