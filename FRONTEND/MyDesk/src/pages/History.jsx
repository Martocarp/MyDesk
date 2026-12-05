import { useEffect, useState } from 'react'
import SaleHistory from '../components/SaleHistory.jsx'
import SalePayments from '../components/SalePayments.jsx'
import PurchaseList from '../components/PurchaseList.jsx'
import TransferHistory from '../components/TransferHistory.jsx'
import { money } from '../utils/commercial.js'
import '../styles/Commercial.css'
import '../styles/Purchases.css'

export default function History({ saleId, preferredPayment, businessName, period, onPeriodChange }) {
  const [cash, setCash] = useState(null)
  const [cashError, setCashError] = useState(false)
  const [debt, setDebt] = useState(null)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState(saleId ? `Venta #${saleId} registrada.` : '')
  const [view, setView] = useState('sales')

  useEffect(() => {
    let current = true
    window.mydesk.getCash().then(data => {
      if (current) setCash(data)
    }).catch(() => {
      if (current) setCashError(true)
    })
    return () => { current = false }
  }, [])

  const cashOpen = Boolean(cash?.active)

  return (
    <div className="commercial-layout">
      <h1>Historial</h1>
      {notice && <p role="status" className="inventory-notice">{notice}</p>}
      {cashError && <p role="alert" className="inventory-error">No se pudo consultar el estado de Caja.</p>}
      <nav className="commercial-actions commercial-tabs" aria-label="Vistas de Historial">
        {[['sales', 'Ventas'], ['purchases', 'Compras'], ['transfers', 'Traslados internos']].map(([id, label]) => <button key={id} type="button"
          aria-pressed={view === id} className={view === id ? 'primary-button' : 'inventory-secondary'} onClick={() => setView(id)}>{label}</button>)}
      </nav>
      {view === 'sales' && <SaleHistory version={version} saleId={saleId} cashOpen={cashOpen} onPayment={setDebt} businessName={businessName}
        period={period} onPeriodChange={onPeriodChange} />}
      {view === 'purchases' && <div className="history-purchases"><PurchaseList period={period} onPeriodChange={onPeriodChange} /></div>}
      {view === 'transfers' && <TransferHistory period={period} onPeriodChange={onPeriodChange} />}
      {debt && <SalePayments debt={debt} cashOpen={cashOpen} preferredPayment={preferredPayment}
        onClose={() => setDebt(null)} onSubmit={result => {
          setDebt(null)
          setNotice(`Cobro registrado. Saldo ${money(result.balance)}.`)
          setVersion(previous => previous + 1)
        }} />}
    </div>
  )
}
