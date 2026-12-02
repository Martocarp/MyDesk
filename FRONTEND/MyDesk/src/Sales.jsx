import { useEffect, useRef, useState } from 'react'
import SaleHistory from './SaleHistory.jsx'
import SalePayments from './SalePayments.jsx'
import { decimalInput, money, quantity } from './commercial.js'
import './Commercial.css'

const number = (value) => Number(String(value).replace(',', '.'))
const normalize = (value) => value?.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
const variantName = (item) => [item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
const itemName = (item) => [item.name, variantName(item)].filter(Boolean).join(' · ')

function totalsOf(draft, byId) {
  const subtotal = draft.lines.reduce((sum, line) => {
    const item = byId.get(line.itemId)
    const units = Math.round(number(line.quantity) * 1000)
    if (!item || !Number.isSafeInteger(units)) return sum
    return sum + Number((BigInt(units) * BigInt(item.price) + 500n) / 1000n)
  }, 0)
  function adjustment(type) {
    const rate = number(draft[type] ?? '')
    if (!Number.isFinite(rate)) return 0
    if (draft[type + 'Mode'] === 'percent') return Math.round(rate * subtotal / 100)
    if (draft[type + 'Mode'] === 'fixed') return Math.round(rate * 100)
    return 0
  }
  const discount = adjustment('discount')
  const surcharge = adjustment('surcharge')
  return { subtotal, discount, surcharge, total: subtotal - discount + surcharge }
}

function Adjustment({ type, label, draft, update }) {
  const mode = draft[type + 'Mode'] ?? 'none'
  return (
    <div className="cart-adjustment">
      <label className="inventory-check">
        <input type="checkbox" checked={mode !== 'none'}
          onChange={event => update({ [type + 'Mode']: event.target.checked ? 'percent' : 'none', [type]: draft[type] ?? '0' })} />
        Aplicar {label}
      </label>
      {mode !== 'none' && (
        <div className="commercial-grid">
          <label className="inventory-field">
            Tipo de {label}
            <select value={mode} onChange={event => update({ [type + 'Mode']: event.target.value })}>
              <option value="percent">Porcentaje</option><option value="fixed">Importe fijo</option>
            </select>
          </label>
          <label className="inventory-field">
            {mode === 'percent' ? 'Porcentaje' : 'Importe (ARS)'}
            <input inputMode="decimal" value={draft[type] ?? '0'} maxLength={13}
              onChange={event => update({ [type]: event.target.value })} required />
          </label>
        </div>
      )}
    </div>
  )
}

function CartView({ saved, byId, busy, onSave, onPay, onBrowse }) {
  const [draft, setDraft] = useState(() => ({ ...saved, lines: saved.lines ?? [] }))
  const totals = totalsOf(draft, byId)
  function update(changes) {
    const next = { ...draft, ...changes }
    setDraft(next)
    onSave(next, undefined, true)
  }
  function persist(next, checkout = false) {
    onSave(next, checkout ? onPay : undefined).then(result => {
      if (result) setDraft({ ...result.draft, lines: result.draft.lines ?? [] })
    })
  }

  return (
    <section className="commercial-panel">
      <h2>Carrito</h2>
      {draft.lines.length === 0 && <p>Agregá productos del catálogo para empezar una venta.</p>}
      <form className="commercial-form" onSubmit={event => {
        event.preventDefault()
        persist(draft, event.nativeEvent.submitter?.value === 'checkout')
      }}>
        {draft.lines.length > 0 && (
          <>
            <ul className="commercial-list">
              {draft.lines.map(line => {
                const item = byId.get(line.itemId)
                return (
                  <li key={line.itemId} className="cart-line">
                    <div><strong>{item ? itemName(item) : 'Producto no disponible'}</strong>
                      <p className="commercial-muted">{item ? `SKU ${item.sku} · ${money(item.price)}` : 'Quitalo del carrito para continuar.'}</p>
                    </div>
                    <label className="inventory-field">Cantidad
                      <input inputMode="decimal" value={line.quantity} maxLength={14} required
                        onChange={event => update({ lines: draft.lines.map(row =>
                          row.itemId === line.itemId ? { ...row, quantity: event.target.value } : row) })} />
                    </label>
                    <button type="button" className="inventory-quiet" disabled={busy}
                      onClick={() => persist({ ...draft, lines: draft.lines.filter(row => row.itemId !== line.itemId),
                        ...(draft.lines.length === 1 ? { discountMode: 'none', surchargeMode: 'none' } : {}) })}>Quitar</button>
                  </li>
                )
              })}
            </ul>
            <div className="commercial-grid">
              <Adjustment type="discount" label="descuento" draft={draft} update={update} />
              <Adjustment type="surcharge" label="recargo" draft={draft} update={update} />
            </div>
            <label className="inventory-field">Nota (opcional)
              <textarea rows={2} maxLength={1000} value={draft.note ?? ''} onChange={event => update({ note: event.target.value })} />
            </label>
            <dl className="commercial-grid commercial-totals">
              <div><dt>Subtotal</dt><dd>{money(totals.subtotal)}</dd></div>
              <div><dt>Descuento</dt><dd>{money(totals.discount)}</dd></div>
              <div><dt>Recargo</dt><dd>{money(totals.surcharge)}</dd></div>
              <div><dt>Total</dt><dd>{money(totals.total)}</dd></div>
            </dl>
          </>
        )}
        <div className="commercial-actions">
          <button type="button" className="inventory-secondary" onClick={onBrowse}>Volver al catálogo</button>
          {draft.lines.length > 0 && (
            <>
              <button type="submit" value="save" className="inventory-secondary" disabled={busy}>Guardar carrito</button>
              <button type="submit" value="checkout" className="primary-button" disabled={busy}>Continuar a confirmar</button>
            </>
          )}
        </div>
      </form>
    </section>
  )
}

export default function Sales({ preferredPayment }) {
  const [snapshot, setSnapshot] = useState(null)
  const currentDraft = useRef(null)
  const pendingSaves = useRef(Promise.resolve())
  const [page, setPage] = useState('catalog')
  const [query, setQuery] = useState('')
  const [payment, setPayment] = useState(null)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    window.mydesk.getRegister().then(data => {
      if (current) {
        currentDraft.current = data.draft
        setSnapshot(data)
      }
    }).catch(() => {
      if (current) setError('No se pudieron cargar las ventas.')
    })
    return () => { current = false }
  }, [attempt])

  const term = normalize(query.trim())
  const catalog = snapshot?.catalog ?? []
  const byId = new Map([...catalog, ...(snapshot?.totals?.lines ?? [])].map(item => [item.id, item]))
  const filtered = catalog.filter(item => !term || [item.name, item.sku, item.barcode, item.valueOne, item.valueTwo]
    .some(value => normalize(value)?.includes(term)))

  function saveCart(draft, next, silent = false) {
    if (!silent && busy) return Promise.resolve(null)
    if (!silent) {
      setBusy(true)
      setError('')
      setNotice('')
    }
    const request = pendingSaves.current.then(async () => {
      try {
        const current = currentDraft.current
        const updated = typeof draft === 'function' ? draft(current) : draft
        const result = await window.mydesk.saveCart({ ...updated, revision: current.revision })
        if (!result.ok) {
          if (!silent) setError(result.message)
          return null
        }
        currentDraft.current = result.data.draft
        setSnapshot(previous => ({ ...previous, ...result.data }))
        if (next) next(result.data)
        else if (!silent) setNotice('Carrito guardado.')
        return result.data
      } catch {
        if (!silent) setError('No se pudo guardar el carrito.')
        return null
      } finally {
        if (!silent) setBusy(false)
      }
    })
    pendingSaves.current = request
    return request
  }

  function add(item) {
    saveCart(draft => {
      const lines = draft.lines ?? []
      const found = lines.some(line => line.itemId === item.id)
      const step = item.fractional && item.stock < 1000 ? item.stock / 1000 : 1
      const next = found ? lines.map(line => line.itemId === item.id
        ? { ...line, quantity: decimalInput(Math.round((number(line.quantity) + step) * 1000) / 1000) } : line)
        : [...lines, { itemId: item.id, quantity: decimalInput(step) }]
      return { ...draft, lines: next }
    })
  }

  async function go(target) {
    await pendingSaves.current
    setError('')
    setNotice('')
    setPage(target)
  }

  function confirmed(result) {
    setPayment(null)
    setHistoryVersion(previous => previous + 1)
    if (result.sale) {
      currentDraft.current = result.draft
      setSnapshot(previous => ({ ...previous, draft: result.draft, totals: result.totals, warning: result.warning }))
      setAttempt(previous => previous + 1)
      setPage('history')
      setNotice(`Venta #${result.sale.id} registrada.`)
    } else setNotice(`Cobro registrado. Saldo ${money(result.balance)}.`)
  }

  return (
    <div className="commercial-layout">
      <h1>Ventas y deudores</h1>
      {notice && <p role="status" className="inventory-notice">{notice}</p>}
      {error && <p role="alert" className="inventory-error">{error}</p>}
      {!snapshot && (error
        ? <button type="button" className="inventory-secondary" onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</button>
        : <p role="status">Cargando ventas…</p>)}
      {snapshot && (
        <>
          <nav className="commercial-actions commercial-tabs" aria-label="Vistas de ventas">
            {[['catalog', 'Catálogo'], ['cart', `Carrito (${snapshot.draft.lines?.length ?? 0})`],
              ['history', 'Historial'], ['debts', 'Deudores']].map(([id, label]) => (
              <button key={id} type="button" className={page === id ? 'primary-button' : 'inventory-secondary'}
                aria-current={page === id ? 'page' : undefined} disabled={busy} onClick={() => go(id)}>{label}</button>
            ))}
          </nav>
          {snapshot.warning && <p role="alert" className="inventory-error">{snapshot.warning}</p>}
          {page === 'catalog' && (
            <section className="commercial-panel">
              <h2>Productos disponibles</h2>
              <label className="inventory-field">Buscar producto
                <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Nombre, SKU o código de barras" />
              </label>
              {filtered.length === 0 && <p>{catalog.length ? 'No encontramos productos para esta búsqueda.' : 'Todavía no hay productos activos en Inventario.'}</p>}
              <ul className="commercial-list">
                {filtered.map(item => (
                  <li key={item.id} className="commercial-line">
                    <div><strong>{itemName(item)}</strong><p className="commercial-muted">SKU {item.sku} · Stock {quantity(item.stock)}</p></div>
                    <strong>{money(item.price)}</strong>
                    <button type="button" className="inventory-secondary" disabled={busy || item.stock === 0} onClick={() => add(item)}>Agregar</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {page === 'cart' && <CartView saved={snapshot.draft} byId={byId} onSave={saveCart} busy={busy} onBrowse={() => go('catalog')}
            onPay={result => setPayment({ checkout: { revision: result.draft.revision, total: result.totals.total } })} />}
          {(page === 'history' || page === 'debts') && <SaleHistory key={`${page}-${historyVersion}`} debtOnly={page === 'debts'}
            cashOpen={snapshot.cashOpen} onPayment={debt => setPayment({ debt })} />}
          {payment && <SalePayments {...payment} cashOpen={snapshot.cashOpen} preferredPayment={preferredPayment}
            onSubmit={confirmed} onClose={() => setPayment(null)} />}
        </>
      )}
    </div>
  )
}
