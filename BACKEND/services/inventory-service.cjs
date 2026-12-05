const { randomBytes } = require('node:crypto')
const { validate, readText, readDecimal, readId, ValidationError } = require('../validators/validation.cjs')
const { operationKey } = require('../utils/commercial-values.cjs')

const key = (value) => value.normalize('NFC').toLocaleLowerCase('es')
const MAX_STOCK = 9999999999999
const MAX_MONEY = 999999999999

function itemView(item) {
  const { costCents, priceCents, stockUnits, minimumUnits, formatReference, ...details } = item
  return {
    ...details, active: Boolean(item.active), cost: costCents / 100, price: priceCents / 100,
    stock: stockUnits / 1000, minimumStock: minimumUnits / 1000,
    formatReference: formatReference === null ? null : formatReference / 1000,
    margin: priceCents ? (priceCents - costCents) * 100 / priceCents : null,
  }
}

function productView(product, items) {
  const entries = items.map(itemView)
  const simple = product.attributeOne ? {} : entries[0]
  return { ...simple, ...product, active: Boolean(product.active), items: entries }
}

const conflicts = {
  'inventory_categories.name_key': { message: 'Ya existe una categoría con ese nombre.', field: 'categoryId' },
  'inventory_items.sku_key': { message: 'El código ya pertenece a otro producto.', field: 'sku' },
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
    const { categories, formats, products, items } = repository.list()
    const groups = new Map(products.map(({ id }) => [id, []]))
    for (const item of items) groups.get(item.productId).push(item)
    return { categories, formats, products: products.map((product) => productView(product, groups.get(product.id))) }
  }

  function page(input) {
    return save(() => repository.transaction(() => {
      const query = readText(input?.query ?? '', 'query', 'la búsqueda', 120, false)
      const category = input?.category == null ? null : readId(input.category, 'category', 'La categoría no es válida.')
      const status = input?.status ?? 'all'
      const skip = input?.skip ?? 0
      validate(['all', 'active', 'inactive'].includes(status) && Number.isSafeInteger(skip) && skip >= 0,
        'Los filtros del inventario no son válidos.')
      const { rows, counts } = repository.page({ query, category, status: status === 'all' ? null : Number(status === 'active'), skip })
      return { ...repository.options(), products: rows.slice(0, 60).map(itemView), counts, hasMore: rows.length > 60 }
    }, false))
  }

  function addCategory(value, field) {
    const name = readText(value, field, 'el nombre de la categoría', 100)
    return repository.addCategory(name, key(name))
  }

  function saveCategory(input) {
    return save(() => repository.transaction(() => {
      if (input?.id === undefined) return addCategory(input?.name, 'name')
      const name = readText(input.name, 'name', 'el nombre', 100)
      const id = readId(input.id, undefined, 'La categoría seleccionada no es válida.')
      const category = repository.findCategory(id)
      validate(category, 'La categoría ya no está disponible.')
      validate(category.active, 'Reactivá la categoría antes de editarla.')
      return repository.renameCategory(id, name, key(name))
    }))
  }

  function generateSku() {
    let sku
    do {
      sku = 'SKU-' + randomBytes(6).toString('hex').toUpperCase()
    } while (repository.hasSku(key(sku)))
    return sku
  }

  function readFormat(input, previous) {
    let formatId = input.formatId === undefined ? previous?.formatId ?? null : input.formatId
    if (input.formatName !== undefined) {
      const name = readText(input.formatName, 'formatName', 'el nombre del formato', 40)
        .replace(/\s+/gu, ' ').toLocaleUpperCase('es')
      validate(name.length <= 40, 'Usá hasta 40 caracteres para el formato.', 'formatName')
      formatId = repository.getOrCreateFormat(name, key(name)).id
    }
    if (formatId !== null) {
      validate(repository.findFormat(readId(formatId, 'formatId', 'Elegí un formato válido.')),
        'El formato ya no está disponible.', 'formatId')
    }
    const reference = input.formatReference
    const formatReference = reference === undefined ? previous?.formatReference ?? null
      : typeof reference === 'string' && !reference.trim() ? null : readDecimal(reference, 'formatReference', 'la referencia del formato', 3)
    validate(formatReference === null || (formatId && formatReference > 0),
      'Elegí un formato e ingresá una referencia mayor a cero.', 'formatReference')
    return { formatId, formatReference }
  }

  function findProductForWrite(input) {
    const id = readId(input.id, undefined, 'Elegí un producto válido.')
    const product = repository.findProduct(id)
    validate(product && product.revision === input.revision,
      'El producto cambió. Actualizá Inventario y volvé a intentar.')
    return product
  }

  function saveProduct(input) {
    return save(() => repository.transaction(() => {
      validate(input && typeof input === 'object', 'El producto no es válido.')
      validate(!input.variable && !input.attributeOne && !input.attributeTwo && input.items === undefined,
      'Registrá cada presentación como un producto independiente.')
      if (input.id !== undefined && input.operationKey !== undefined &&
          repository.checkRequest('inventory-edit', operationKey(input.operationKey), input, false)) {
        const original = repository.findProduct(input.id)
        validate(original, 'El ajuste ya se registró. Consultá el historial del producto.')
        return productView(original, repository.findItems(original.id))
      }
      const previous = input.id === undefined ? null : findProductForWrite(input)
      const requestedItemId = input.itemId
      const old = requestedItemId === undefined ? previous && repository.findItems(previous.id)[0]
        : repository.findItem(readId(requestedItemId, undefined, 'Elegí un producto válido.'))
      validate(!previous ? !old : old?.productId === previous.id && !old.retired &&
        (!previous.attributeOne || requestedItemId !== undefined), 'Este producto no se puede editar.')
      const legacy = Boolean(previous?.attributeOne)
      if (previous) {
        const currentCategory = repository.findCategory(old.categoryId ?? previous.categoryId)
        validate(previous.active && old.active && currentCategory?.active, 'Reactivá el producto y su categoría antes de editarlo.')
      }
      const category = input.categoryName === undefined
        ? repository.findCategory(readId(input.categoryId, 'categoryId', 'Elegí una categoría.'))
        : addCategory(input.categoryName, 'categoryName')
      validate(category?.active, 'Elegí una categoría activa.', 'categoryId')
      const previousMeasureId = old?.measureId ?? previous?.measureId
      const measure = repository.findMeasure(readId(input.measureId ?? previousMeasureId ?? 2,
        'stock', 'La unidad de stock no es válida.'))
      validate(measure, 'La unidad de stock ya no está disponible.', 'stock')
      if (old?.stockUnits && measure.id !== previousMeasureId) {
        validate(measure.fractional === repository.findMeasure(previousMeasureId).fractional,
          'El stock debe quedar en cero antes de cambiar el tipo de cantidad.', 'stock')
      }
      const name = readText(input.name, 'name', 'el nombre', 120)
      const previousBrand = old?.brand ?? previous?.brand ?? ''
      const brand = input.brand === undefined ? previousBrand : readText(input.brand, 'brand', 'la marca', 80, false)
      const fields = { categoryId: category.id, measureId: measure.id, name, brand, active: 1 }
      const sku = readText(input.sku ?? '', 'sku', 'el código', 64, false) || old?.sku || generateSku()
      const costCents = readDecimal(input.cost, 'cost', 'el costo', 2)
      const stockUnits = readStock(input.stock, 'stock', 'el stock', measure.fractional)
      const changed = old && (old.costCents !== costCents || old.stockUnits !== stockUnits)
      const reason = changed ? readText(input.reason ?? '', 'reason', 'el motivo del ajuste', 250) : null
      const item = {
        sku, skuKey: key(sku), costCents, stockUnits,
        priceCents: readPrice(input, costCents),
        minimumUnits: readStock(input.minimumStock, 'minimumStock', 'el stock mínimo', measure.fractional),
        name: legacy ? (name === (old.name ?? previous.name) ? old.name : name) : old?.name ?? null,
        brand: legacy && brand !== previousBrand ? brand : old?.brand ?? null,
        categoryId: legacy && category.id !== previous.categoryId ? category.id : null,
        measureId: legacy && measure.id !== previous.measureId ? measure.id : null,
        ...readFormat(input, old),
      }
      const product = previous ? (legacy ? previous : repository.updateProduct(previous.id, fields)) : repository.addProduct(fields)
      const savedItem = old ? repository.updateItem(old.id, item) : repository.addItem({ ...item, productId: product.id })
      if (legacy) repository.bumpProduct(product.id)
      if (changed) repository.recordMovement('adjustment', old, savedItem, reason)
      if (!old && savedItem.stockUnits) repository.recordMovement('initial', null, savedItem, 'Alta de inventario')
      return productView(legacy ? repository.findProduct(product.id) : product, repository.findItems(product.id))
    }))
  }

  function restock(input) {
    return save(() => repository.transaction(() => {
      const itemId = readId(input?.itemId, undefined, 'Elegí un producto.')
      const reference = operationKey(input.operationKey)
      const item = repository.findItem(itemId)
      validate(item, 'El producto ya no está disponible.')
      const product = repository.findProduct(item.productId)
      const existing = repository.findMovement(reference)
      repository.checkRequest('restock', reference, input, existing)
      if (existing) {
        validate(existing.itemId === itemId, 'El identificador de la operación ya se usó.')
        return productView(product, repository.findItems(product.id))
      }
      validate(product?.active && item.active, 'Elegí un producto activo.')
      const category = repository.findCategory(item.categoryId ?? product.categoryId)
      validate(category?.active, 'Elegí un producto activo.')
      const measure = repository.findMeasure(item.measureId ?? product.measureId)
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
      readId(input?.itemId, undefined, 'Elegí un producto.'),
      readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página seleccionada no es válida.'),
    ))
  }

  function setActive(input) {
    return save(() => repository.transaction(() => {
      const type = input?.type
      validate(type === 'category' || type === 'product', 'Elegí un registro válido.')
      validate(typeof input.active === 'boolean', 'Elegí si querés activar o desactivar el registro.')
      const active = Number(input.active)
      const id = readId(input.id, undefined, 'Elegí un registro válido.')
      if (type === 'category') {
        validate(repository.findCategory(id), 'La categoría ya no está disponible.')
        repository.setCategoryActive(id, active)
        return
      }
      const product = repository.findProduct(id)
      const item = repository.findItem(readId(input.itemId, undefined, 'Elegí un producto válido.'))
      validate(product && item?.productId === id, 'El producto ya no está disponible.')
      const category = repository.findCategory(item.categoryId ?? product.categoryId)
      validate(category?.active, 'Reactivá primero la categoría de este producto.')
      if (Boolean(product.active && item.active) === input.active) return
      const siblings = repository.findItems(id).filter(entry => entry.id !== item.id && entry.active)
      if (active && !product.active) {
        // En bases anteriores, la baja del padre podía ocultar varias presentaciones.
        for (const sibling of siblings) repository.setItemActive(sibling.id, 0)
      }
      repository.setItemActive(item.id, active)
      repository.setProductActive(id, Number(active || siblings.length > 0))
    }))
  }

  function deletionPlan(type, input) {
    validate(type === 'product' || type === 'category', 'Elegí qué querés eliminar.')
    const id = readId(input?.id, undefined, 'Elegí un registro válido.')
    const category = type === 'category' ? repository.findCategory(id) : null
    const product = type === 'product' ? repository.findProduct(id) : null
    validate(category || product, 'El registro ya no está disponible.')
    const selected = product && repository.findItem(readId(input.itemId, undefined, 'Elegí un producto válido.'))
    validate(!product || selected?.productId === id, 'El producto ya no está disponible.')
    const name = category?.name ?? [selected.name ?? product.name, selected.valueOne, selected.valueTwo].filter(Boolean).join(' · ')
    const groups = (category ? repository.categoryProducts(id) : [product]).map(parent => {
      const items = repository.findItems(parent.id)
      const isAffected = item => category ? (item.categoryId ?? parent.categoryId) === id : item.id === selected.id
      const affected = items.filter(isAffected).map(item => ({ id: item.id, stockUnits: item.stockUnits }))
      return {
        id: parent.id, revision: parent.revision, affected, wholeProduct: affected.length === items.length,
      }
    })
    const affected = groups.flatMap(group => group.affected)
    const summary = {
      name, count: affected.length, stock: selected ? selected.stockUnits / 1000 : null,
      stockedCount: affected.filter(item => item.stockUnits > 0).length,
      confirmation: JSON.stringify([type, id, name, category?.active, groups]),
    }
    return { id, groups, summary }
  }

  function previewDeletion(input) {
    return save(() => repository.transaction(() => deletionPlan(input?.type, input).summary, false))
  }

  function confirmDeletion(type, input) {
    return save(() => repository.transaction(() => {
      const { id, groups, summary } = deletionPlan(type, input)
      validate(input?.confirmation === summary.confirmation,
        'El registro o su stock cambió. Cerrá el aviso y volvé a abrir la confirmación.')
      for (const group of groups) {
        for (const item of group.affected) repository.deleteItem(item.id)
        if (group.wholeProduct) repository.deleteProduct(group.id)
        else repository.bumpProduct(group.id)
      }
      if (type === 'category') repository.deleteCategory(id)
    }))
  }

  return {
    list, page, options: repository.options, saveCategory, saveProduct, restock, history, setActive, previewDeletion,
    deleteProduct: input => confirmDeletion('product', input),
    deleteCategory: input => confirmDeletion('category', input),
  }
}

module.exports = { createInventoryService }
