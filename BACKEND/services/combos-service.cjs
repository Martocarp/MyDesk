const { text } = require('../utils/i18n.cjs')
const { randomUUID } = require('node:crypto')
const { createCombosRepository } = require('../repositories/combos-repository.cjs')
const { readDecimal, readId, readText, validate } = require('../validators/validation.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')

const MAX_MONEY = 999999999999n
const MAX_STOCK = 9999999999999
const normalized = text => text.toLocaleLowerCase('es')
const label = row => [row.name, row.valueOne, row.valueTwo].filter(Boolean).join(' · ')
const extended = (amount, units) => (BigInt(amount) * BigInt(units) + 500n) / 1000n
const asNumber = amount => amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null

function metrics(components) {
  let accrued = 0n
  let cost = 0n
  let available = components.length ? Infinity : 0
  let reason = ''
  for (const row of components) {
    accrued += extended(row.price, row.quantity)
    cost += extended(row.cost, row.quantity)
    available = Math.min(available, Math.floor(row.stock / row.quantity))
    if (row.deleted) reason ||= text('combos.v1_was_deleted_change_the_composition', { v1: label(row) })
    else if (!row.active) reason ||= text('combos.v1_is_inactive', { v1: label(row) })
  }
  if (!reason && available === 0) reason = text('combos.insufficient_component_stock')
  return { accrued, cost, available: reason ? 0 : available, reason }
}

function view(combo, components, computed = metrics(components)) {
  const { accrued, cost, available, reason } = computed
  const profit = BigInt(combo.price) - cost
  return {
    ...combo, isCombo: true, fractional: false, active: Boolean(combo.active),
    components: components.map(row => ({ ...row, name: label(row) })),
    cost: asNumber(cost), accrued: asNumber(accrued), profit: -profit > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(profit),
    margin: combo.price ? Number(profit) * 100 / combo.price : null,
    savings: accrued >= BigInt(combo.price) ? asNumber(accrued - BigInt(combo.price)) : Number(accrued) - combo.price,
    needsReview: profit < 0n, available: combo.active ? available : 0,
    stock: combo.active ? Math.min(available, Math.floor(MAX_STOCK / 1000)) * 1000 : 0,
    reason: combo.active ? reason : text('combos.the_bundle_is_inactive'),
  }
}

function createCombosService(database, inventory) {
  const repository = createCombosRepository(database)

  function get(id) {
    const combo = repository.get(id)
    return combo && view(combo, repository.getComponents(id))
  }

  function list() {
    const groups = new Map()
    for (const row of repository.listComponents()) {
      if (!groups.has(row.comboId)) groups.set(row.comboId, [])
      groups.get(row.comboId).push(row)
    }
    return repository.list().map(combo => view(combo, groups.get(combo.id) ?? []))
  }

  function readComposition(rows) {
    validate(Array.isArray(rows), text('combos.choose_the_products_included_in_the_bundle'), 'components')
    const byId = new Map()
    for (const row of rows) {
      const id = readId(row?.itemId, 'components', text('combos.choose_a_product_in_each_row'))
      const previous = byId.get(id)
      const item = previous ?? repository.component(id)
      validate(item && !item.deleted, text('combos.choose_existing_products_other_bundles_cannot_be_included'), 'components')
      const quantity = readDecimal(row.quantity, 'components', text('combos.the_quantity_of_each_product'), item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      const total = (previous?.quantity ?? 0) + quantity
      validate(quantity > 0 && total <= MAX_STOCK, text('combos.enter_a_quantity_greater_than_zero_and_within_the_allowed_maximum'), 'components')
      byId.set(id, { ...item, quantity: total })
    }
    const components = [...byId.values()].sort((a, b) => a.itemId - b.itemId)
    validate(components.reduce((sum, row) => sum + row.quantity, 0) >= 2000, text('combos.add_at_least_two_units_in_total'), 'components')
    return components
  }

  function current(input) {
    if (input?.id === undefined) return null
    const combo = repository.get(readId(input.id, undefined, text('combos.choose_a_valid_bundle')))
    validate(combo && combo.revision === input.revision, text('combos.the_bundle_changed_refresh_inventory_and_try_again'))
    return combo
  }

  function calculate(input, previous) {
    const components = readComposition(input?.components)
    const discountMode = input.discountMode
    validate(discountMode === 'percent' || discountMode === 'fixed', text('combos.choose_a_valid_discount_type'), 'discount')
    const discountValue = readDecimal(input.discount, 'discount', text('combos.the_discount'), 2)
    validate(discountMode !== 'percent' || discountValue <= 10000, text('combos.enter_a_percentage_from_0_to_100'), 'discount')
    const computed = metrics(components)
    const oldRows = previous ? repository.getComponents(previous.id) : []
    const unchanged = previous && previous.discountMode === discountMode && previous.discountValue === discountValue &&
      oldRows.length === components.length && oldRows.every((row, index) =>
        row.itemId === components[index].itemId && row.quantity === components[index].quantity)
    if (unchanged && !input.reprice) return view(previous, components, computed)

    const discount = discountMode === 'fixed' ? BigInt(discountValue) : (computed.accrued * BigInt(discountValue) + 5000n) / 10000n
    validate(discount <= computed.accrued, text('combos.the_discount_exceeds_the_combined_price'), 'discount')
    const price = computed.accrued - discount
    validate(price <= MAX_MONEY && discount <= MAX_MONEY && computed.cost <= MAX_MONEY,
      text('combos.the_bundle_amounts_exceed_the_allowed_maximum'))
    return view({ ...previous, active: previous?.active ?? true, price: Number(price),
      discount: Number(discount), discountMode, discountValue }, components, computed)
  }

  function save(input) {
    return resultOf(() => inventory.transaction(() => {
      const previous = current(input)
      const name = readText(input?.name, 'name', text('combos.the_bundle_name'), 120)
      let sku = readText(input?.sku ?? '', 'sku', text('combos.the_code'), 64, false) || previous?.sku
      if (!sku) {
        do { sku = 'SKU-' + randomUUID().slice(0, 13).toUpperCase() } while (inventory.hasSku(normalized(sku)))
      }
      const skuKey = normalized(sku)
      validate((previous && normalized(previous.sku) === skuKey) || !inventory.hasSku(skuKey),
        text('combos.the_code_already_belongs_to_another_product_or_bundle'), 'sku')
      const data = calculate(input, previous)
      validate(input.expectedPrice === undefined || input.expectedPrice === data.price,
        text('combos.the_calculated_price_changed_review_the_amounts_and_save_again'))
      const categoryId = inventory.getOrCreateComboCategory().id
      const fields = { name, categoryId, measureId: 1, brand: '', active: Number(data.active) }
      const product = previous ? inventory.updateProduct(previous.productId, fields) : inventory.addProduct({ ...fields, isCombo: 1 })
      const itemFields = { sku, skuKey, priceCents: data.price, costCents: 0, stockUnits: 0, minimumUnits: 0,
        name: null, brand: null, categoryId: null, measureId: null, formatId: null, formatReference: null }
      const item = previous ? inventory.updateItem(previous.id, itemFields) : inventory.addItem({ ...itemFields, productId: product.id })
      repository.save(item.id, data.discountMode, data.discountValue, data.discount, data.components)
      return get(item.id)
    }))
  }

  function changeState(input, remove) {
    return resultOf(() => inventory.transaction(() => {
      const combo = current(input)
      validate(combo, text('combos.the_bundle_is_unavailable'))
      if (remove) {
        inventory.deleteItem(combo.id)
        inventory.deleteProduct(combo.productId)
      } else {
        validate(typeof input.active === 'boolean', text('common.choose_a_valid_status'))
        inventory.setItemActive(combo.id, Number(input.active))
        inventory.setProductActive(combo.productId, Number(input.active))
      }
      return true
    }))
  }

  return {
    get, list, save,
    inventory: () => inventory.transaction(() => ({ combos: list(), products: repository.choices().map(row => ({ ...row, name: label(row) })) }), false),
    preview: input => resultOf(() => inventory.transaction(() => calculate(input, current(input)), false)),
    setActive: input => changeState(input, false), delete: input => changeState(input, true),
  }
}

module.exports = { createCombosService }
