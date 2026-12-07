const { text } = require('../utils/i18n.cjs')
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
  'inventory_categories.name_key': { message: text('inventory.a_category_with_that_name_already_exists'), field: 'categoryId' },
  'inventory_items.sku_key': { message: text('inventory.the_code_already_belongs_to_another_product'), field: 'sku' },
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
    return readDecimal(input.price, 'price', text('inventory.the_selling_price'), 2)
  }
  const margin = typeof input.margin === 'string' && /^-?\d{1,9}(?:[.,]\d{1,2})?$/.test(input.margin.trim())
    ? Math.round(Number(input.margin.trim().replace(',', '.')) * 100)
    : NaN
  validate(Number.isSafeInteger(margin) && margin < 10000 && (costCents > 0 || margin === 0),
    text('inventory.enter_a_margin_below_100_and_a_valid_cost'), 'margin')
  const divisor = BigInt(10000 - margin)
  const price = Number((BigInt(costCents) * 10000n + divisor / 2n) / divisor)
  validate(price <= MAX_MONEY && (price > 0 || costCents === 0), text('inventory.the_margin_produces_a_price_outside_the_valid_range'), 'margin')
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
      const query = readText(input?.query ?? '', 'query', text('common.the_search_query'), 120, false)
      const category = input?.category == null ? null : readId(input.category, 'category', text('inventory.invalid_category'))
      const status = input?.status ?? 'all'
      const skip = input?.skip ?? 0
      validate(['all', 'active', 'inactive'].includes(status) && Number.isSafeInteger(skip) && skip >= 0,
        text('inventory.invalid_inventory_filters'))
      const { rows, counts } = repository.page({ query, category, status: status === 'all' ? null : Number(status === 'active'), skip })
      return { ...repository.options(), products: rows.slice(0, 60).map(itemView), counts, hasMore: rows.length > 60 }
    }, false))
  }

  function addCategory(value, field) {
    const name = readText(value, field, text('inventory.the_category_name'), 100)
    return repository.addCategory(name, key(name))
  }

  function saveCategory(input) {
    return save(() => repository.transaction(() => {
      if (input?.id === undefined) return addCategory(input?.name, 'name')
      const name = readText(input.name, 'name', text('inventory.the_name'), 100)
      const id = readId(input.id, undefined, text('inventory.the_selected_category_is_invalid'))
      const category = repository.findCategory(id)
      validate(category, text('inventory.the_category_is_no_longer_available'))
      validate(category.active, text('inventory.reactivate_the_category_before_editing_it'))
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
      const name = readText(input.formatName, 'formatName', text('inventory.the_format_name'), 40)
        .replace(/\s+/gu, ' ').toLocaleUpperCase('es')
      validate(name.length <= 40, text('inventory.use_up_to_40_characters_for_the_format'), 'formatName')
      formatId = repository.getOrCreateFormat(name, key(name)).id
    }
    if (formatId !== null) {
      validate(repository.findFormat(readId(formatId, 'formatId', text('inventory.choose_a_valid_format'))),
        text('inventory.the_format_is_no_longer_available'), 'formatId')
    }
    const reference = input.formatReference
    const formatReference = reference === undefined ? previous?.formatReference ?? null
      : typeof reference === 'string' && !reference.trim() ? null : readDecimal(reference, 'formatReference', text('inventory.the_format_reference'), 3)
    validate(formatReference === null || (formatId && formatReference > 0),
      text('inventory.choose_a_format_and_enter_a_reference_greater_than_zero'), 'formatReference')
    return { formatId, formatReference }
  }

  function findProductForWrite(input) {
    const id = readId(input.id, undefined, text('inventory.choose_a_valid_product'))
    const product = repository.findProduct(id)
    validate(product && product.revision === input.revision,
      text('inventory.the_product_changed_refresh_inventory_and_try_again'))
    return product
  }

  function saveProduct(input) {
    return save(() => repository.transaction(() => {
      validate(input && typeof input === 'object', text('inventory.invalid_product'))
      validate(!input.variable && !input.attributeOne && !input.attributeTwo && input.items === undefined,
      text('inventory.register_each_presentation_as_a_separate_product'))
      if (input.id !== undefined && input.operationKey !== undefined &&
          repository.checkRequest('inventory-edit', operationKey(input.operationKey), input, false)) {
        const original = repository.findProduct(input.id)
        validate(original, text('inventory.the_adjustment_has_already_been_recorded_check_the_product_history'))
        return productView(original, repository.findItems(original.id))
      }
      const previous = input.id === undefined ? null : findProductForWrite(input)
      const requestedItemId = input.itemId
      const old = requestedItemId === undefined ? previous && repository.findItems(previous.id)[0]
        : repository.findItem(readId(requestedItemId, undefined, text('inventory.choose_a_valid_product')))
      validate(!previous ? !old : old?.productId === previous.id && !old.retired &&
        (!previous.attributeOne || requestedItemId !== undefined), text('inventory.this_product_cannot_be_edited'))
      const legacy = Boolean(previous?.attributeOne)
      if (previous) {
        const currentCategory = repository.findCategory(old.categoryId ?? previous.categoryId)
        validate(previous.active && old.active && currentCategory?.active, text('inventory.reactivate_the_product_and_its_category_before_editing_it'))
      }
      const category = input.categoryName === undefined
        ? repository.findCategory(readId(input.categoryId, 'categoryId', text('inventory.choose_a_category')))
        : addCategory(input.categoryName, 'categoryName')
      validate(category?.active, text('inventory.choose_an_active_category'), 'categoryId')
      const previousMeasureId = old?.measureId ?? previous?.measureId
      const measure = repository.findMeasure(readId(input.measureId ?? previousMeasureId ?? 2,
        'stock', text('inventory.invalid_stock_unit')))
      validate(measure, text('inventory.the_stock_unit_is_no_longer_available'), 'stock')
      if (old?.stockUnits && measure.id !== previousMeasureId) {
        validate(measure.fractional === repository.findMeasure(previousMeasureId).fractional,
          text('inventory.stock_must_be_zero_before_changing_the_quantity_type'), 'stock')
      }
      const name = readText(input.name, 'name', text('inventory.the_name'), 120)
      const previousBrand = old?.brand ?? previous?.brand ?? ''
      const brand = input.brand === undefined ? previousBrand : readText(input.brand, 'brand', text('inventory.the_brand'), 80, false)
      const fields = { categoryId: category.id, measureId: measure.id, name, brand, active: 1 }
      const sku = readText(input.sku ?? '', 'sku', text('combos.the_code'), 64, false) || old?.sku || generateSku()
      const costCents = readDecimal(input.cost, 'cost', text('inventory.the_cost'), 2)
      const stockUnits = readStock(input.stock, 'stock', text('inventory.the_stock_quantity'), measure.fractional)
      const changed = old && (old.costCents !== costCents || old.stockUnits !== stockUnits)
      const reason = changed ? readText(input.reason ?? '', 'reason', text('inventory.the_adjustment_reason'), 250) : null
      const item = {
        sku, skuKey: key(sku), costCents, stockUnits,
        priceCents: readPrice(input, costCents),
        minimumUnits: readStock(input.minimumStock, 'minimumStock', text('inventory.the_minimum_stock'), measure.fractional),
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
      const itemId = readId(input?.itemId, undefined, text('inventory.choose_a_product'))
      const reference = operationKey(input.operationKey)
      const item = repository.findItem(itemId)
      validate(item, text('inventory.the_product_is_no_longer_available'))
      const product = repository.findProduct(item.productId)
      const existing = repository.findMovement(reference)
      repository.checkRequest('restock', reference, input, existing)
      if (existing) {
        validate(existing.itemId === itemId, text('common.the_operation_id_has_already_been_used'))
        return productView(product, repository.findItems(product.id))
      }
      validate(product?.active && item.active, text('inventory.choose_an_active_product'))
      const category = repository.findCategory(item.categoryId ?? product.categoryId)
      validate(category?.active, text('inventory.choose_an_active_product'))
      const measure = repository.findMeasure(item.measureId ?? product.measureId)
      const quantity = readStock(input.quantity, 'quantity', text('inventory.the_entered_quantity'), measure.fractional)
      const stock = item.stockUnits + quantity
      validate(quantity > 0 && stock <= MAX_STOCK, text('inventory.enter_a_positive_quantity_within_the_stock_limit'), 'quantity')
      const cost = readDecimal(input.cost, 'cost', text('inventory.the_acquisition_cost'), 2)
      const reason = readText(input.reason, 'reason', text('inventory.the_restocking_reason'), 250)
      const updated = repository.updateStock(itemId, stock, weightedCost(item, quantity, cost), true)
      repository.recordMovement('restock', item, updated, reason, cost, reference)
      return productView(repository.findProduct(product.id), repository.findItems(product.id))
    }))
  }

  function history(input) {
    return save(() => repository.history(
      readId(input?.itemId, undefined, text('inventory.choose_a_product')),
      readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, text('inventory.invalid_selected_page')),
    ))
  }

  function setActive(input) {
    return save(() => repository.transaction(() => {
      const type = input?.type
      validate(type === 'category' || type === 'product', text('inventory.choose_a_valid_record'))
      validate(typeof input.active === 'boolean', text('inventory.choose_whether_to_activate_or_deactivate_the_record'))
      const active = Number(input.active)
      const id = readId(input.id, undefined, text('inventory.choose_a_valid_record'))
      if (type === 'category') {
        validate(repository.findCategory(id), text('inventory.the_category_is_no_longer_available'))
        repository.setCategoryActive(id, active)
        return
      }
      const product = repository.findProduct(id)
      const item = repository.findItem(readId(input.itemId, undefined, text('inventory.choose_a_valid_product')))
      validate(product && item?.productId === id, text('inventory.the_product_is_no_longer_available'))
      const category = repository.findCategory(item.categoryId ?? product.categoryId)
      validate(category?.active, text('inventory.reactivate_this_product_s_category_first'))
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
    validate(type === 'product' || type === 'category', text('inventory.choose_what_to_delete'))
    const id = readId(input?.id, undefined, text('inventory.choose_a_valid_record'))
    const category = type === 'category' ? repository.findCategory(id) : null
    const product = type === 'product' ? repository.findProduct(id) : null
    validate(category || product, text('inventory.the_record_is_no_longer_available'))
    const selected = product && repository.findItem(readId(input.itemId, undefined, text('inventory.choose_a_valid_product')))
    validate(!product || selected?.productId === id, text('inventory.the_product_is_no_longer_available'))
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
        text('inventory.the_record_or_its_stock_changed_close_the_notice_and_reopen_the_confirmatio'))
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
