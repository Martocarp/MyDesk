import { useEffect, useState } from 'react'
import AccessScreen from './AccessScreen.jsx'
import './App.css'

async function loadAccess() {
  if (!window.mydesk) return { view: 'desktop-required' }

  const { view } = await window.mydesk.getAccessState()
  if (view !== 'home') return { view }
  return { view, business: await window.mydesk.getBusiness() }
}

function Dashboard({ business }) {
  return (
    <div className="workspace" data-theme={business.theme}>
      <aside className="dock">
        <span className="brand">MyDesk</span>
        <nav aria-label="Navegación principal">
          <span className="dock-item" aria-current="page">
            <span className="home-icon" aria-hidden="true" />
            Inicio
          </span>
        </nav>
      </aside>

      <main className="main-content">
        <div className="home-layout">
          <h1>Inicio</h1>
          <section className="business-panel" aria-labelledby="business-heading">
            <div>
              <h2 id="business-heading">{business.name}</h2>
              <p>{business.category}</p>
            </div>
            {business.logo && <img className="business-logo" src={business.logo} alt="" />}
          </section>
        </div>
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

    if (result.ok) {
      await loadAccess().then(setScreen).catch(() => setScreen({ view: 'error' }))
    } else if (result.view) {
      setScreen({ view: result.view, message: result.message })
    }
    return result
  }

  if (screen.view === 'home') return <Dashboard business={screen.business} />

  if (screen.view === 'setup' || screen.view === 'login') {
    return (
      <AccessScreen
        key={screen.view}
        isSetup={screen.view === 'setup'}
        initialMessage={screen.message}
        onSubmit={submit}
      />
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
