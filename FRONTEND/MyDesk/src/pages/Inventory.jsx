import { t, message, useLanguage, display, responseMessage, plural } from '../i18n/language.js'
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

function StatusAction({ item, type, onStatus }) {
  useLanguage()
  const action = item.active ? t('common.deactivate') : t('common.reactivate')
  return <button type="button" className="inventory-quiet"
    aria-label={t(item.active ? 'inventory.deactivate_named' : 'inventory.reactivate_named',
      { type, name: item.displayName ?? item.name })} onClick={onStatus}>{action}</button>
}

function ProductTable({ products, onEdit, onDelete, onStatus, onMovement }) {
  useLanguage()
  return (
    <table className="inventory-table">
      <thead>
        <tr>
          <th scope="col">{t('common.product')}</th>
          <th scope="col">{t('inventorymovement.cost')}</th>
          <th scope="col">{t('inventoryproductform.selling_price')}</th>
          <th scope="col">{t('common.stock')}</th>
          <th scope="col"><span className="inventory-sr-only">{t('inventory.actions')}</span></th>
        </tr>
      </thead>
      <tbody>
        {products.map(product => (
          <tr key={product.id}>
            <th scope="row">
              <strong>{product.displayName}{product.brand && <> - <span className="product-brand">{product.brand}</span></>}</strong>
              {product.presentation && <small>{product.presentation}</small>}
              <small>{t('inventorymovement.code') + ' '}{product.sku}</small>
              {product.barcode && <small>{t('inventory.barcode') + ' '}{product.barcode}</small>}
              {product.description && <small>{product.description}</small>}
              {!product.active && <span className="inventory-inactive">{t('common.inactive')}</span>}
            </th>
            <td>{amount.format(product.cost)}</td>
            <td>{amount.format(product.price)}</td>
            <td className={product.active && product.stock <= product.minimumStock ? 'inventory-low-stock' : undefined}>
              {quantity.format(product.stock)}
              <small>{t('inventory.min') + ' '}{quantity.format(product.minimumStock)}</small>
            </td>
            <td>
              {product.active && !product.retired && <button type="button" className="inventory-quiet"
                aria-label={t('inventory.edit_product_named', { name: product.displayName })} onClick={() => onEdit(product)}>{t('common.edit')}</button>}
              <StatusAction item={product} type={t('inventory.product')} onStatus={() => onStatus(product)} />
              <button type="button" className="inventory-quiet inventory-remove"
                aria-label={t('inventory.delete_product_named', { name: product.displayName })} onClick={() => onDelete(product)}>{t('common.delete')}</button>
              {product.active && <button type="button" className="inventory-quiet" onClick={() => onMovement('history', product)}>{t('common.history')}</button>}
              {product.active && <button type="button" className="inventory-quiet" onClick={() => onMovement('restock', product)}>{t('inventory.restock')}</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
function CategoryGroup({ category, products, count, open, filtered, onToggle, onEditCategory, onDeleteCategory, onCategoryStatus, onEditProduct, onDeleteProduct, onProductStatus, onNewProduct, onMovement }) {
  useLanguage()
  const groupId = 'inventory-category-' + category.id

  return (
    <section className="inventory-group">
      <header className="inventory-group-header">
        <h2>
          <button type="button" className="inventory-toggle" aria-expanded={open} aria-controls={groupId} onClick={onToggle}>
            <span className="inventory-chevron" aria-hidden="true" />
            <span>{category.name}{!category.active && t('inventory.inactive')}</span>
            <small>{plural('inventory.product_count', count)}</small>
          </button>
        </h2>
        {Boolean(category.active) && <button type="button" className="inventory-quiet"
          aria-label={t('inventory.edit_category_named', { name: category.name })} onClick={onEditCategory}>{t('common.edit')}</button>}
        <StatusAction item={category} type={t('inventory.category')} onStatus={onCategoryStatus} />
        <button type="button" className="inventory-quiet inventory-remove"
          aria-label={t('inventory.delete_category_named', { name: category.name })} onClick={onDeleteCategory}>{t('common.delete')}</button>
      </header>
      <div id={groupId} hidden={!open} className="inventory-group-content">
        {products.length ? <ProductTable products={products} onEdit={onEditProduct} onDelete={onDeleteProduct} onStatus={onProductStatus} onMovement={onMovement} /> : (
          <div className="inventory-group-empty">
            <p>{filtered ? t('inventory.no_products_match_the_selected_filters') : t('inventory.this_category_has_no_products_yet')}</p>
            {Boolean(category.active) && <button type="button" className="inventory-quiet" onClick={onNewProduct}>{t('inventory.new_product_in_this_category')}</button>}
          </div>
        )}
      </div>
    </section>
  )
}

export default function Inventory({ onNewProduct }) {
  const language = useLanguage()
  const [view, setView] = useState('products')
  const [catalog, setCatalog] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [skip, setSkip] = useState(0)
  const [collapsed, setCollapsed] = useState(new Set())
  const [editor, setEditor] = useState(null)
  const [deletion, setDeletion] = useState(null)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let current = true
    window.mydesk.listInventoryPage({ query, status, category: categoryFilter ? Number(categoryFilter) : null, skip }).then((result) => {
      if (!result.ok) throw new Error(result.message)
      if (!current) return
      if (skip && !result.item.products.length) { setSkip(0); return }
      setCatalog(result.item)
      if (categoryFilter && !result.item.categories.some(category => category.id === Number(categoryFilter))) setCategoryFilter('')
    }).catch(() => {
      if (current) setLoadError(true)
    })
    return () => { current = false }
  }, [attempt, categoryFilter, query, skip, status])

  const { categories, groups } = useMemo(() => {
    const categories = [...(catalog?.categories ?? [])].sort(byName)
    const formats = new Map((catalog?.formats ?? []).map(format => [format.id, format]))
    const groups = new Map(categories.map(category => [category.id, []]))
    for (const item of catalog?.products ?? []) {
      const presentation = presentationText(formats.get(item.formatId), item.formatReference, language)
      groups.get(item.categoryId).push({ ...item, presentation })
    }
    return { categories, groups }
  }, [catalog, language])
  const filtered = Boolean(query.trim() || status !== 'all')
  const visible = categories.filter(category => (!categoryFilter || category.id === Number(categoryFilter)) &&
    (groups.get(category.id).length || (!filtered && !skip && !catalog?.counts[category.id])))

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
      result = { ok: false, message: message('inventory.could_not_check_the_history_close_the_notice_and_try_again') }
    }
    setDeletion(current => current === pending ? { ...pending, summary: result.item, error: responseMessage(result) } : current)
  }

  function refresh() {
    setAttempt(previous => previous + 1)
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
    setNotice(type === 'category' ? message('inventory.category_permanently_deleted') : message('inventory.product_permanently_deleted'))
    refresh()
    return result
  }

  async function changeStatus(type, item) {
    const active = !item.active
    const input = type === 'category' ? { type, id: item.id, active } : { type, id: item.productId, itemId: item.id, active }
    try {
      const result = await window.mydesk.setInventoryActive(input)
      if (!result.ok) {
        setNotice(responseMessage(result))
        return
      }
      refresh()
      if (type === 'category') setNotice(active ? message('inventory.category_reactivated') : message('inventory.category_deactivated_its_products_are_removed_from_the_sales_catalog'))
      else setNotice(active ? message('inventory.product_reactivated') : message('inventory.product_deactivated'))
    } catch {
      setNotice(message('inventory.could_not_change_the_status_try_again'))
    }
  }

  function saved() {
    const messages = {
      category: editor.item ? message('inventory.category_updated') : message('inventory.category_created'),
      product: message('inventory.product_updated'),
      restock: message('inventory.restocking_recorded'),
    }
    setNotice(messages[editor.type])
    setEditor(null)
    refresh()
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
    setSkip(0)
    setCollapsed(new Set())
  }

  const navigation = <nav className="inventory-actions inventory-tabs" aria-label={t('inventory.inventory_views')}>
    {[['products', t('common.products')], ['combos', t('inventory.bundles')]].map(([value, label]) => <button key={value} type="button"
      className={view === value ? 'primary-button' : 'inventory-secondary'} aria-pressed={view === value}
      onClick={() => setView(value)}>{label}</button>)}
  </nav>
  if (view === 'combos') return <InventoryCombos navigation={navigation} />

  return (
    <div className="inventory-layout">
      <header className="inventory-header">
        <h1>{t('common.inventory')}</h1>
        <div className="inventory-actions">
          <button type="button" className="inventory-secondary" disabled={!catalog} onClick={() => openEditor('category')}>{t('inventoryeditor.new_category')}</button>
          <button type="button" className="primary-button" onClick={() => onNewProduct()}>{t('common.new_product')}</button>
        </div>
      </header>
      {navigation}
      <div role="status" className={notice ? 'inventory-notice' : 'inventory-sr-only'}>{display(notice)}</div>
      {loadError && (
        <div className="inventory-empty">
          <p role="alert">{t('inventory.could_not_load_inventory')}</p>
          <button type="button" className="inventory-secondary" onClick={() => {
            setLoadError(false)
            setAttempt((previous) => previous + 1)
          }}>{t('common.try_again')}</button>
        </div>
      )}
      {!catalog && !loadError && <p className="inventory-empty" role="status">{t('inventory.loading_inventory')}</p>}
      {catalog && categories.length === 0 && (
        <section className="inventory-empty">
          <h2>{t('inventory.no_products_yet')}</h2>
          <p>{t('inventory.you_can_create_a_category_when_registering_your_first_product')}</p>
        </section>
      )}
      {categories.length > 0 && (
        <div className="inventory-search">
          <label className="inventory-field">{t('inventory.search_inventory')}<input type="search" maxLength={120} value={query} placeholder={t('inventory.name_code_or_presentation')} onChange={(event) => changeQuery(event.target.value)} />
          </label>
          <label className="inventory-field inventory-filter">{t('inventoryproductform.category')}<select value={categoryFilter} onChange={(event) => { setCategoryFilter(event.target.value); setSkip(0) }}>
              <option value="">{t('common.all_2')}</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="inventory-field inventory-filter">{t('common.status')}<select value={status} onChange={(event) => { setStatus(event.target.value); setSkip(0) }}>
              <option value="all">{t('common.all')}</option>
              <option value="active">{t('inventorycombos.active')}</option>
              <option value="inactive">{t('inventorycombos.inactive_2')}</option>
            </select>
          </label>
        </div>
      )}
      {filtered && visible.length === 0 && (
        <section className="inventory-empty" role="status">
          <h2>{t('inventory.no_products_found')}</h2>
          <p>{t('inventory.try_another_search_term_or_change_the_filters')}</p>
        </section>
      )}
      <div className="inventory-groups">
        {visible.map(category => (
          <CategoryGroup key={category.id} category={category} products={groups.get(category.id)} count={catalog.counts[category.id] ?? 0} filtered={filtered}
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
      {(skip > 0 || catalog?.hasMore) && <div className="inventory-actions">
        {skip > 0 && <button type="button" className="inventory-secondary" onClick={() => setSkip(value => Math.max(0, value - 60))}>{t('inventory.previous_page')}</button>}
        {catalog?.hasMore && <button type="button" className="inventory-secondary" onClick={() => setSkip(value => value + 60)}>{t('inventory.next_page')}</button>}
      </div>}
      {editor && (editor.type === 'history' || editor.type === 'restock'
        ? <InventoryMovement editor={editor} onClose={() => setEditor(null)} onSave={saved} />
        : <InventoryEditor editor={editor} options={catalog} onClose={() => setEditor(null)} onSave={saved} />)}
      {deletion && <DeletionDialog deletion={deletion} onClose={() => setDeletion(null)} onConfirm={confirmDeletion} />}
    </div>
  )
}

function DeletionDialog({ deletion, onClose, onConfirm }) {
  useLanguage()
  const { input, name, summary, error } = deletion
  const category = input.type === 'category'
  const title = category ? t('inventory.permanently_delete_this_category') : t('inventory.permanently_delete_this_product')
  return (
    <InventoryConfirm title={title} onClose={onClose} onConfirm={onConfirm}
      confirmLabel={t('inventorycombos.delete_permanently')} confirmDisabled={!summary}
      description={<>
        <p><strong>{summary?.name ?? name}</strong></p>
        {error && <p className="inventory-error" role="alert">{display(error)}</p>}
        {!summary && !error && <p role="status">{t('inventory.loading_inventory_2')}</p>}
        <p>{category ? t('inventory.this_category_and_its_associated_products_will_no_longer_appear_in_inventor')
          : t('inventory.this_product_will_no_longer_appear_in_inventory_and_cannot_be_recovered_fro')}</p>
        {category && summary && <p>{t('inventory.affected_products') + ' '}{summary.count}</p>}
        {summary?.stock > 0 && <p>{t('inventory.available_stock_that_will_be_removed_from_the_catalog') + ' '}{quantity.format(summary.stock)}</p>}
        {category && summary?.stockedCount > 0 && <p>{t('inventory.products_with_stock_that_will_no_longer_be_available') + ' '}{summary.stockedCount}</p>}
        <p>{category ? t('inventory.associated_historical_sales_and_movements_will_be_retained')
          : t('inventory.historical_sales_and_movements_associated_with_this_product_will_be_retaine')}</p>
      </>} />
  )
}
