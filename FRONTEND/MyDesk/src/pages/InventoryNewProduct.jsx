import { useEffect, useState } from 'react'
import InventoryProductForm from '../components/InventoryProductForm.jsx'
import '../styles/Inventory.css'

export default function InventoryNewProduct({ categoryId, onInventory }) {
  const [options, setOptions] = useState(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [saved, setSaved] = useState(null)
  const [selectedCategory, setSelectedCategory] = useState(categoryId)

  useEffect(() => {
    let current = true
    window.mydesk.getInventoryOptions().then((result) => {
      if (current) setOptions(result)
    }).catch(() => {
      if (current) setError(true)
    })
    return () => { current = false }
  }, [attempt])

  function reloadOptions() {
    setOptions(null)
    setError(false)
    setAttempt(previous => previous + 1)
  }

  function registerAnother() {
    setSelectedCategory(saved.categoryId)
    setSaved(null)
    reloadOptions()
  }

  return (
    <section className="inventory-layout">
      <header className="inventory-header"><h1>Nuevo producto</h1></header>
      {error && (
        <div className="inventory-empty">
          <p role="alert">No se pudieron cargar las categorías y los formatos.</p>
          <button type="button" className="inventory-secondary" onClick={reloadOptions}>Volver a intentar</button>
        </div>
      )}
      {!options && !error && <p className="inventory-empty" role="status">Cargando formulario…</p>}
      {saved ? (
        <div className="inventory-new-card">
          <p className="inventory-notice" role="status">Producto guardado · {saved.name}</p>
          <div className="inventory-actions">
            <button type="button" className="inventory-secondary" onClick={onInventory}>Volver a Inventario</button>
            <button type="button" className="primary-button" onClick={registerAnother}>Registrar otro producto</button>
          </div>
        </div>
      ) : options && <div className="inventory-new-card">
        <InventoryProductForm options={options} categoryId={selectedCategory} onSave={setSaved} onCancel={onInventory} />
      </div>}
    </section>
  )
}
