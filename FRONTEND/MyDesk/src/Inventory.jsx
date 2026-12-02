import { useEffect, useState } from 'react'
import InventoryEditor from './InventoryEditor.jsx'
import InventoryMovement from './InventoryMovement.jsx'
import './Inventory.css'

const collator = new Intl.Collator('es-AR', { numeric: true, sensitivity: 'base' })
const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const byName = (a, b) => collator.compare(a.name, b.name)
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')

function ProductTable({ products, onEdit, onMovement }) {
  return (
    <table className="inventory-table">
      <thead>
        <tr>
          <th scope="col">Producto</th>
          <th scope="col">Costo</th>
          <th scope="col">Precio de venta</th>
          <th scope="col">Stock</th>
          <th scope="col"><span className="inventory-sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody>
        {products.flatMap((product) => product.items.map(item => (
          <tr key={item.id}>
            <th scope="row">
              <strong>{product.name}</strong>
              {item.valueOne && <small>{[item.valueOne, item.valueTwo].filter(Boolean).join(' · ')}</small>}
              <small>SKU {item.sku}</small>
              {item.barcode && <small>Código {item.barcode}</small>}
              {product.brand && <small>{product.brand}</small>}
              {product.description && <small>{product.description}</small>}
              {(!product.active || !item.active) && <small>Inactivo</small>}
            </th>
            <td>{amount.format(item.cost)}</td>
            <td>{amount.format(item.price)}</td>
            <td className={product.active && item.active && item.stock <= item.minimumStock ? 'inventory-low-stock' : undefined}>
              {quantity.format(item.stock)}
              <small>Mín. {quantity.format(item.minimumStock)}</small>
            </td>
            <td>
              <button type="button" className="inventory-quiet"
                aria-label={`Editar producto ${product.name}`} onClick={() => onEdit(product)}>Editar</button>
              <button type="button" className="inventory-quiet" onClick={() => onMovement('history', item)}>Historial</button>
              {product.active && item.active && (
                <button type="button" className="inventory-quiet" onClick={() => onMovement('restock', item)}>Reponer</button>
              )}
            </td>
          </tr>
        )))}
      </tbody>
    </table>
  )
}

function CategoryGroup({ category, products, open, onToggle, onEditCategory, onEditProduct, onAddProduct, onMovement }) {
  const groupId = `inventory-category-${category.id}`

  return (
    <section className="inventory-group">
      <header className="inventory-group-header">
        <h2>
          <button type="button" className="inventory-toggle" aria-expanded={open} aria-controls={groupId} onClick={onToggle}>
            <span className="inventory-chevron" aria-hidden="true" />
            <span>{category.name}{!category.active && ' (inactiva)'}</span>
            <small>{products.length} {products.length === 1 ? 'producto' : 'productos'}</small>
          </button>
        </h2>
        <button type="button" className="inventory-quiet"
          aria-label={`Editar categoría ${category.name}`} onClick={onEditCategory}>Editar</button>
      </header>
      <div id={groupId} hidden={!open} className="inventory-group-content">
        {products.length ? <ProductTable products={products} onEdit={onEditProduct} onMovement={onMovement} /> : (
          <div className="inventory-group-empty">
            <p>Esta categoría todavía no tiene productos.</p>
            {Boolean(category.active) && <button type="button" className="inventory-quiet" onClick={onAddProduct}>Agregar a esta categoría</button>}
          </div>
        )}
      </div>
    </section>
  )
}

export default function Inventory() {
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(new Set())
  const [editor, setEditor] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let current = true
    window.mydesk.listInventory().then((data) => {
      if (current) setCatalog(data)
    }).catch(() => {
      if (current) setLoadError(true)
    })
    return () => { current = false }
  }, [attempt])

  const term = normalize(query.trim())
  const categories = [...(catalog?.categories ?? [])].sort(byName)
  const categoryNames = new Map(categories.map(category => [category.id, category.name]))
  const groups = new Map(categories.map((category) => [category.id, []]))
  for (const product of catalog?.products ?? []) {
    const searchFields = [product.name, product.brand, categoryNames.get(product.categoryId), product.attributeOne,
      product.attributeTwo, ...product.items.flatMap(item => [item.sku, item.barcode, item.valueOne, item.valueTwo])]
    if (!term || searchFields.some((value) => value && normalize(value).includes(term))) {
      groups.get(product.categoryId).push(product)
    }
  }
  const visible = term ? categories.filter((category) => groups.get(category.id).length) : categories

  function openEditor(type, item, categoryId) {
    setNotice('')
    setEditor({ type, item, categoryId })
  }

  function saved(item) {
    const collection = { category: 'categories', measure: 'measures' }[editor.type] ?? 'products'
    setCatalog((previous) => ({
      ...previous,
      [collection]: [...previous[collection].filter((existing) => existing.id !== item.id), item],
    }))
    if (collection === 'products') {
      setQuery('')
      setCollapsed((previous) => {
        const next = new Set(previous)
        next.delete(item.categoryId)
        return next
      })
    }
    const messages = {
      category: editor.item ? 'Categoría actualizada.' : 'Categoría creada.',
      measure: 'Unidad de medida creada.',
      product: editor.item ? 'Producto actualizado.' : 'Producto agregado.',
      restock: 'Reposición registrada.',
    }
    setNotice(messages[editor.type])
    setEditor(null)
  }

  function toggleCategory(id) {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function changeQuery(value) {
    setQuery(value)
    setCollapsed(new Set())
  }

  return (
    <div className="inventory-layout">
      <header className="inventory-header">
        <h1>Inventario</h1>
        <div className="inventory-actions">
          <button type="button" className="inventory-secondary" disabled={!catalog}
            onClick={() => openEditor('category')}>Nueva categoría</button>
          <button type="button" className="primary-button" disabled={!categories.some(category => category.active)}
            onClick={() => openEditor('product')}>Agregar producto</button>
        </div>
      </header>

      <div role="status" className={notice ? 'inventory-notice' : 'inventory-sr-only'}>{notice}</div>
      {loadError && (
        <div className="inventory-empty">
          <p role="alert">No se pudo cargar el inventario.</p>
          <button type="button" className="inventory-secondary" onClick={() => {
            setLoadError(false)
            setAttempt((previous) => previous + 1)
          }}>Volver a intentar</button>
        </div>
      )}
      {!catalog && !loadError && <p className="inventory-empty" role="status">Cargando inventario…</p>}
      {catalog && categories.length === 0 && (
        <section className="inventory-empty">
          <h2>Empezá por una categoría</h2>
          <p>Creá una categoría para organizar los productos de tu comercio.</p>
          <button type="button" className="inventory-secondary" onClick={() => openEditor('category')}>Crear categoría</button>
        </section>
      )}
      {categories.length > 0 && (
        <div className="inventory-search">
          <label className="inventory-field">
            Buscar en el inventario
            <input type="search" value={query} placeholder="Nombre, SKU, código, categoría o variante"
              onChange={(event) => changeQuery(event.target.value)} />
          </label>
          {query && <button type="button" className="inventory-quiet" onClick={() => changeQuery('')}>Limpiar búsqueda</button>}
        </div>
      )}
      {term && visible.length === 0 && (
        <section className="inventory-empty" role="status">
          <h2>No encontramos productos</h2>
          <p>Probá con otro nombre, SKU, código, categoría o variante.</p>
        </section>
      )}
      <div className="inventory-groups">
        {visible.map((category) => (
          <CategoryGroup key={category.id} category={category} products={groups.get(category.id).sort(byName)}
            open={!collapsed.has(category.id)} onToggle={() => toggleCategory(category.id)}
            onEditCategory={() => openEditor('category', category)}
            onEditProduct={(product) => openEditor('product', product)}
            onAddProduct={() => openEditor('product', null, category.id)}
            onMovement={openEditor} />
        ))}
      </div>
      {catalog && (
        <details className="inventory-measures">
          <summary>Unidades de medida</summary>
          <ul>{catalog.measures.map(measure => <li key={measure.id}>{measure.name} · {measure.fractional ? 'Fraccionada' : 'Entera'}</li>)}</ul>
          <button type="button" className="inventory-secondary" onClick={() => openEditor('measure')}>Nueva unidad</button>
        </details>
      )}
      {editor && (editor.type === 'history' || editor.type === 'restock'
        ? <InventoryMovement editor={editor} onClose={() => setEditor(null)} onSave={saved} />
        : <InventoryEditor editor={editor} categories={categories} measures={catalog.measures} onClose={() => setEditor(null)} onSave={saved} />)}
    </div>
  )
}
