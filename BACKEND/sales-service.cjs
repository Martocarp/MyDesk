const { transaction } = require('./database.cjs')
const { validate, readDecimal, readId, readText, ValidationError } = require('./validation.cjs')
const { resultOf } = require('./commercial-errors.cjs')
const { roundRatio, operationKey } = require('./commercial-values.cjs')
const { createPaymentMethods } = require('./payment-methods.cjs')
const { createCapitalRepository } = require('./business-capital.cjs')
const { localPeriod } = require('./local-period.cjs')

const maxTotal = 999999999999
const maxAttachment = 5 * 1024 * 1024
const signatures = [
  ['pdf', Buffer.from('%PDF-')], ['png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])],
  ['jpg', Buffer.from([255, 216, 255])],
]

function readDocuments(input) {
  const files = input ?? []
  validate(Array.isArray(files) && files.length <= 5, 'Podés adjuntar hasta cinco documentos por operación.')
  return files.map(file => {
    const name = readText(file?.name, undefined, 'el nombre del documento', 120)
    validate(file.bytes instanceof Uint8Array && file.bytes.length <= maxAttachment, 'Cada documento debe pesar hasta 5 MB.')
    const bytes = Buffer.from(file.bytes)
    const format = signatures.find(([, signature]) => bytes.subarray(0, signature.length).equals(signature))?.[0]
    const extension = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase()
    validate(format && (extension === format || (format === 'jpg' && extension === 'jpeg')), 'Adjuntá PDF, PNG o JPG con su extensión correspondiente.')
    const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.[^.]*$/, '').replace(/^[. ]+/, '')
    return { name: `${safeName || 'documento'}.${format}`, bytes }
  })
}

function readDiscount(draft, subtotal) {
  const mode = draft.discountMode ?? 'none'
  validate(['none', 'fixed', 'percent'].includes(mode), 'Elegí un tipo de ajuste válido.')
  if (mode === 'none') return 0
  const value = readDecimal(draft.discount, 'discount', 'el descuento', 2)
  if (mode === 'fixed') return value
  validate(value <= 10000, 'Ingresá un porcentaje entre 0 y 100.', 'discount')
  return roundRatio(BigInt(subtotal) * BigInt(value), 10000)
}

function readPayments(input, paymentMethods) {
  const entries = input ?? []
  validate(Array.isArray(entries) && entries.length <= 10, 'Ingresá hasta diez pagos por operación.')
  return entries.map((entry) => {
    const method = paymentMethods.find(entry?.method)
    validate(method?.active, 'Elegí un medio de pago habilitado.')
    validate(entry.expectedRate === undefined || entry.expectedRate === method.rate,
      'El recargo de la forma de pago cambió. Cerrá el formulario y volvé a abrirlo.')
    const base = readDecimal(entry.amount, 'amount', 'el importe base del pago', 2)
    validate(base > 0, 'Cada pago debe tener un importe mayor a cero.', 'amount')
    const surcharge = roundRatio(BigInt(base) * BigInt(method.rate), 10000)
    const amount = base + surcharge
    validate(amount <= maxTotal, 'El importe con recargo supera el máximo permitido.')
    const payment = { method: method.ledgerMethod, methodId: method.id, methodName: method.name, rate: method.rate, base, surcharge, amount }
    if (entry.attachment == null) return { ...payment, attachment: null, attachmentName: null }

    const { name, bytes } = entry.attachment
    validate(bytes instanceof Uint8Array && bytes.byteLength <= maxAttachment, 'El comprobante debe pesar hasta 5 MB.')
    const attachment = Buffer.from(bytes)
    const format = signatures.find(([, signature]) => attachment.subarray(0, signature.length).equals(signature))
    validate(format, 'Adjuntá un comprobante PDF, PNG o JPG válido.')
    const fileName = readText(name, undefined, 'el nombre del comprobante', 120)
    const safeName = fileName.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.[^.]*$/, '')
    return { ...payment, attachment, attachmentName: `${safeName || 'comprobante'}.${format[0]}` }
  })
}

function createSalesService(database, sales, cash, inventory) {
  const paymentMethods = createPaymentMethods(database)
  const capitalRepository = createCapitalRepository(database)
  const unavailableWarning = 'Quitá los productos no disponibles del carrito antes de confirmar la venta.'
  const quantities = draft => new Map((draft.lines ?? []).map(line => [line.itemId, line.quantity]))

  function compute(draft, priorQuantities) {
    const rows = draft.lines ?? []
    validate(Array.isArray(rows) && rows.length <= 100, 'El carrito admite hasta cien productos o variantes.')
    const seen = new Set()
    const lines = []
    for (const row of rows) {
      const id = readId(row?.itemId, undefined, 'El producto no es válido.')
      validate(!seen.has(id), 'El carrito tiene un SKU repetido.')
      seen.add(id)
      const item = sales.getItem(id)
      if (!item?.active) {
        validate(priorQuantities?.has(id) && priorQuantities.get(id) === row.quantity, unavailableWarning)
        continue
      }
      const quantity = readDecimal(row.quantity, 'quantity', 'la cantidad', item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      validate(quantity > 0, 'La cantidad debe ser mayor a cero.', 'quantity')
      const variant = [item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
      const label = variant ? `${item.name} · ${variant}` : item.name
      if (!priorQuantities) {
        validate(item.stock >= quantity, `Stock insuficiente para ${label}.`, 'quantity')
      }
      const subtotal = roundRatio(BigInt(quantity) * BigInt(item.price), 1000)
      const costSubtotal = roundRatio(BigInt(quantity) * BigInt(item.cost), 1000)
      validate(subtotal <= maxTotal && costSubtotal <= maxTotal, 'La cantidad supera el límite de importes del carrito.')
      lines.push({ ...item, variant, quantity, subtotal, costSubtotal })
    }
    const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0)
    const discount = readDiscount(draft, subtotal)
    const total = subtotal - discount
    validate(discount <= subtotal, 'El descuento supera el subtotal.', 'discount')
    validate(total <= maxTotal, 'El total supera el importe máximo.')
    const note = readText(draft.note ?? '', 'note', 'la nota', 1000, false)
    return { lines, subtotal, discount, total, note }
  }

  function readCart() {
    const draft = sales.getCart()
    try {
      const totals = compute(draft, quantities(draft))
      const warnings = []
      if (totals.lines.length < (draft.lines?.length ?? 0)) warnings.push(unavailableWarning)
      if (draft.surchargeMode && draft.surchargeMode !== 'none') warnings.push('El recargo manual del borrador fue reemplazado por el recargo de cada forma de pago.')
      const warning = warnings.join(' ') || null
      return { draft, totals, warning }
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error
      return { draft, totals: null, warning: error.message }
    }
  }

  function getRegister() {
    return transaction(database, () => ({
      ...readCart(), catalog: sales.listCatalog(), cashOpen: Boolean(cash.getActive()),
      cashInitialized: Boolean(capitalRepository.getState()?.initialized),
    }), false)
  }

  function saveCart(input) {
    return resultOf(() => transaction(database, () => {
      const current = sales.getCart()
      validate(input?.revision === current.revision, 'El carrito cambió. Volvé a cargarlo para continuar.')
      const draft = {
        lines: input.lines, note: input.note,
        discountMode: input.discountMode, discount: input.discount,
      }
      compute(draft, quantities(current))
      draft.lines = (draft.lines ?? []).map(({ itemId, quantity }) => ({ itemId, quantity }))
      sales.setCart(draft)
      return readCart()
    }))
  }

  function saleDetails(sale) {
    const payments = sales.listPayments(sale.id)
    const paid = payments.reduce((sum, payment) => sum + payment.amount, 0)
    const credited = payments.reduce((sum, payment) => sum + payment.credited, 0)
    return { ...sale, paid, balance: sale.total - credited, payments, lines: sales.listLines(sale.id), documents: sales.listDocuments(sale.id) }
  }

  function getSale(input) {
    return resultOf(() => transaction(database, () => {
      const sale = sales.getSale(readId(input?.id, undefined, 'La venta no es válida.'))
      validate(sale, 'La venta ya no está disponible.')
      return saleDetails(sale)
    }, false))
  }

  function history(input) {
    return resultOf(() => transaction(database, () => {
      const period = localPeriod(input)
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página no es válida.')
      const status = input.status || null
      validate(status === null || ['paid', 'partial', 'pending', 'canceled'].includes(status), 'El estado de pago no es válido.')
      validate(!input.ticket || /^\d+$/.test(String(input.ticket)), 'Ingresá un número de ticket válido.')
      const ticket = input.ticket ? readId(Number(input.ticket), undefined, 'Ingresá un número de ticket válido.') : null
      const filters = { ...period, status, ticket,
        customer: readText(input.customer ?? '', undefined, 'el cliente', 120, false),
        method: input.method ? readText(input.method, undefined, 'la forma de pago', 36) : null }
      const rows = sales.history(filters, before)
      return { rows: rows.slice(0, 40).map(row => ({ ...row, methods: JSON.parse(row.methods) })),
        hasMore: rows.length > 40,
        ...(input.before === undefined ? { summary: sales.historyTotals(filters), methods: sales.historyMethods() } : {}) }
    }, false))
  }

  function addDocuments(input) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.saleId, undefined, 'La venta no es válida.')
      const sale = sales.getSale(id)
      validate(sale, 'La venta ya no está disponible.')
      const key = operationKey(input.operationKey)
      const prior = sales.documentOperation(key)
      validate(!prior || prior.saleId === id, 'El identificador de la operación ya se usó.')
      if (!prior) {
        const documents = readDocuments(input.documents)
        validate(documents.length, 'Elegí al menos un documento.')
        documents.forEach((doc, index) => sales.addDocument(id, key, index, doc))
      }
      return sales.listDocuments(id)
    }))
  }

  function listSales(input) {
    return resultOf(() => transaction(database, () => {
      const before = readId(input?.before ?? Number.MAX_SAFE_INTEGER, undefined, 'La página seleccionada no es válida.')
      return sales.listSales(before, input?.debtOnly === true).map(saleDetails)
    }, false))
  }

  function recordPayments(key, id, entries, session, kind) {
    if (!entries.length) return
    const batchId = sales.createBatch(key, id, kind)
    for (const [index, payment] of entries.entries()) {
      const movementId = cash.recordMovement({
        sessionId: session.id, method: payment.method, methodId: payment.methodId, methodName: payment.methodName, direction: 1, amount: payment.amount,
        concept: kind === 'debt_payment' ? 'debt_payment' : 'sale_payment',
        note: `Venta #${id}`, sourceKey: `sales:${batchId}:${index}`,
      })
      sales.createPayment(batchId, id, movementId, payment)
    }
  }

  function checkout(input) {
    return resultOf(() => transaction(database, () => {
      const key = operationKey(input?.operationKey)
      const prior = sales.getSaleByKey(key)
      if (prior) return { sale: saleDetails(sales.getSale(prior.id)), ...readCart() }
      capitalRepository.requireReady()
      validate(!sales.getPaymentBatch(key), 'El identificador de la operación ya se usó.')
      validate(input.type === 'ticket' || input.type === 'debt', 'Elegí un tipo de venta válido.')
      const draft = sales.getCart()
      validate(input.revision === draft.revision, 'El carrito cambió. Volvé a cargarlo antes de confirmar.')
      const cart = compute(draft)
      validate(cart.lines.length, 'Agregá al menos un producto al carrito.')
      validate(input.expectedTotal === cart.total, 'Cambió el total del carrito. Revisá los importes y volvé a intentar.')
      const entries = readPayments(input.payments, paymentMethods)
      const documents = readDocuments(input.documents)
      const paid = entries.reduce((sum, payment) => sum + payment.base, 0)
      const isDebt = input.type === 'debt'
      validate(isDebt ? (paid < cart.total) : (paid === cart.total),
        isDebt ? 'El pago inicial debe dejar un saldo pendiente.' : 'Los pagos deben sumar exactamente el total de la venta.')
      const debtor = readText(input.debtor ?? '', 'debtor', isDebt ? 'el nombre del deudor' : 'el nombre del cliente', 120, isDebt)
      const session = cash.getActive()
      validate((isDebt && !entries.length) || session, 'Abrí Caja antes de registrar un ticket o un cobro.')

      const surcharge = entries.reduce((sum, payment) => sum + payment.surcharge, 0)
      const total = cart.total + surcharge
      validate(total <= maxTotal, 'El total con recargos supera el máximo permitido.')
      const saleId = sales.createSale(key, input.type, debtor, { ...cart, surcharge, total })
      for (const line of cart.lines) {
        sales.createLine(saleId, line)
        const before = inventory.findItem(line.id)
        const updated = inventory.updateStock(line.id, before.stockUnits - line.quantity, before.costCents, false)
        inventory.recordMovement('sale', before, updated, `Venta #${saleId}`)
      }
      recordPayments(key, saleId, entries, session, 'initial')
      documents.forEach((doc, index) => sales.addDocument(saleId, 'sale:' + key, index, doc))
      sales.setCart({})
      return { sale: saleDetails(sales.getSale(saleId)), ...readCart() }
    }))
  }

  function payDebt(input) {
    return resultOf(() => transaction(database, () => {
      const key = operationKey(input?.operationKey)
      const saleId = readId(input.saleId, undefined, 'La deuda no es válida.')
      const prior = sales.getPaymentBatch(key)
      if (prior) {
        validate(prior.saleId === saleId && !sales.getSaleByKey(key), 'El identificador de la operación ya se usó.')
        return saleDetails(sales.getSale(saleId))
      }
      capitalRepository.requireReady()
      validate(!sales.getSaleByKey(key), 'El identificador de la operación ya se usó.')
      const sale = sales.getSale(saleId)
      validate(sale?.type === 'debt' && !sale.canceledAt, 'La deuda no está disponible para cobrar.')
      const session = cash.getActive()
      validate(session, 'Abrí Caja para cobrar la deuda.')
      const entries = readPayments(input.payments, paymentMethods)
      const amount = entries.reduce((sum, payment) => sum + payment.base, 0)
      const balance = saleDetails(sale).balance
      validate(amount > 0 && amount <= balance, 'Ingresá un cobro mayor a cero que no supere el saldo.')
      recordPayments(key, saleId, entries, session, 'debt_payment')
      return saleDetails(sale)
    }))
  }

  function cancelSale(input) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.saleId, undefined, 'La venta no es válida.')
      const sale = sales.getSale(id)
      validate(sale && !sale.canceledAt, 'La venta no está disponible para anular.')
      const reason = readText(input.reason, 'reason', 'el motivo de anulación', 250)
      sales.cancelSale(id, reason)
      return saleDetails(sales.getSale(id))
    }))
  }

  function getAttachment(id) {
    return resultOf(() => {
      const payment = sales.getAttachment(readId(id, undefined, 'El comprobante no es válido.'))
      validate(payment?.bytes, 'Ese pago no tiene un comprobante adjunto.')
      return payment
    })
  }

  function getDocument(id) {
    return resultOf(() => {
      const document = sales.getDocument(readId(id, undefined, 'El documento no es válido.'))
      validate(document, 'El documento ya no está disponible.')
      return document
    })
  }

  return { getRegister, saveCart, checkout, listSales, history, getSale, payDebt, cancelSale, getAttachment, addDocuments, getDocument }
}

module.exports = { createSalesService }
