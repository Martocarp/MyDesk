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
    if (row.deleted) reason ||= `Se eliminó ${label(row)}. Cambiá la composición.`
    else if (!row.active) reason ||= `${label(row)} está inactivo.`
  }
  if (!reason && available === 0) reason = 'Stock insuficiente de los componentes.'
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
    reason: combo.active ? reason : 'El combo está inactivo.',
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
    validate(Array.isArray(rows), 'Elegí los productos que componen el combo.', 'components')
    const byId = new Map()
    for (const row of rows) {
      const id = readId(row?.itemId, 'components', 'Elegí un producto en cada fila.')
      const previous = byId.get(id)
      const item = previous ?? repository.component(id)
      validate(item && !item.deleted, 'Elegí productos existentes. No se pueden incluir otros combos.', 'components')
      const quantity = readDecimal(row.quantity, 'components', 'la cantidad de cada producto', item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      const total = (previous?.quantity ?? 0) + quantity
      validate(quantity > 0 && total <= MAX_STOCK, 'Ingresá una cantidad mayor a cero y dentro del máximo admitido.', 'components')
      byId.set(id, { ...item, quantity: total })
    }
    const components = [...byId.values()].sort((a, b) => a.itemId - b.itemId)
    validate(components.reduce((sum, row) => sum + row.quantity, 0) >= 2000, 'Agregá al menos dos unidades en total.', 'components')
    return components
  }

  function current(input) {
    if (input?.id === undefined) return null
    const combo = repository.get(readId(input.id, undefined, 'Elegí un combo válido.'))
    validate(combo && combo.revision === input.revision, 'El combo cambió. Actualizá Inventario y volvé a intentar.')
    return combo
  }

  function calculate(input, previous) {
    const components = readComposition(input?.components)
    const discountMode = input.discountMode
    validate(discountMode === 'percent' || discountMode === 'fixed', 'Elegí un tipo de descuento válido.', 'discount')
    const discountValue = readDecimal(input.discount, 'discount', 'el descuento', 2)
    validate(discountMode !== 'percent' || discountValue <= 10000, 'Ingresá un porcentaje del 0 al 100 %.', 'discount')
    const computed = metrics(components)
    const oldRows = previous ? repository.getComponents(previous.id) : []
    const unchanged = previous && previous.discountMode === discountMode && previous.discountValue === discountValue &&
      oldRows.length === components.length && oldRows.every((row, index) =>
        row.itemId === components[index].itemId && row.quantity === components[index].quantity)
    if (unchanged && !input.reprice) return view(previous, components, computed)

    const discount = discountMode === 'fixed' ? BigInt(discountValue) : (computed.accrued * BigInt(discountValue) + 5000n) / 10000n
    validate(discount <= computed.accrued, 'El descuento supera el precio acumulado.', 'discount')
    const price = computed.accrued - discount
    validate(price <= MAX_MONEY && discount <= MAX_MONEY && computed.cost <= MAX_MONEY,
      'Los importes del combo superan el máximo admitido.')
    return view({ ...previous, active: previous?.active ?? true, price: Number(price),
      discount: Number(discount), discountMode, discountValue }, components, computed)
  }

  function save(input) {
    return resultOf(() => inventory.transaction(() => {
      const previous = current(input)
      const name = readText(input?.name, 'name', 'el nombre del combo', 120)
      let sku = readText(input?.sku ?? '', 'sku', 'el código', 64, false) || previous?.sku
      if (!sku) {
        do { sku = 'SKU-' + randomUUID().slice(0, 13).toUpperCase() } while (inventory.hasSku(normalized(sku)))
      }
      const skuKey = normalized(sku)
      validate((previous && normalized(previous.sku) === skuKey) || !inventory.hasSku(skuKey),
        'El código ya pertenece a otro producto o combo.', 'sku')
      const data = calculate(input, previous)
      validate(input.expectedPrice === undefined || input.expectedPrice === data.price,
        'Cambió el precio calculado. Revisá los importes y volvé a guardar.')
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
      validate(combo, 'El combo no está disponible.')
      if (remove) {
        inventory.deleteItem(combo.id)
        inventory.deleteProduct(combo.productId)
      } else {
        validate(typeof input.active === 'boolean', 'Elegí un estado válido.')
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
