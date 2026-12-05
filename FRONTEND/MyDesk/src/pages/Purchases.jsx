import { useEffect, useState } from 'react'
import PurchaseAction from '../components/PurchaseAction.jsx'
import PurchaseDetail from '../components/PurchaseDetail.jsx'
import PurchaseEditor from '../components/PurchaseEditor.jsx'
import PurchaseList from '../components/PurchaseList.jsx'
import SupplierDirectory from '../components/SupplierDirectory.jsx'
import '../styles/Commercial.css'
import '../styles/Purchases.css'

export default function Purchases() {
  const [tab, setTab] = useState('orders')
  const [options, setOptions] = useState(null)
  const [version, setVersion] = useState(0)
  const [supplier, setSupplier] = useState(null)
  const [editor, setEditor] = useState(null)
  const [detail, setDetail] = useState(null)
  const [action, setAction] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let current = true
    window.mydesk.getPurchaseOptions().then(data => { if (current) setOptions(data) })
      .catch(() => { if (current) setError('No se pudieron cargar los proveedores y productos.') })
    return () => { current = false }
  }, [version])

  function refresh() {
    setError('')
    setVersion(previous => previous + 1)
  }

  function saved(order) {
    setAction(null)
    setEditor(null)
    setNotice(`Pedido #${order.id} actualizado.`)
    setDetail(order.id)
    refresh()
  }

  async function command(kind, id) {
    setError('')
    try {
      const result = await window.mydesk.getPurchase({ id })
      if (result.ok) { setDetail(id); setAction({ kind, order: result.data }) }
      else setError(result.message)
    } catch { setError('No se pudo abrir el pedido.') }
  }

  if (editor) return <div className="commercial-layout purchase-layout"><PurchaseEditor options={options} order={editor.order}
    onSaved={saved} onClose={() => setEditor(null)} /></div>

  return <div className="commercial-layout purchase-layout">
    <header className="inventory-header"><h1>Compras</h1>
      {tab === 'orders' && <button type="button" className="primary-button" disabled={!options} onClick={() => setEditor({})}>Nuevo pedido</button>}</header>
    <nav className="commercial-actions commercial-tabs" aria-label="Vistas de Compras">
      {[['orders', 'Pedidos'], ['suppliers', 'Proveedores']].map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id}
        className={tab === id ? 'primary-button' : 'inventory-secondary'} onClick={() => { setTab(id); setSupplier(null); setNotice('') }}>{label}</button>)}
    </nav>
    {notice && <p role="status" className="inventory-notice">{notice}</p>}
    {error && <p role="alert" className="inventory-error">{error} <button type="button" className="inventory-quiet" onClick={refresh}>Reintentar</button></p>}
    {tab === 'suppliers' && (options ? <SupplierDirectory suppliers={options.suppliers} onRefresh={refresh}
      onHistory={row => { setSupplier(row); setTab('orders') }} /> : !error && <p role="status">Cargando proveedores…</p>)}
    {tab === 'orders' && <>
      {supplier && <div className="commercial-actions"><strong>Pedidos de {supplier.name}</strong>
        <button type="button" className="inventory-quiet" onClick={() => setSupplier(null)}>Ver todos</button></div>}
      <PurchaseList key={supplier?.id ?? 'all'} version={version} supplierId={supplier?.id}
        onSelect={setDetail} onCommand={command} />
    </>}
    {detail && !action && <PurchaseDetail id={detail} key={detail} onClose={() => setDetail(null)} onAction={setAction}
      onEdit={options ? order => { setDetail(null); setEditor({ order }) } : undefined} />}
    {action && <PurchaseAction action={action} onClose={() => setAction(null)} onSaved={saved} />}
  </div>
}
