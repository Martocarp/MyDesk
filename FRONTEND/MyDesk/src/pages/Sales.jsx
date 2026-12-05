import { useEffect, useRef, useState } from 'react'
import SaleHistory from '../components/SaleHistory.jsx'
import SalePayments from '../components/SalePayments.jsx'
import ComboContents from '../components/ComboContents.jsx'
import { decimalInput, money, quantity } from '../utils/commercial.js'
import { parseDecimal } from '../validators/form-values.js'
import '../styles/Commercial.css'

const withLines = draft => ({ ...draft, lines: draft.lines ?? [] })

function ProductName({ item }) {
  const variant = [item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
  return <>{item.name}{item.isCombo && <small className="sale-accent">COMBO</small>}{variant && ` · ${variant}`}{item.brand && <> - <span className="product-brand">{item.brand}</span></>}</>
}

function Discount({ draft, onChange, onSave }) {
  const mode = draft.discountMode ?? 'none'
  return <fieldset className="ticket-discount">
    <legend>Descuento</legend>
    <label className="inventory-field">Tipo
      <select value={mode} onChange={event => {
        const discountMode = event.target.value
        if (discountMode === 'none') onSave({ discountMode, discount: '' })
        else if (mode === 'none') onChange({ discountMode, discount: '' })
        else onSave({ discountMode })
      }}>
        <option value="none">Sin descuento</option><option value="percent">Porcentaje</option><option value="fixed">Importe fijo</option>
      </select>
    </label>
    {mode !== 'none' && <label className="inventory-field">{mode === 'percent' ? 'Porcentaje' : 'Importe (ARS)'}
      <input inputMode="decimal" maxLength={13} value={draft.discount ?? ''} placeholder="0,00"
        onChange={event => onChange({ discount: event.target.value })} onBlur={() => onSave({})} />
    </label>}
  </fieldset>
}

export default function Sales({ preferredPayment, onSaleConfirmed, businessName }) {
  const [snapshot, setSnapshot] = useState(null)
  const [draft, setDraft] = useState(() => withLines({}))
  const [query, setQuery] = useState('')
  const [catalog, setCatalog] = useState({ items: [], next: null })
  const [cursor, setCursor] = useState(null)
  const [catalogBusy, setCatalogBusy] = useState(true)
  const [page, setPage] = useState('sale')
  const [checkout, setCheckout] = useState(null)
  const [debt, setDebt] = useState(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const revision = useRef(null)
  const summary = useRef(null)
  const pendingSaves = useRef(Promise.resolve())

  useEffect(() => {
    let current = true
    window.mydesk.getRegister({ compact: true }).then(data => {
      if (!current) return
      revision.current = data.draft.revision
      setDraft(withLines(data.draft))
      setSnapshot(data)
    }).catch(() => { if (current) setError('No se pudieron cargar las ventas.') })
    return () => { current = false }
  }, [attempt])

  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      try {
        const result = await window.mydesk.listSaleCatalog({ query, ...cursor })
        if (!result.ok) throw new Error(result.message)
        if (current) setCatalog(result.data)
      } catch {
        if (current) setError('No se pudieron consultar los productos disponibles.')
      } finally {
        if (current) setCatalogBusy(false)
      }
    }, query ? 100 : 0)
    return () => { current = false; clearTimeout(timer) }
  }, [query, cursor, attempt, version, snapshot?.draft.revision])

  useEffect(() => {
    if (checkout) summary.current?.scrollIntoView({ block: 'start' })
  }, [checkout])

  const priced = new Map((snapshot?.totals?.lines ?? []).map(item => [item.id, item]))
  const byId = new Map([...catalog.items.map(item => [item.id, item]), ...priced])
  const blocked = draft.lines.some(line => !byId.has(line.itemId))

  function persist(next) {
    setError('')
    const request = pendingSaves.current.then(async () => {
      try {
        const result = await window.mydesk.saveCart({ ...next, revision: revision.current })
        if (!result.ok) { setError(result.message); return null }
        setError('')
        revision.current = result.data.draft.revision
        setSnapshot(previous => ({ ...previous, ...result.data }))
        return result.data
      } catch {
        setError('No se pudo guardar el carrito.')
        return null
      }
    })
    pendingSaves.current = request
    return request
  }

  function edit(changes, save = false) {
    const next = { ...draft, ...changes }
    setDraft(next)
    if (save) persist(next)
  }

  function setQuantity(id, value, save) {
    edit({ lines: draft.lines.map(line => line.itemId === id ? { ...line, quantity: value } : line) }, save)
  }

  function stepQuantity(item, delta) {
    const existing = draft.lines.find(line => line.itemId === item.id)
    const step = item.fractional && item.stock < 1000 ? item.stock : 1000
    const current = parseDecimal(existing?.quantity, 3) ?? 0
    const next = decimalInput(Math.max(step, current + delta * step) / 1000)
    if (existing) setQuantity(item.id, next, true)
    else edit({ lines: [...draft.lines, { itemId: item.id, quantity: next }] }, true)
  }

  async function prepareCheckout() {
    if (busy || blocked || !snapshot.cashInitialized || !draft.lines.length) return
    setBusy(true)
    const result = await persist(draft)
    if (result?.totals && !result.stockWarning) setCheckout({ revision: result.draft.revision, total: result.totals.total })
    setBusy(false)
  }

  async function go(target) {
    if (checkout || busy || debt) return
    await pendingSaves.current
    setError('')
    setNotice('')
    setPage(target)
  }

  return (
    <div className="commercial-layout ticket-layout">
      <h1>Ventas</h1>
      {notice && <p role="status" className="inventory-notice">{notice}</p>}
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!snapshot && (error ? <button type="button" className="inventory-secondary" onClick={() => {
        setError(''); setAttempt(previous => previous + 1)
      }}>Volver a intentar</button> : <p role="status">Cargando ventas…</p>)}
      {snapshot && <>
        <nav className="commercial-actions commercial-tabs" aria-label="Vistas de ventas">
          {[['sale', 'Nueva venta'], ['debts', 'Deudores']].map(([id, label]) => <button key={id} type="button"
            aria-current={page === id ? 'page' : undefined} disabled={busy || Boolean(checkout)}
            className={page === id ? 'primary-button' : 'inventory-secondary'} onClick={() => go(id)}>{label}</button>)}
        </nav>
        {page === 'sale' && <>
          {snapshot.warning && <p role="alert" className="inventory-error">{snapshot.warning}</p>}
          <div className="ticket-grid">
            <section className="commercial-panel ticket-items">
              <label className="inventory-field">Buscar producto
                <input type="search" value={query} maxLength={120} onChange={event => {
                  setQuery(event.target.value); setCursor(null); setCatalogBusy(true)
                }} placeholder="Nombre, marca o código" />
              </label>
              <ul className="commercial-list ticket-catalog" aria-label="Productos disponibles" aria-busy={catalogBusy}>
                {!catalogBusy && catalog.items.map(item => <li key={item.id} className="commercial-line">
                  <div><strong><ProductName item={item} /></strong>
                    <small>{item.isCombo ? `Disponibles ${item.available}` : `Stock ${quantity(item.stock)}`}</small>
                    {item.reason && <small>{item.reason}</small>}
                  </div>
                  <strong className="transaction-amount">{money(item.price)}</strong>
                  <button type="button" className="inventory-secondary" disabled={Boolean(checkout) || busy || !item.stock}
                    onClick={() => stepQuantity(item, 1)}>Agregar</button>
                </li>)}
              </ul>
              {!catalog.items.length && !catalogBusy && <p className="commercial-muted">No hay productos para mostrar.</p>}
              {(cursor || catalog.next) && <div className="commercial-actions">
                {cursor && <button type="button" className="inventory-secondary" disabled={catalogBusy} onClick={() => {
                  setCursor(null); setCatalogBusy(true)
                }}>Primera página</button>}
                {catalog.next && <button type="button" className="inventory-secondary" disabled={catalogBusy} onClick={() => {
                  setCursor(catalog.next); setCatalogBusy(true)
                }}>Siguiente página</button>}
              </div>}
              <h2>Carrito ({draft.lines.length})</h2>
              {!draft.lines.length && <p className="commercial-muted">Agregá productos para comenzar.</p>}
              <ul className="commercial-list ticket-cart">
                {draft.lines.map(line => {
                  const item = byId.get(line.itemId)
                  const subtotal = priced.get(line.itemId)?.subtotal
                  return <li key={line.itemId} className="ticket-cart-row">
                    <div><strong>{item ? <ProductName item={item} /> : 'Producto no disponible'}</strong>
                      {item ? <small>{money(item.price)} por unidad</small> : <small>Quitalo del carrito para continuar.</small>}
                      {item?.isCombo && <ComboContents components={item.components} />}</div>
                    <div className="ticket-quantity">
                      <button type="button" className="inventory-quiet" aria-label="Disminuir cantidad" disabled={!item || Boolean(checkout) || busy}
                        onClick={() => stepQuantity(item, -1)}>−</button>
                      <input aria-label={item ? `Cantidad de ${item.name}` : 'Cantidad'} inputMode="decimal" maxLength={14} placeholder="Ingresá la cantidad"
                        value={line.quantity} disabled={!item || Boolean(checkout) || busy}
                        onChange={event => setQuantity(line.itemId, event.target.value, false)} onBlur={() => persist(draft)} />
                      <button type="button" className="inventory-quiet" aria-label="Aumentar cantidad" disabled={!item || Boolean(checkout) || busy}
                        onClick={() => stepQuantity(item, 1)}>+</button>
                    </div>
                    <strong className="transaction-amount">{subtotal === undefined ? '—' : money(subtotal)}</strong>
                    <button type="button" className="inventory-quiet inventory-remove" disabled={Boolean(checkout) || busy} onClick={() => edit({
                      lines: draft.lines.filter(row => row.itemId !== line.itemId),
                      ...(draft.lines.length === 1 ? { discountMode: 'none' } : {}),
                    }, true)}>Quitar</button>
                  </li>
                })}
              </ul>
            </section>
            <aside ref={summary} className={`commercial-panel ticket-summary${checkout ? ' ticket-summary--checkout' : ''}`}>
              <h2>Resumen de venta</h2>
              <dl className="ticket-summary-values">
                <div><dt>Subtotal</dt><dd>{money(snapshot.totals?.subtotal ?? 0)}</dd></div>
                <div><dt>Descuento</dt><dd>{money(snapshot.totals?.discount ?? 0)}</dd></div>
                <div><dt>Importe base</dt><dd className="sale-accent">{money(snapshot.totals?.total ?? 0)}</dd></div>
              </dl>
              {checkout ? <SalePayments checkout={checkout} cashOpen={snapshot.cashOpen} sessionId={snapshot.sessionId} preferredPayment={preferredPayment} inline
                onClose={() => setCheckout(null)} onSubmit={result => onSaleConfirmed(result.sale.id)} /> : <>
                <Discount draft={draft} onChange={changes => edit(changes)} onSave={changes => edit(changes, true)} />
                <details className="sale-extras">
                  <summary>Observaciones{draft.note && ' · Agregadas'}</summary>
                  <label className="inventory-field">Nota opcional<textarea rows={2} maxLength={1000} value={draft.note ?? ''} placeholder="Escribí una observación"
                    onChange={event => edit({ note: event.target.value })} onBlur={() => persist(draft)} /></label>
                </details>
                <p className="commercial-muted">{!snapshot.cashInitialized ? 'Configurá el capital inicial desde Caja para confirmar ventas.'
                  : snapshot.cashOpen ? 'Elegí las formas de pago para calcular el recargo y el total a cobrar.' : 'Caja cerrada · venta a cuenta disponible.'}</p>
                <button type="button" className="primary-button" disabled={busy || blocked || !snapshot.cashInitialized || !draft.lines.length} onClick={prepareCheckout}>Continuar a confirmar</button>
              </>}
            </aside>
          </div>
        </>}
        {page === 'debts' && <SaleHistory version={version} debtOnly cashOpen={snapshot.cashOpen} onPayment={setDebt} businessName={businessName} />}
        {debt && <SalePayments debt={debt} cashOpen={snapshot.cashOpen} sessionId={snapshot.sessionId} preferredPayment={preferredPayment}
          onClose={() => setDebt(null)} onSubmit={result => {
            setDebt(null)
            setNotice(`Cobro registrado. Saldo ${money(result.balance)}.`)
            setVersion(previous => previous + 1)
          }} />}
      </>}
    </div>
  )
}
