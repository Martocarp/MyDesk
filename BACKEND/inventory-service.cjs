const { validate, readText, readDecimal, readId, ValidationError } = require('./validation.cjs')
const { operationKey } = require('./commercial-values.cjs')

const key = (value) => value.toLocaleLowerCase('es')
const MAX_STOCK = 9999999999999
const MAX_MONEY = 999999999999

function itemView(item) {
  const { costCents, priceCents, stockUnits, minimumUnits, ...details } = item
  return {
    ...details, active: Boolean(item.active), cost: costCents / 100, price: priceCents / 100,
    stock: stockUnits / 1000, minimumStock: minimumUnits / 1000,
    margin: priceCents ? (priceCents - costCents) * 100 / priceCents : null,
  }
}

function productView(product, items) {
  const variants = items.map(itemView)
  const simple = product.attributeOne ? {} : variants[0]
  return { ...simple, ...product, active: Boolean(product.active), items: variants }
}

const conflicts = {
  'inventory_categories.name_key': { message: 'Ya existe una categoría con ese nombre.', field: 'name' },
  'inventory_measures.name': { message: 'Ya existe una unidad con ese nombre.', field: 'name' },
  'inventory_items.sku_key': { message: 'El SKU ya pertenece a otro producto o variante.', field: 'sku' },
  'inventory_items.barcode': { message: 'El código de barras ya pertenece a otro producto o variante.', field: 'barcode' },
  'inventory_items.product_id, inventory_items.variant_key': { message: 'Hay una combinación de variantes duplicada.' },
}

function save(action) {
  try {
    return { ok: true, item: action() }
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, message: error.message, field: error.field }
    if (error.errcode === 2067) {
      const conflict = conflicts[error.message.replace('UNIQUE constraint failed: ', '')]
      if (conflict) return { ok: false, ...conflict }
    }
    throw error
  }
}

function readStock(value, field, label, fractional) {
  const units = readDecimal(value, field, label, fractional ? 3 : 0)
  return fractional ? units : units * 1000
}

function weightedCost(before, quantity, acquisitionCost) {
  const total = BigInt(before.stockUnits + quantity)
  const value = BigInt(before.stockUnits) * BigInt(before.costCents) + BigInt(quantity) * BigInt(acquisitionCost)
  return Number((value + total / 2n) / total)
}

function readPrice(input, costCents) {
  if (input.priceMode !== 'margin') {
    return readDecimal(input.price, 'price', 'el precio de venta', 2)
  }
  const margin = typeof input.margin === 'string' && /^-?\d{1,9}(?:[.,]\d{1,2})?$/.test(input.margin.trim())
    ? Math.round(Number(input.margin.trim().replace(',', '.')) * 100)
    : NaN
  validate(Number.isSafeInteger(margin) && margin < 10000 && (costCents > 0 || margin === 0),
    'Ingresá un margen inferior al 100 % y un costo válido.', 'margin')
  const divisor = BigInt(10000 - margin)
  const price = Number((BigInt(costCents) * 10000n + divisor / 2n) / divisor)
  validate(price <= MAX_MONEY && (price > 0 || costCents === 0), 'El margen produce un precio fuera del rango válido.', 'margin')
  return price
}

function createInventoryService(repository) {
  function list() {
    const { categories, measures, products, items } = repository.list()
    const groups = new Map(products.map(({ id }) => [id, []]))
    for (const item of items) groups.get(item.productId).push(item)
    return { categories, measures, products: products.map((product) => productView(product, groups.get(product.id))) }
  }

  function saveMeasure(input) {
    return save(() => {
      const name = readText(input?.name, 'name', 'la unidad de medida', 40)
      return repository.addMeasure(name, Number(input.fractional === true))
    })
  }

  function saveCategory(input) {
    return save(() => {
      const name = readText(input?.name, 'name', 'el nombre', 100)
      if (input.id === undefined) return repository.addCategory(name, key(name))
      return repository.transaction(() => {
        const id = readId(input.id, undefined, 'La categoría seleccionada no es válida.')
        const category = repository.findCategory(id)
        validate(category, 'La categoría ya no está disponible.')
        const active = input.active === undefined ? category.active : Number(input.active === true)
        validate(active || !repository.hasActiveProducts(id), 'Mové o desactivá sus productos activos antes de desactivar la categoría.')
        return repository.renameCategory(id, name, key(name), active)
      })
    })
  }

  function saveItem(input, product, measure, previous) {
    validate(input && typeof input === 'object', 'La variante no es válida.')
    const valueOne = product.attributeOne ? readText(input.valueOne, 'valueOne', 'el primer valor de variante', 40) : ''
    const valueTwo = product.attributeTwo ? readText(input.valueTwo, 'valueTwo', 'el segundo valor de variante', 40) : ''
    const sku = readText(input.sku, 'sku', 'el SKU', 64)
    const costCents = readDecimal(input.cost, 'cost', 'el costo', 2)
    const item = {
      productId: product.id, valueOne, valueTwo, variantKey: JSON.stringify([key(valueOne), key(valueTwo)]),
      sku, skuKey: key(sku), barcode: readText(input.barcode ?? '', 'barcode', 'el código de barras', 64, false) || null,
      costCents, priceCents: readPrice(input, costCents),
      stockUnits: readStock(input.stock, 'stock', 'el stock', measure.fractional),
      minimumUnits: readStock(input.minimumStock, 'minimumStock', 'el stock mínimo', measure.fractional),
      active: Number(input.active !== false),
    }
    if (!previous) {
      const created = repository.addItem(item)
      repository.recordMovement('initial', null, created, 'Alta de inventario')
      return
    }
    const changed = previous.costCents !== item.costCents || previous.stockUnits !== item.stockUnits
    const reason = changed ? readText(input.reason ?? '', 'reason', 'el motivo del ajuste', 250) : null
    const updated = repository.updateItem(previous.id, item)
    if (changed) repository.recordMovement('adjustment', previous, updated, reason)
  }

  function saveProduct(input) {
    return save(() => repository.transaction(() => {
      const categoryId = readId(input?.categoryId, 'categoryId', 'Elegí una categoría.')
      const previous = input.id === undefined ? null : repository.findProduct(readId(input.id, undefined, 'El producto no es válido.'))
      validate(input.id === undefined || previous, 'El producto ya no está disponible.')
      validate(!previous || previous.revision === input.revision, 'Este producto cambió. Volvé a Inventario y abrilo de nuevo para editarlo.')
      const measure = repository.findMeasure(readId(input.measureId ?? previous?.measureId ?? 2,
        'measureId', 'Elegí una unidad de medida.'))
      validate(measure, 'La unidad de medida ya no está disponible.', 'measureId')
      const productInput = {
        categoryId, measureId: measure.id, name: readText(input.name, 'name', 'el nombre', 120),
        description: readText(input.description ?? '', 'description', 'la descripción', 1000, false),
        brand: readText(input.brand ?? '', 'brand', 'la marca', 80, false),
        attributeOne: readText(input.attributeOne ?? '', 'attributeOne', 'el nombre del primer atributo', 40, false),
        attributeTwo: readText(input.attributeTwo ?? '', 'attributeTwo', 'el nombre del segundo atributo', 40, false),
        active: Number(input.active ?? Boolean(previous?.active ?? 1)),
      }
      validate(productInput.active === 0 || productInput.active === 1, 'El estado del producto no es válido.')
      const category = repository.findCategory(categoryId)
      validate(category && (category.active || !productInput.active), 'Elegí una categoría activa.', 'categoryId')
      validate(!productInput.attributeTwo || (productInput.attributeOne && key(productInput.attributeOne) !== key(productInput.attributeTwo)),
        'Asigná nombres distintos a los atributos.', 'attributeTwo')
      const oldItems = previous ? repository.findItems(previous.id) : []
      const drafts = input.items ?? [{ ...input, id: oldItems[0]?.id, active: true }]
      validate(Array.isArray(drafts) && drafts.length >= 1 && drafts.length <= 100, 'Cargá entre 1 y 100 variantes.')
      validate(productInput.attributeOne || drafts.length === 1, 'Un producto simple tiene un solo SKU.')
      if (previous && Boolean(previous.attributeOne) !== Boolean(productInput.attributeOne)) {
        validate(oldItems.every(item => item.stockUnits === 0), 'El stock debe quedar en cero antes de cambiar el tipo de producto.')
      }
      if (previous && previous.measureId !== measure.id) {
        const oldMeasure = repository.findMeasure(previous.measureId)
        validate(oldMeasure.fractional === measure.fractional || oldItems.every(item => item.stockUnits === 0),
          'El stock debe quedar en cero antes de cambiar el tipo de cantidad.', 'measureId')
      }
      const byId = new Map(oldItems.map(item => [item.id, item]))
      const product = previous ? repository.updateProduct(previous.id, productInput) : repository.addProduct(productInput)
      for (const draft of drafts) {
        const old = draft?.id === undefined ? null : byId.get(draft.id)
        validate(draft?.id === undefined || old, 'La variante no pertenece al producto o está repetida.')
        saveItem(draft, product, measure, old)
        if (old) byId.delete(old.id)
      }
      validate(byId.size === 0, 'Conservá las variantes existentes. Podés desactivarlas desde su formulario.')
      return productView(product, repository.findItems(product.id))
    }))
  }

  function restock(input) {
    return save(() => repository.transaction(() => {
      const itemId = readId(input?.itemId, undefined, 'Elegí un producto o variante.')
      const reference = operationKey(input.operationKey)
      const item = repository.findItem(itemId)
      const product = item && repository.findProduct(item.productId)
      const existing = repository.findMovement(reference)
      if (existing) {
        validate(existing.itemId === itemId, 'El identificador de la operación ya se usó.')
        return productView(product, repository.findItems(product.id))
      }
      validate(product?.active && item.active, 'Elegí un producto o variante activa.')
      const measure = repository.findMeasure(product.measureId)
      const quantity = readStock(input.quantity, 'quantity', 'la cantidad ingresada', measure.fractional)
      const stock = item.stockUnits + quantity
      validate(quantity > 0 && stock <= MAX_STOCK, 'Ingresá una cantidad positiva dentro del límite de stock.', 'quantity')
      const cost = readDecimal(input.cost, 'cost', 'el costo de adquisición', 2)
      const reason = readText(input.reason, 'reason', 'el motivo de reposición', 250)
      const updated = repository.updateStock(itemId, stock, weightedCost(item, quantity, cost), true)
      repository.recordMovement('restock', item, updated, reason, cost, reference)
      return productView(repository.findProduct(product.id), repository.findItems(product.id))
    }))
  }

  function history(input) {
    return save(() => repository.history(
      readId(input?.itemId, undefined, 'Elegí un producto o variante.'),
      readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página seleccionada no es válida.'),
    ))
  }

  return { list, saveCategory, saveProduct, saveMeasure, restock, history }
}

module.exports = { createInventoryService }
