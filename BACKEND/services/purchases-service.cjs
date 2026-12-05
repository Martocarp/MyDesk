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
    const order = repository.order(readId(id, undefined, 'Elegí un pedido válido.'))
    validate(order, 'El pedido ya no está disponible.')
    return orderView(order)
  }

  function detail(id) {
    return { ...getOrder(id), lines: repository.lines(id), receipts: repository.receipts(id),
      payments: repository.payments(id), events: repository.events(id) }
  }

  function supplierForWrite(input) {
    const supplier = repository.supplier(readId(input?.id, undefined, 'Elegí un proveedor válido.'))
    validate(supplier && !supplier.deletedAt && supplier.revision === input.revision, 'El proveedor cambió. Actualizá la lista.')
    return supplier
  }

  function saveSupplier(input) {
    return resultOf(() => transaction(database, () => {
      const fields = {
        name: readText(input?.name, 'name', 'el nombre del proveedor', 120),
        phone: readText(input?.phone ?? '', 'phone', 'el teléfono', 50, false),
        email: readText(input?.email ?? '', 'email', 'el correo', 160, false),
        taxId: readText(input?.taxId ?? '', 'taxId', 'el CUIT', 20, false),
        note: readText(input?.note ?? '', 'note', 'las observaciones', 1000, false),
      }
      validate(!fields.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email), 'Ingresá un correo válido.', 'email')
      validate(!fields.taxId || /^(?:\d{11}|\d{2}-\d{8}-\d)$/.test(fields.taxId), 'Ingresá un CUIT de once dígitos.', 'taxId')
      return repository.saveSupplier(input.id === undefined ? fields : { ...fields, id: supplierForWrite(input).id })
    }))
  }

  function supplierState(input, remove) {
    return resultOf(() => transaction(database, () => {
      const { id } = supplierForWrite(input)
      if (remove) repository.deleteSupplier(id)
      else {
        validate(typeof input.active === 'boolean', 'Elegí un estado válido.')
        repository.setSupplierActive(id, Number(input.active))
      }
      return true
    }))
  }

  function purchaseLines(input) {
    validate(Array.isArray(input) && input.length, 'Agregá al menos un producto al pedido.')
    const seen = new Set()
    return input.map(row => {
      const itemId = readId(row?.itemId, undefined, 'Elegí un producto válido.')
      validate(!seen.has(itemId), 'El pedido tiene un producto repetido.')
      seen.add(itemId)
      const item = catalog.component(itemId)
      validate(item?.active && !item.deleted, 'Elegí solamente productos individuales activos.')
      const quantity = readDecimal(row.quantity, 'quantity', 'la cantidad', item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      validate(quantity > 0 && quantity <= maxStock, 'Ingresá una cantidad mayor a cero.')
      const unitCost = readDecimal(row.unitCost, 'unitCost', 'el costo unitario', 2)
      return { itemId, name: productName(item), brand: item.brand ?? '', sku: item.sku, fractional: item.fractional, quantity, unitCost }
    })
  }

  function recordPayments({ orderId, receiptId = null, total, entries, key, refund = false, sessionId }) {
    validate(total > 0, 'Esta operación no tiene un importe pendiente.')
    capital.requireReady()
    const session = cash.getActive()
    validate(session && (sessionId === undefined || sessionId === session.id), 'Abrí Caja o actualizá la sesión antes de registrar el movimiento.')
    validate(Array.isArray(entries) && entries.length, 'Elegí una forma de pago e ingresá el importe.')
    const spend = { cash: 0, transfer: 0 }
    const payments = entries.map(row => {
      const method = methods.find(row?.method)
      validate(method?.active && ['cash', 'transfer'].includes(method.ledgerMethod), 'Elegí una forma de pago habilitada con fondos disponibles.')
      const amount = readDecimal(row.amount, 'amount', 'el importe', 2)
      validate(amount > 0, 'Ingresá un importe mayor a cero.')
      spend[method.ledgerMethod] += amount
      return { method, amount }
    })
    validate(spend.cash + spend.transfer === total, 'La suma de los importes debe coincidir con el total pendiente.')
    if (!refund) requireAvailableFunds(cash, capital.get(), session, spend)
    const concept = refund ? 'supplier_refund' : receiptId ? 'purchase_shipping' : 'purchase_payment'
    const note = `${refund ? 'Reintegro' : receiptId ? `Envío · Recepción #${receiptId}` : 'Mercadería'} · Pedido #${orderId}`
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
        validate(previous.kind === kind && (kind === 'create' || previous.orderId === input.id), 'La operación ya se usó para otro registro.')
        return detail(previous.orderId)
      }
      const order = kind === 'create' ? null : getOrder(input.id)
      if (order) validate(order.revision === input.revision, 'El pedido cambió. Volvé a abrirlo para continuar.')
      const { id, snapshot } = action(order, key)
      repository.addEvent(key, id, kind, snapshot)
      return detail(id)
    }))
  }

  function saveOrder(input) {
    return change(input, input?.id === undefined ? 'create' : 'edit', (order, key) => {
      if (order) validate(order.status === 'pending' && order.received === 0, 'Solo se puede editar un pedido antes de recibir mercadería.')
      const note = readText(input.note ?? '', 'note', 'las observaciones', 1000, false)
      const lines = purchaseLines(input.lines)
      const total = lines.reduce((sum, row) => sum + lineTotal(row), 0)
      validate(total <= maxMoney, 'El pedido supera el máximo admitido.')
      let id = order?.id
      if (order) {
        repository.updateOrder(id, note, total, 'pending')
      } else {
        const supplier = repository.supplier(readId(input.supplierId, 'supplierId', 'Elegí un proveedor.'))
        validate(supplier?.active && !supplier.deletedAt, 'Elegí un proveedor activo.')
        validate(input.paymentStatus === 'paid' || input.paymentStatus === 'pending', 'Elegí el estado de pago.')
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
      validate(['pending', 'partial'].includes(order.status), 'El pedido ya no admite recepciones.')
      validate(Array.isArray(input.lines) && input.lines.length, 'Marcá al menos un producto recibido.')
      const byId = new Map(repository.lines(id).map(row => [row.itemId, row]))
      const selected = new Map()
      for (const entry of input.lines) {
        const line = byId.get(entry?.itemId)
        validate(line && !selected.has(line.itemId), 'Elegí productos del pedido sin repetir filas.')
        const quantity = readDecimal(entry.quantity, 'quantity', 'la cantidad recibida', line.fractional ? 3 : 0) * (line.fractional ? 1 : 1000)
        validate(quantity > 0 && quantity <= remaining(line), `La cantidad recibida de ${line.name} debe estar dentro del pendiente.`)
        const item = catalog.component(line.itemId)
        validate(item?.active && !item.deleted && item.fractional === line.fractional, `El producto ${line.name} ya no está disponible con la unidad del pedido.`)
        selected.set(line.itemId, { ...line, quantity, value: lineTotal(line, line.received + quantity) - lineTotal(line, line.received) })
      }
      const shipping = readDecimal(input.shipping, 'shipping', 'el costo de envío', 2)
      validate(!shipping || ['paid', 'pending'].includes(input.paymentStatus), 'Elegí el estado de pago del envío.')
      const shares = distributeShipping([...selected.values()].sort((a, b) => a.itemId - b.itemId), shipping)
      const received = shares.map(({ itemId, name, sku, quantity, value, shipping: share, unitCost }) => {
        const before = inventory.findItem(itemId)
        const stock = before.stockUnits + quantity
        validate(stock <= maxStock, `El stock de ${name} supera el máximo admitido.`)
        const acquisition = BigInt(unitCost) * BigInt(quantity) + BigInt(share) * 1000n
        const acquiredCost = roundRatio(acquisition, quantity)
        const cost = roundRatio(BigInt(before.stockUnits) * BigInt(before.costCents) + acquisition, stock)
        validate(acquiredCost <= maxMoney && cost <= maxMoney, `El costo de ${name} supera el máximo admitido.`)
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
      validate(['payment', 'shipping', 'refund'].includes(kind), 'Elegí una operación válida.')
      let receiptId = null
      let total = kind === 'refund' ? order.refund : order.balance
      if (kind === 'shipping') {
        const receipt = repository.receipts(order.id).find(row => row.id === input.receiptId)
        validate(receipt, 'Elegí una recepción válida.')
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
      validate(['pending', 'partial'].includes(order.status), 'El pedido ya está cerrado. Las recepciones registradas se conservan.')
      const reason = readText(input.reason, 'reason', 'el motivo', 250)
      const total = repository.lines(order.id).reduce((sum, row) => sum + lineTotal(row, row.received), 0)
      repository.cancelRemaining(order.id)
      repository.updateOrder(order.id, order.note, total, order.received ? 'received' : 'canceled')
      return { id: order.id, snapshot: { reason, previousTotal: order.total, total } }
    })
  }

  function orders(input = {}) {
    return resultOf(() => transaction(database, () => {
      validate(input && typeof input === 'object' && !Array.isArray(input), 'El filtro de compras no es válido.')
      const period = input.from !== undefined || input.to !== undefined ? localPeriod(input) : { start: '0001-01-01', end: '9999-01-01' }
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página no es válida.')
      const supplierId = input.supplierId == null ? null : readId(input.supplierId, undefined, 'El proveedor no es válido.')
      const query = readText(input.query ?? '', undefined, 'la búsqueda', 120, false).replace(/^#/, '')
      const status = input.status ?? ''
      const financial = input.financial ?? ''
      validate(['', 'pending', 'partial', 'received', 'canceled'].includes(status) && ['', 'pending', 'paid', 'refund'].includes(financial),
        'Elegí filtros válidos.')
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
