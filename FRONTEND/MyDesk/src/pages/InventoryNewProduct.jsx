import { t, useLanguage } from '../i18n/language.js'
import { useEffect, useState } from 'react'
import InventoryProductForm from '../components/InventoryProductForm.jsx'
import '../styles/Inventory.css'

export default function InventoryNewProduct({ categoryId, onInventory }) {
  useLanguage()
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
      <header className="inventory-header"><h1>{t('common.new_product')}</h1></header>
      {error && (
        <div className="inventory-empty">
          <p role="alert">{t('inventorynewproduct.could_not_load_categories_and_formats')}</p>
          <button type="button" className="inventory-secondary" onClick={reloadOptions}>{t('common.try_again')}</button>
        </div>
      )}
      {!options && !error && <p className="inventory-empty" role="status">{t('inventorynewproduct.loading_form')}</p>}
      {saved ? (
        <div className="inventory-new-card">
          <p className="inventory-notice" role="status">{t('inventorynewproduct.product_saved') + ' '}{saved.name}</p>
          <div className="inventory-actions">
            <button type="button" className="inventory-secondary" onClick={onInventory}>{t('inventoryproductform.back_to_inventory')}</button>
            <button type="button" className="primary-button" onClick={registerAnother}>{t('inventorynewproduct.register_another_product')}</button>
          </div>
        </div>
      ) : options && <div className="inventory-new-card">
        <InventoryProductForm options={options} categoryId={selectedCategory} onSave={setSaved} onCancel={onInventory} />
      </div>}
    </section>
  )
}
