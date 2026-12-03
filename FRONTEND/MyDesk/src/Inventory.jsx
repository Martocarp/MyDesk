import { useEffect, useMemo, useState } from 'react'
import InventoryConfirm from './InventoryConfirm.jsx'
import InventoryEditor from './InventoryEditor.jsx'
import InventoryMovement from './InventoryMovement.jsx'
import { presentationText } from './inventory-presentation.js'
import './Inventory.css'

const collator = new Intl.Collator('es-AR', { numeric: true, sensitivity: 'base' })
const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const byName = (a, b) => collator.compare(a.name, b.name)
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')

function ProductTable({ products, onEdit, onDelete, onMovement }) {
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
        {products.map(product => (
          <tr key={product.id}>
            <th scope="row">
              <strong>{product.displayName}</strong>
              {product.presentation && <small>{product.presentation}</small>}
              <small>Código {product.sku}</small>
              {product.barcode && <small>Código de barras {product.barcode}</small>}
              {product.brand && <small>{product.brand}</small>}
              {product.description && <small>{product.description}</small>}
              {!product.active && <span className="inventory-inactive">Inactivo</span>}
            </th>
            <td>{amount.format(product.cost)}</td>
            <td>{amount.format(product.price)}</td>
            <td className={product.active && product.stock <= product.minimumStock ? 'inventory-low-stock' : undefined}>
              {quantity.format(product.stock)}
              <small>Mín. {quantity.format(product.minimumStock)}</small>
            </td>
            <td>
              {!product.retired && <button type="button" className="inventory-quiet"
                aria-label={'Editar producto ' + product.displayName} onClick={() => onEdit(product)}>Editar</button>}
              <button type="button" className="inventory-quiet inventory-remove"
                aria-label={'Eliminar producto ' + product.displayName} onClick={() => onDelete(product)}>Eliminar</button>
              <button type="button" className="inventory-quiet" onClick={() => onMovement('history', product)}>Historial</button>
              {product.active && <button type="button" className="inventory-quiet" onClick={() => onMovement('restock', product)}>Reponer</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CategoryGroup({ category, products, open, filtered, onToggle, onEditCategory, onDeleteCategory, onEditProduct, onDeleteProduct, onNewProduct, onMovement }) {
  const groupId = 'inventory-category-' + category.id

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
          aria-label={'Editar categoría ' + category.name} onClick={onEditCategory}>Editar</button>
        <button type="button" className="inventory-quiet inventory-remove"
          aria-label={'Eliminar categoría ' + category.name} onClick={onDeleteCategory}>Eliminar</button>
      </header>
      <div id={groupId} hidden={!open} className="inventory-group-content">
        {products.length ? <ProductTable products={products} onEdit={onEditProduct} onDelete={onDeleteProduct} onMovement={onMovement} /> : (
          <div className="inventory-group-empty">
            <p>{filtered ? 'No hay productos para los filtros seleccionados.' : 'Esta categoría todavía no tiene productos.'}</p>
            {Boolean(category.active) && <button type="button" className="inventory-quiet" onClick={onNewProduct}>Nuevo producto en esta categoría</button>}
          </div>
        )}
      </div>
    </section>
  )
}

export default function Inventory({ onNewProduct }) {
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [collapsed, setCollapsed] = useState(new Set())
  const [editor, setEditor] = useState(null)
  const [deletion, setDeletion] = useState(null)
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

  const { categories, searchEntries } = useMemo(() => {
    const categories = [...(catalog?.categories ?? [])].sort(byName)
    const categoryById = new Map(categories.map(category => [category.id, category]))
    const formats = new Map((catalog?.formats ?? []).map(format => [format.id, format.name]))
    const products = (catalog?.products ?? []).flatMap(product => product.items.map(item => {
      const name = item.name ?? product.name
      const displayName = [name, item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
      const categoryId = item.categoryId ?? product.categoryId
      const presentation = presentationText(formats.get(item.formatId), item.formatReference)
      return {
        ...item, categoryId, name, displayName, presentation, revision: product.revision,
        brand: item.brand ?? product.brand, description: product.description,
        active: Boolean(product.active && item.active && categoryById.get(categoryId)?.active),
        search: [displayName, presentation, item.sku, item.barcode, item.brand ?? product.brand, categoryById.get(categoryId)?.name]
          .filter(Boolean).map(normalize),
      }
    }))
    return { categories, searchEntries: products.sort((left, right) => collator.compare(left.displayName, right.displayName)) }
  }, [catalog])

  const term = normalize(query.trim())
  const groups = useMemo(() => {
    const groups = new Map(categories.map(category => [category.id, []]))
    for (const product of searchEntries) {
      if (status !== 'all' && product.active !== (status === 'active')) continue
      if (!term || product.search.some(value => value.includes(term))) groups.get(product.categoryId).push(product)
    }
    return groups
  }, [categories, searchEntries, term, status])
  const filtered = Boolean(term || status !== 'all')
  const visible = categories.filter(category => (!categoryFilter || category.id === Number(categoryFilter)) &&
    (!filtered || groups.get(category.id).length))

  function openEditor(type, item) {
    setNotice('')
    setEditor({ type, item })
  }

  function requestDeletion(type, item) {
    const affected = type === 'category' ? catalog.products.filter(product => product.categoryId === item.id ||
      product.items.some(entry => !entry.retired && entry.categoryId === item.id)) : []
    setNotice('')
    setDeletion({ type, item, productIds: affected.map(product => product.id), count: affected.reduce((sum, product) => sum + product.items.length, 0) })
  }

  async function refresh() {
    try {
      const next = await window.mydesk.listInventory()
      setCatalog(next)
      setCategoryFilter(previous => next.categories.some(category => category.id === Number(previous)) ? previous : '')
    } catch {
      setCatalog(null)
      setLoadError(true)
    }
  }

  async function confirmDeletion() {
    const { type, item, productIds } = deletion
    const result = type === 'category'
      ? await window.mydesk.deleteInventoryCategory({ id: item.id, name: item.name, productIds })
      : await window.mydesk.deleteInventoryProduct({ id: item.productId, itemId: item.id, revision: item.revision, retire: type === 'retirement' })
    if (type === 'product' && result.retirementRequired) {
      if (!item.active) return { ...result, message: 'Este producto ya está inactivo. Su historial impide eliminarlo definitivamente.' }
      setDeletion({ ...deletion, type: 'retirement', message: result.message })
      return
    }
    if (!result.ok) return result
    setDeletion(null)
    setNotice(deletionMessages[type])
    await refresh()
    return result
  }

  async function saved() {
    const messages = {
      category: editor.item ? 'Categoría actualizada.' : 'Categoría creada.',
      product: 'Producto actualizado.',
      restock: 'Reposición registrada.',
    }
    setNotice(messages[editor.type])
    setEditor(null)
    await refresh()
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
          <button type="button" className="inventory-secondary" disabled={!catalog} onClick={() => openEditor('category')}>Nueva categoría</button>
          <button type="button" className="primary-button" onClick={() => onNewProduct()}>Nuevo producto</button>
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
          <h2>Todavía no hay productos</h2>
          <p>Podés crear una categoría al registrar tu primer producto.</p>
        </section>
      )}
      {categories.length > 0 && (
        <div className="inventory-search">
          <label className="inventory-field">
            Buscar en el inventario
            <input type="search" value={query} placeholder="Nombre, código o presentación" onChange={(event) => changeQuery(event.target.value)} />
          </label>
          <label className="inventory-field inventory-filter">
            Categoría
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="">Todas</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="inventory-field inventory-filter">
            Estado
            <select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="all">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
        </div>
      )}
      {filtered && visible.length === 0 && (
        <section className="inventory-empty" role="status">
          <h2>No encontramos productos</h2>
          <p>Probá con otro término o cambiá los filtros.</p>
        </section>
      )}
      <div className="inventory-groups">
        {visible.map(category => (
          <CategoryGroup key={category.id} category={category} products={groups.get(category.id)} filtered={filtered}
            open={!collapsed.has(category.id)} onToggle={() => toggleCategory(category.id)}
            onEditCategory={() => openEditor('category', category)}
            onDeleteCategory={() => requestDeletion('category', category)}
            onEditProduct={product => openEditor('product', product)}
            onDeleteProduct={product => requestDeletion('product', product)}
            onNewProduct={() => onNewProduct(category.id)} onMovement={openEditor} />
        ))}
      </div>
      {editor && (editor.type === 'history' || editor.type === 'restock'
        ? <InventoryMovement editor={editor} onClose={() => setEditor(null)} onSave={saved} />
        : <InventoryEditor editor={editor} options={catalog} onClose={() => setEditor(null)} onSave={saved} />)}
      {deletion && (
        <InventoryConfirm key={deletion.type} title={deletionTitles[deletion.type]}
          description={<>
            <p><strong>{deletion.item.displayName ?? deletion.item.name}</strong></p>
            {deletion.type === 'category' && <>
              <p>Productos afectados · {deletion.count}</p>
              <p>Los productos con stock o historial quedarán inactivos. Los que estén vacíos y sin historial se eliminarán definitivamente.</p>
            </>}
            {deletion.type === 'product' && <p>Si el producto no tiene historial, se eliminará definitivamente junto con su stock actual.</p>}
            {deletion.type === 'retirement' && <p>{deletion.message}</p>}
          </>}
          confirmLabel={deletion.type === 'retirement' ? 'Retirar del inventario' : undefined}
          onClose={() => setDeletion(null)} onConfirm={confirmDeletion} />
      )}
    </div>
  )
}

const deletionTitles = { category: 'Eliminar categoría', product: 'Eliminar producto', retirement: 'Retirar producto' }
const deletionMessages = {
  category: 'Categoría retirada del inventario activo.', product: 'Producto eliminado definitivamente.',
  retirement: 'Producto retirado. Se conservó su historial.',
}
