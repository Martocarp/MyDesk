import { lazy, Suspense, useEffect, useState } from 'react'
import AccessScreen from './pages/AccessScreen.jsx'
import RecoveryScreen from './pages/RecoveryScreen.jsx'
import Inventory from './pages/Inventory.jsx'
import InventoryNewProduct from './pages/InventoryNewProduct.jsx'
import Settings from './pages/Settings.jsx'
import Cash from './pages/Cash.jsx'
import Sales from './pages/Sales.jsx'
import Purchases from './pages/Purchases.jsx'
import History from './pages/History.jsx'
import { presetPeriod } from './utils/date-period.js'
import './styles/App.css'

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'))

async function loadAccess() {
  if (!window.mydesk) return { view: 'desktop-required' }

  const { view } = await window.mydesk.getAccessState()
  if (view !== 'home') return { view }
  return { view, business: await window.mydesk.getBusiness() }
}

function Workspace({ business, onUpdateBusiness, onSignOut }) {
  const [page, setPage] = useState('home')
  const [newProductCategory, setNewProductCategory] = useState(null)
  const [historySale, setHistorySale] = useState(null)
  const [periods, setPeriods] = useState(() => ({
    home: presetPeriod('month'), history: presetPeriod('month'), cash: presetPeriod('today'),
  }))

  function setPeriod(page, period) {
    setPeriods(previous => ({ ...previous, [page]: period }))
  }

  function openNewProduct(categoryId = null) {
    setNewProductCategory(categoryId)
    setPage('new-product')
  }

  function openHistory(saleId = null) {
    setHistorySale(saleId)
    setPage('history')
  }

  return (
    <div className="workspace" data-theme={business.theme}>
      <aside className="dock">
        <span className="brand">MyDesk</span>
        <nav aria-label="Navegación principal">
          <button type="button" className="dock-item" aria-current={page === 'home' ? 'page' : undefined}
            onClick={() => setPage('home')}>
            <span className="home-icon" aria-hidden="true" />
            Inicio
          </button>
          <button type="button" className="dock-item" aria-current={page === 'inventory' ? 'page' : undefined}
            onClick={() => setPage('inventory')}>
            <span className="inventory-icon" aria-hidden="true" />
            Inventario
          </button>
          <button type="button" className="dock-item" aria-current={page === 'cash' ? 'page' : undefined}
            onClick={() => setPage('cash')}>
            <span className="settings-icon" aria-hidden="true">$</span>
            Caja
          </button>
          <button type="button" className="dock-item" aria-current={page === 'sales' ? 'page' : undefined}
            onClick={() => setPage('sales')}>
            <span className="sales-icon" aria-hidden="true" />
            Ventas
          </button>
          <button type="button" className="dock-item" aria-current={page === 'purchases' ? 'page' : undefined} onClick={() => setPage('purchases')}>
            <span className="settings-icon" aria-hidden="true">⇣</span>
            Compras
          </button>
          <button type="button" className="dock-item" aria-current={page === 'history' ? 'page' : undefined}
            onClick={() => openHistory()}>
            <span className="settings-icon" aria-hidden="true">◷</span>
            Historial
          </button>
          <button type="button" className="dock-item" aria-current={page === 'new-product' ? 'page' : undefined}
            onClick={() => openNewProduct()}>
            <span className="settings-icon" aria-hidden="true">+</span>
            <span className="dock-new-product-label">Nuevo producto</span>
          </button>
          <button type="button" className="dock-item" aria-current={page === 'settings' ? 'page' : undefined}
            onClick={() => setPage('settings')}>
            <span className="settings-icon" aria-hidden="true">⚙</span>
            <span className="dock-settings-label">Configuración</span>
          </button>
        </nav>
      </aside>

      <main className="main-content">
        <header className="workspace-business" aria-label="Comercio">
          <div>
            <strong id="business-heading">{business.name}</strong>
            <small>{business.category}</small>
          </div>
          {business.logo && <img className="business-logo" src={business.logo} alt="" />}
        </header>
        {page === 'inventory' && <Inventory onNewProduct={openNewProduct} />}
        {page === 'new-product' && <InventoryNewProduct categoryId={newProductCategory} onInventory={() => setPage('inventory')} />}
        {page === 'cash' && <Cash preferredPayment={business.preferredPayment} period={periods.cash} onPeriodChange={period => setPeriod('cash', period)} />}
        {page === 'sales' && <Sales businessName={business.name} preferredPayment={business.preferredPayment} onSaleConfirmed={openHistory} />}
        {page === 'purchases' && <Purchases />}
        {page === 'history' && <History key={historySale} saleId={historySale} businessName={business.name} preferredPayment={business.preferredPayment}
          period={periods.history} onPeriodChange={period => setPeriod('history', period)} />}
        {page === 'settings' && <Settings business={business} onUpdate={onUpdateBusiness} onSignOut={onSignOut}
          onInventory={() => setPage('inventory')} />}
        {page === 'home' && (
          <Suspense fallback={<p role="status">Cargando Inicio…</p>}><Dashboard period={periods.home} onPeriodChange={period => setPeriod('home', period)} /></Suspense>
        )}
      </main>
    </div>
  )
}

export default function App() {
  const [screen, setScreen] = useState({ view: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    loadAccess().then((next) => {
      if (current) setScreen(next)
    }).catch(() => {
      if (current) setScreen({ view: 'error' })
    })
    return () => { current = false }
  }, [attempt])

  async function submit(input) {
    const result = screen.view === 'setup'
      ? await window.mydesk.configureBusiness(input)
      : await window.mydesk.signIn(input)

    if (result.recoveryCode) {
      setScreen({ view: 'recovery-code', code: result.recoveryCode, theme: input.theme })
    } else if (result.ok) {
      await loadAccess().then(setScreen).catch(() => setScreen({ view: 'error' }))
    } else if (result.view) {
      setScreen({ view: result.view, message: result.message })
    }
    return result
  }

  async function signOut() {
    await window.mydesk.signOut()
    setScreen({ view: 'login' })
  }

  async function acknowledgeRecovery() {
    const result = await window.mydesk.acknowledgeRecoveryCode()
    if (result.ok) {
      const notice = screen.afterReset ? 'Contraseña actualizada. Ingresá con tu nueva contraseña.' : undefined
      setScreen({ view: 'loading' })
      await loadAccess().then((next) => setScreen({ ...next, notice })).catch(() => setScreen({ view: 'error' }))
    }
    return result
  }

  async function returnToLogin() {
    const result = await window.mydesk.cancelRecovery()
    if (result.ok) setScreen({ view: 'login' })
    return result
  }

  if (screen.view === 'home') return <Workspace business={screen.business} onSignOut={signOut}
    onUpdateBusiness={(business) => setScreen((previous) => ({ ...previous, business }))} />

  if (screen.view === 'setup' || screen.view === 'login') {
    return (
      <AccessScreen
        key={screen.view}
        isSetup={screen.view === 'setup'}
        initialMessage={screen.message}
        notice={screen.notice}
        onSubmit={submit}
        onForgot={() => setScreen({ view: 'verify-recovery' })}
      />
    )
  }

  if (['recovery-code', 'verify-recovery', 'reset-password', 'recovery-contact'].includes(screen.view)) {
    return (
      <RecoveryScreen key={screen.view} screen={screen} onContinue={acknowledgeRecovery}
        onVerified={() => setScreen({ view: 'reset-password' })}
        onReset={(code) => setScreen({ view: 'recovery-code', code, afterReset: true })}
        onLogin={returnToLogin} onSupport={() => setScreen({ view: 'recovery-contact' })}
        onBackToCode={() => setScreen({ view: 'verify-recovery' })} />
    )
  }

  function retry() {
    setScreen({ view: 'loading' })
    setAttempt((previous) => previous + 1)
  }

  return (
    <main className="access-page">
      <section className="access-card">
        <span className="access-brand">MyDesk</span>
        {screen.view === 'desktop-required' && (
          <>
            <h1>Abrí la aplicación de escritorio</h1>
            <p>Desde la carpeta de MyDesk, ejecutá <code>npm run dev</code> en la terminal y usá la ventana de MyDesk que se abre.</p>
          </>
        )}
        {screen.view === 'error' && (
          <>
            <h1>No se pudo abrir MyDesk</h1>
            <p role="alert">Volvé a intentar. Si el problema continúa, cerrá y abrí la aplicación.</p>
            <button className="primary-button" type="button" onClick={retry}>Volver a intentar</button>
          </>
        )}
        {screen.view === 'loading' && <p role="status">Abriendo MyDesk…</p>}
      </section>
    </main>
  )
}
