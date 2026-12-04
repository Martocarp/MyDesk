import { useEffect, useState } from 'react'
import SaleHistory from '../components/SaleHistory.jsx'
import SalePayments from '../components/SalePayments.jsx'
import { money } from '../utils/commercial.js'
import '../styles/Commercial.css'

export default function History({ saleId, preferredPayment, businessName, period, onPeriodChange }) {
  const [cash, setCash] = useState(null)
  const [cashError, setCashError] = useState(false)
  const [debt, setDebt] = useState(null)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState(saleId ? `Venta #${saleId} registrada.` : '')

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
      <SaleHistory version={version} saleId={saleId} cashOpen={cashOpen} onPayment={setDebt} businessName={businessName}
        period={period} onPeriodChange={onPeriodChange} />
      {debt && <SalePayments debt={debt} cashOpen={cashOpen} preferredPayment={preferredPayment}
        onClose={() => setDebt(null)} onSubmit={result => {
          setDebt(null)
          setNotice(`Cobro registrado. Saldo ${money(result.balance)}.`)
          setVersion(previous => previous + 1)
        }} />}
    </div>
  )
}
