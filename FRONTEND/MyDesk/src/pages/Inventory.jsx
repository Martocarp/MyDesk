import { useEffect, useMemo, useState } from 'react'
import InventoryConfirm from '../components/InventoryConfirm.jsx'
import InventoryCombos from '../components/InventoryCombos.jsx'
import InventoryEditor from '../components/InventoryEditor.jsx'
import InventoryMovement from '../components/InventoryMovement.jsx'
import { presentationText } from '../utils/inventory-presentation.js'
import '../styles/Inventory.css'

const collator = new Intl.Collator('es-AR', { numeric: true, sensitivity: 'base' })
const amount = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const byName = (a, b) => collator.compare(a.name, b.name)
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')

function StatusAction({ item, type, onStatus }) {
  const action = item.active ? 'Desactivar' : 'Reactivar'
  return <button type="button" className="inventory-quiet"
    aria-label={action + ' ' + type + ' ' + (item.displayName ?? item.name)} onClick={onStatus}>{action}</button>
}

function ProductTable({ products, onEdit, onDelete, onStatus, onMovement }) {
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
              <strong>{product.displayName}{product.brand && <> - <span className="product-brand">{product.brand}</span></>}</strong>
              {product.presentation && <small>{product.presentation}</small>}
              <small>Código {product.sku}</small>
              {product.barcode && <small>Código de barras {product.barcode}</small>}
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
              {product.active && !product.retired && <button type="button" className="inventory-quiet"
                aria-label={'Editar producto ' + product.displayName} onClick={() => onEdit(product)}>Editar</button>}
              <StatusAction item={product} type="producto" onStatus={() => onStatus(product)} />
              <button type="button" className="inventory-quiet inventory-remove"
                aria-label={'Eliminar producto ' + product.displayName} onClick={() => onDelete(product)}>Eliminar</button>
              {product.active && <button type="button" className="inventory-quiet" onClick={() => onMovement('history', product)}>Historial</button>}
              {product.active && <button type="button" className="inventory-quiet" onClick={() => onMovement('restock', product)}>Reponer</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function CategoryGroup({ category, products, open, filtered, onToggle, onEditCategory, onDeleteCategory, onCategoryStatus, onEditProduct, onDeleteProduct, onProductStatus, onNewProduct, onMovement }) {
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
        {Boolean(category.active) && <button type="button" className="inventory-quiet"
          aria-label={'Editar categoría ' + category.name} onClick={onEditCategory}>Editar</button>}
        <StatusAction item={category} type="categoría" onStatus={onCategoryStatus} />
        <button type="button" className="inventory-quiet inventory-remove"
          aria-label={'Eliminar categoría ' + category.name} onClick={onDeleteCategory}>Eliminar</button>
      </header>
      <div id={groupId} hidden={!open} className="inventory-group-content">
        {products.length ? <ProductTable products={products} onEdit={onEditProduct} onDelete={onDeleteProduct} onStatus={onProductStatus} onMovement={onMovement} /> : (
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
  const [view, setView] = useState('products')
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

  async function requestDeletion(type, item) {
    const input = type === 'category' ? { type, id: item.id } : { type, id: item.productId, itemId: item.id }
    const pending = { input, name: item.displayName ?? item.name }
    setNotice('')
    setDeletion(pending)
    let result
    try {
      result = await window.mydesk.previewInventoryDeletion(input)
    } catch {
      result = { ok: false, message: 'No se pudo comprobar el historial. Cerrá el aviso y volvé a intentar.' }
    }
    setDeletion(current => current === pending ? { ...pending, summary: result.item, error: result.message } : current)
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
    const { input, summary } = deletion
    if (!summary) return
    const { type } = input
    const confirmation = { ...input, confirmation: summary.confirmation }
    const result = type === 'category'
      ? await window.mydesk.deleteInventoryCategory(confirmation)
      : await window.mydesk.deleteInventoryProduct(confirmation)
    if (!result.ok) return result
    setDeletion(null)
    setNotice(type === 'category' ? 'Categoría eliminada definitivamente.' : 'Producto eliminado definitivamente.')
    await refresh()
    return result
  }

  async function changeStatus(type, item) {
    const active = !item.active
    const input = type === 'category' ? { type, id: item.id, active } : { type, id: item.productId, itemId: item.id, active }
    try {
      const result = await window.mydesk.setInventoryActive(input)
      if (!result.ok) {
        setNotice(result.message)
        return
      }
      await refresh()
      if (type === 'category') setNotice(active ? 'Categoría reactivada.' : 'Categoría desactivada. Sus productos quedan fuera del catálogo de ventas.')
      else setNotice(active ? 'Producto reactivado.' : 'Producto desactivado.')
    } catch {
      setNotice('No se pudo cambiar el estado. Volvé a intentar.')
    }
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

  const navigation = <nav className="inventory-actions inventory-tabs" aria-label="Vistas de Inventario">
    {[['products', 'Productos'], ['combos', 'Combos']].map(([value, label]) => <button key={value} type="button"
      className={view === value ? 'primary-button' : 'inventory-secondary'} aria-pressed={view === value}
      onClick={() => setView(value)}>{label}</button>)}
  </nav>
  if (view === 'combos') return <InventoryCombos navigation={navigation} />

  return (
    <div className="inventory-layout">
      <header className="inventory-header">
        <h1>Inventario</h1>
        <div className="inventory-actions">
          <button type="button" className="inventory-secondary" disabled={!catalog} onClick={() => openEditor('category')}>Nueva categoría</button>
          <button type="button" className="primary-button" onClick={() => onNewProduct()}>Nuevo producto</button>
        </div>
      </header>
      {navigation}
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
            onCategoryStatus={() => changeStatus('category', category)}
            onEditProduct={product => openEditor('product', product)}
            onDeleteProduct={product => requestDeletion('product', product)}
            onProductStatus={product => changeStatus('product', product)}
            onNewProduct={() => onNewProduct(category.id)} onMovement={openEditor} />
        ))}
      </div>
      {editor && (editor.type === 'history' || editor.type === 'restock'
        ? <InventoryMovement editor={editor} onClose={() => setEditor(null)} onSave={saved} />
        : <InventoryEditor editor={editor} options={catalog} onClose={() => setEditor(null)} onSave={saved} />)}
      {deletion && <DeletionDialog deletion={deletion} onClose={() => setDeletion(null)} onConfirm={confirmDeletion} />}
    </div>
  )
}

function DeletionDialog({ deletion, onClose, onConfirm }) {
  const { input, name, summary, error } = deletion
  const category = input.type === 'category'
  const title = category ? '¿Eliminar definitivamente esta categoría?' : '¿Eliminar definitivamente este producto?'
  return (
    <InventoryConfirm title={title} onClose={onClose} onConfirm={onConfirm}
      confirmLabel="Eliminar definitivamente" confirmDisabled={!summary}
      description={<>
        <p><strong>{summary?.name ?? name}</strong></p>
        {error && <p className="inventory-error" role="alert">{error}</p>}
        {!summary && !error && <p role="status">Consultando el inventario…</p>}
        <p>{category ? 'Esta categoría y sus productos asociados dejarán de aparecer en el inventario y no podrán recuperarse desde MyDesk.'
          : 'Este producto dejará de aparecer en el inventario y no podrá recuperarse desde MyDesk.'}</p>
        {category && summary && <p>Productos afectados · {summary.count}</p>}
        {summary?.stock > 0 && <p>Stock disponible que dejará de estar en el catálogo · {quantity.format(summary.stock)}</p>}
        {category && summary?.stockedCount > 0 && <p>Productos con stock que dejará de estar disponible · {summary.stockedCount}</p>}
        <p>{category ? 'Las ventas y los movimientos históricos asociados se conservarán.'
          : 'Las ventas y los movimientos históricos asociados a este producto se conservarán.'}</p>
      </>} />
  )
}
