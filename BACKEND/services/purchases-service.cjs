const { text } = require('../utils/i18n.cjs')
const { transaction } = require('../database/database.cjs')
const { createCapitalRepository } = require('./business-capital.cjs')
const { createPaymentMethods } = require('./payment-methods.cjs')
const { requireAvailableFunds } = require('./cash-service.cjs')
const { validate, readId, readText, readDecimal } = require('../validators/validation.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')
const { operationKey, roundRatio } = require('../utils/commercial-values.cjs')
const { createOperationRequests } = require('../utils/operation-requests.cjs')
const { localPeriod } = require('../utils/local-period.cjs')

const maxMoney = 999999999999
const maxStock = 9999999999999
const remaining = row => row.quantity - row.received - row.canceled
const lineTotal = (row, quantity = row.quantity) => roundRatio(BigInt(row.unitCost) * BigInt(quantity), 1000)
const productName = row => [row.name, row.valueOne, row.valueTwo].filter(Boolean).join(' · ')

function orderView(row) {
  return { ...row, supplier: JSON.parse(row.supplier), balance: Math.max(0, row.total - row.paid),
    refund: Math.max(0, row.paid - row.total), financial: row.paid > row.total ? 'refund' : row.paid < row.total ? 'pending' : 'paid' }
}

function distributeShipping(rows, shipping) {
  const useQuantity = rows.every(row => row.unitCost === 0)
  const weight = row => BigInt(row.quantity) * BigInt(useQuantity ? 1 : row.unitCost)
  const total = rows.reduce((sum, row) => sum + weight(row), 0n)
  let accumulated = 0n
  let assigned = 0
  return rows.map(row => {
    accumulated += weight(row)
    const next = roundRatio(BigInt(shipping) * accumulated, total)
    const share = next - assigned
    assigned = next
    return { ...row, shipping: share }
  })
}

function createPurchasesService(database, repository, inventory, catalog, cash) {
  const checkRequest = createOperationRequests(database)
  const methods = createPaymentMethods(database)
  const capital = createCapitalRepository(database)

  function getOrder(id) {
    const order = repository.order(readId(id, undefined, text('purchases.choose_a_valid_order')))
    validate(order, text('purchases.the_order_is_no_longer_available'))
    return orderView(order)
  }

  function detail(id) {
    return { ...getOrder(id), lines: repository.lines(id), receipts: repository.receipts(id),
      payments: repository.payments(id), events: repository.events(id) }
  }

  function supplierForWrite(input) {
    const supplier = repository.supplier(readId(input?.id, undefined, text('purchases.choose_a_valid_supplier')))
    validate(supplier && !supplier.deletedAt && supplier.revision === input.revision, text('purchases.the_supplier_changed_refresh_the_list'))
    return supplier
  }

  function saveSupplier(input) {
    return resultOf(() => transaction(database, () => {
      const fields = {
        name: readText(input?.name, 'name', text('purchases.the_supplier_name'), 120),
        phone: readText(input?.phone ?? '', 'phone', text('purchases.the_phone_number'), 50, false),
        email: readText(input?.email ?? '', 'email', text('purchases.the_email_address'), 160, false),
        taxId: readText(input?.taxId ?? '', 'taxId', text('purchases.the_tax_id_cuit'), 20, false),
        note: readText(input?.note ?? '', 'note', text('purchases.the_notes'), 1000, false),
      }
      validate(!fields.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email), text('purchases.enter_a_valid_email_address'), 'email')
      validate(!fields.taxId || /^(?:\d{11}|\d{2}-\d{8}-\d)$/.test(fields.taxId), text('purchases.enter_an_eleven_digit_cuit'), 'taxId')
      return repository.saveSupplier(input.id === undefined ? fields : { ...fields, id: supplierForWrite(input).id })
    }))
  }

  function supplierState(input, remove) {
    return resultOf(() => transaction(database, () => {
      const { id } = supplierForWrite(input)
      if (remove) repository.deleteSupplier(id)
      else {
        validate(typeof input.active === 'boolean', text('common.choose_a_valid_status'))
        repository.setSupplierActive(id, Number(input.active))
      }
      return true
    }))
  }

  function purchaseLines(input) {
    validate(Array.isArray(input) && input.length, text('purchases.add_at_least_one_product_to_the_order'))
    const seen = new Set()
    return input.map(row => {
      const itemId = readId(row?.itemId, undefined, text('inventory.choose_a_valid_product'))
      validate(!seen.has(itemId), text('purchases.the_order_contains_a_duplicate_product'))
      seen.add(itemId)
      const item = catalog.component(itemId)
      validate(item?.active && !item.deleted, text('purchases.choose_only_active_individual_products'))
      const quantity = readDecimal(row.quantity, 'quantity', text('purchases.the_quantity'), item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      validate(quantity > 0 && quantity <= maxStock, text('purchases.enter_a_quantity_greater_than_zero'))
      const unitCost = readDecimal(row.unitCost, 'unitCost', text('purchases.the_unit_cost'), 2)
      return { itemId, name: productName(item), brand: item.brand ?? '', sku: item.sku, fractional: item.fractional, quantity, unitCost }
    })
  }

  function recordPayments({ orderId, receiptId = null, total, entries, key, refund = false, sessionId }) {
    validate(total > 0, text('purchases.this_operation_has_no_outstanding_amount'))
    capital.requireReady()
    const session = cash.getActive()
    validate(session && (sessionId === undefined || sessionId === session.id), text('purchases.open_cash_or_refresh_the_session_before_recording_the_movement'))
    validate(Array.isArray(entries) && entries.length, text('purchases.choose_a_payment_method_and_enter_the_amount'))
    const spend = { cash: 0, transfer: 0 }
    const payments = entries.map(row => {
      const method = methods.find(row?.method)
      validate(method?.active && ['cash', 'transfer'].includes(method.ledgerMethod), text('purchases.choose_an_enabled_payment_method_with_available_funds'))
      const amount = readDecimal(row.amount, 'amount', text('cash.the_amount'), 2)
      validate(amount > 0, text('cash.enter_an_amount_greater_than_zero'))
      spend[method.ledgerMethod] += amount
      return { method, amount }
    })
    validate(spend.cash + spend.transfer === total, text('purchases.the_sum_of_payments_must_match_the_outstanding_total'))
    if (!refund) requireAvailableFunds(cash, capital.get(), session, spend)
    const concept = refund ? 'supplier_refund' : receiptId ? 'purchase_shipping' : 'purchase_payment'
    const note = `${refund ? text('purchases.refund') : receiptId ? `Envío · Recepción #${receiptId}` : text('purchases.merchandise')} · Pedido #${orderId}`
    payments.forEach(({ method, amount }, index) => {
      const movement = cash.recordMovement({ sessionId: session.id, method: method.ledgerMethod, methodId: method.id,
        methodName: method.name, direction: refund ? 1 : -1, concept, amount, note, sourceKey: `purchase:${key}:${index}` })
      repository.addPayment(orderId, receiptId, movement)
    })
  }

  function change(input, kind, action) {
    return resultOf(() => transaction(database, () => {
      const key = operationKey(input?.operationKey)
      const previous = repository.event(key)
      checkRequest('purchase', key, { ...input, action: kind }, previous)
      if (previous) {
        validate(previous.kind === kind && (kind === 'create' || previous.orderId === input.id), text('purchases.the_operation_has_already_been_used_for_another_record'))
        return detail(previous.orderId)
      }
      const order = kind === 'create' ? null : getOrder(input.id)
      if (order) validate(order.revision === input.revision, text('purchases.the_order_changed_reopen_it_to_continue'))
      const { id, snapshot } = action(order, key)
      repository.addEvent(key, id, kind, snapshot)
      return detail(id)
    }))
  }

  function saveOrder(input) {
    return change(input, input?.id === undefined ? 'create' : 'edit', (order, key) => {
      if (order) validate(order.status === 'pending' && order.received === 0, text('purchases.an_order_can_only_be_edited_before_merchandise_is_received'))
      const note = readText(input.note ?? '', 'note', text('purchases.the_notes'), 1000, false)
      const lines = purchaseLines(input.lines)
      const total = lines.reduce((sum, row) => sum + lineTotal(row), 0)
      validate(total <= maxMoney, text('purchases.the_order_exceeds_the_allowed_maximum'))
      let id = order?.id
      if (order) {
        repository.updateOrder(id, note, total, 'pending')
      } else {
        const supplier = repository.supplier(readId(input.supplierId, 'supplierId', text('purchases.choose_a_supplier')))
        validate(supplier?.active && !supplier.deletedAt, text('purchases.choose_an_active_supplier'))
        validate(input.paymentStatus === 'paid' || input.paymentStatus === 'pending', text('purchases.choose_the_payment_status'))
        const { name, phone, email, taxId } = supplier
        id = repository.addOrder({ id: supplier.id, name, phone, email, taxId }, note, total)
        if (input.paymentStatus === 'paid' && total) recordPayments({ orderId: id, total, entries: input.payments, key, sessionId: input.sessionId })
      }
      repository.replaceLines(id, lines)
      return { id, snapshot: { note, total, lines, previousTotal: order?.total ?? null } }
    })
  }

  function receive(input) {
    return change(input, 'receive', (order, key) => {
      const id = order.id
      validate(['pending', 'partial'].includes(order.status), text('purchases.the_order_no_longer_accepts_receipts'))
      validate(Array.isArray(input.lines) && input.lines.length, text('purchases.mark_at_least_one_received_product'))
      const byId = new Map(repository.lines(id).map(row => [row.itemId, row]))
      const selected = new Map()
      for (const entry of input.lines) {
        const line = byId.get(entry?.itemId)
        validate(line && !selected.has(line.itemId), text('purchases.choose_products_from_the_order_without_duplicate_rows'))
        const quantity = readDecimal(entry.quantity, 'quantity', text('purchases.the_received_quantity'), line.fractional ? 3 : 0) * (line.fractional ? 1 : 1000)
        validate(quantity > 0 && quantity <= remaining(line), text('purchases.the_received_quantity_of_v1_must_be_within_the_outstanding_quantity', { v1: line.name }))
        const item = catalog.component(line.itemId)
        validate(item?.active && !item.deleted && item.fractional === line.fractional, text('purchases.product_v1_is_no_longer_available_with_the_order_s_unit', { v1: line.name }))
        selected.set(line.itemId, { ...line, quantity, value: lineTotal(line, line.received + quantity) - lineTotal(line, line.received) })
      }
      const shipping = readDecimal(input.shipping, 'shipping', text('purchases.the_shipping_cost'), 2)
      validate(!shipping || ['paid', 'pending'].includes(input.paymentStatus), text('purchases.choose_the_shipping_payment_status'))
      const shares = distributeShipping([...selected.values()].sort((a, b) => a.itemId - b.itemId), shipping)
      const received = shares.map(({ itemId, name, sku, quantity, value, shipping: share, unitCost }) => {
        const before = inventory.findItem(itemId)
        const stock = before.stockUnits + quantity
        validate(stock <= maxStock, text('purchases.stock_for_v1_exceeds_the_allowed_maximum', { v1: name }))
        const acquisition = BigInt(unitCost) * BigInt(quantity) + BigInt(share) * 1000n
        const acquiredCost = roundRatio(acquisition, quantity)
        const cost = roundRatio(BigInt(before.stockUnits) * BigInt(before.costCents) + acquisition, stock)
        validate(acquiredCost <= maxMoney && cost <= maxMoney, text('purchases.cost_for_v1_exceeds_the_allowed_maximum', { v1: name }))
        const updated = inventory.updateStock(itemId, stock, cost, true)
        const movement = inventory.recordMovement('restock', before, updated, `Recepción del pedido #${id}`, acquiredCost,
          `purchase:${key}:${itemId}`)
        repository.receive(id, itemId, quantity)
        return { itemId, name, sku, quantity, value, shipping: share, unitCost, acquiredCost, cost, movementId: Number(movement.lastInsertRowid) }
      })
      const receiptId = repository.addReceipt(id, shipping, received)
      if (shipping && input.paymentStatus === 'paid') recordPayments({ orderId: id, receiptId, total: shipping,
        entries: input.payments, key, sessionId: input.sessionId })
      const complete = repository.lines(id).every(row => remaining(row) === 0)
      repository.updateOrder(id, order.note, order.total, complete ? 'received' : 'partial')
      return { id, snapshot: { receiptId } }
    })
  }

  function settle(input) {
    return change(input, 'settle', (order, key) => {
      const kind = input.kind
      validate(['payment', 'shipping', 'refund'].includes(kind), text('purchases.choose_a_valid_operation'))
      let receiptId = null
      let total = kind === 'refund' ? order.refund : order.balance
      if (kind === 'shipping') {
        const receipt = repository.receipts(order.id).find(row => row.id === input.receiptId)
        validate(receipt, text('purchases.choose_a_valid_receipt'))
        receiptId = receipt.id
        total = receipt.due
      }
      recordPayments({ orderId: order.id, receiptId, total, entries: input.payments, key, refund: kind === 'refund', sessionId: input.sessionId })
      repository.updateOrder(order.id, order.note, order.total, order.status)
      return { id: order.id, snapshot: { kind, receiptId, total } }
    })
  }

  function cancel(input) {
    return change(input, 'cancel', order => {
      validate(['pending', 'partial'].includes(order.status), text('purchases.the_order_is_already_closed_recorded_receipts_are_retained'))
      const reason = readText(input.reason, 'reason', text('cash.the_reason'), 250)
      const total = repository.lines(order.id).reduce((sum, row) => sum + lineTotal(row, row.received), 0)
      repository.cancelRemaining(order.id)
      repository.updateOrder(order.id, order.note, total, order.received ? 'received' : 'canceled')
      return { id: order.id, snapshot: { reason, previousTotal: order.total, total } }
    })
  }

  function orders(input = {}) {
    return resultOf(() => transaction(database, () => {
      validate(input && typeof input === 'object' && !Array.isArray(input), text('purchases.invalid_purchase_filter'))
      const period = input.from !== undefined || input.to !== undefined ? localPeriod(input) : { start: '0001-01-01', end: '9999-01-01' }
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, text('common.invalid_page'))
      const supplierId = input.supplierId == null ? null : readId(input.supplierId, undefined, text('purchases.invalid_supplier'))
      const query = readText(input.query ?? '', undefined, text('common.the_search_query'), 120, false).replace(/^#/, '')
      const status = input.status ?? ''
      const financial = input.financial ?? ''
      validate(['', 'pending', 'partial', 'received', 'canceled'].includes(status) && ['', 'pending', 'paid', 'refund'].includes(financial),
        text('purchases.choose_valid_filters'))
      const rows = repository.orders({ ...period, before, supplierId, status, query, financial })
      return { rows: rows.slice(0, 40).map(orderView), hasMore: rows.length > 40 }
    }, false))
  }

  return {
    options: () => transaction(database, () => ({ suppliers: repository.suppliers(),
      products: catalog.choices().filter(item => item.active).map(row => ({ ...row, name: productName(row) })) }), false),
    suppliers: repository.suppliers, saveSupplier, setSupplierActive: input => supplierState(input, false),
    deleteSupplier: input => supplierState(input, true), orders,
    detail: input => resultOf(() => transaction(database, () => detail(input?.id), false)),
    document: input => resultOf(() => transaction(database, () => ({ business: repository.business(), order: getOrder(input?.id),
      lines: repository.lines(input.id) }), false)),
    saveOrder, receive, settle, cancel,
  }
}

module.exports = { createPurchasesService }
