const { transaction } = require('../database/database.cjs')
const { validate, readDecimal, readId, readText, ValidationError } = require('../validators/validation.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')
const { roundRatio, operationKey } = require('../utils/commercial-values.cjs')
const { createOperationRequests } = require('../utils/operation-requests.cjs')
const { createPaymentMethods } = require('./payment-methods.cjs')
const { createCapitalRepository } = require('./business-capital.cjs')
const { localPeriod } = require('../utils/local-period.cjs')
const { createCombosService } = require('./combos-service.cjs')
const { validAttachment } = require('../validators/attachment.cjs')
const { validatePdfs } = require('../validators/pdf.cjs')
const { safe, sum } = require('../utils/exact-integers.cjs')

const maxTotal = 999999999999
const maxStock = 9999999999999
const maxAttachment = 5 * 1024 * 1024
const maxTicketBytes = 25 * 1024 * 1024
const maxTicketFiles = 25
const signatures = [
  ['pdf', Buffer.from('%PDF-')], ['png', Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])],
  ['jpg', Buffer.from([255, 216, 255])],
]

function readAttachment(file, label, decodeImage) {
  const name = readText(file?.name, undefined, `el nombre del ${label}`, 120)
  validate(file.bytes instanceof Uint8Array && file.bytes.length <= maxAttachment, `Cada ${label} debe pesar hasta 5 MB.`)
  const bytes = Buffer.from(file.bytes)
  const format = signatures.find(([, signature]) => bytes.subarray(0, signature.length).equals(signature))?.[0]
  const extension = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase()
  validate(format && (extension === format || (format === 'jpg' && extension === 'jpeg')), 'Adjuntá PDF, PNG o JPG con su extensión correspondiente.')
  validate(format === 'pdf' || validAttachment(format, bytes), 'El archivo está dañado, está incompleto o supera las dimensiones admitidas.')
  validate(format === 'pdf' || !decodeImage || decodeImage(bytes), 'La imagen no se pudo decodificar.')
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.[^.]*$/, '').replace(/^[. ]+|[. ]+$/g, '')
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(safeName)
  return { name: `${reserved ? label : safeName || label}.${format}`, bytes, format }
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

function readPayments(input, paymentMethods, attachments) {
  const entries = input ?? []
  validate(Array.isArray(entries) && entries.length <= 10, 'Ingresá hasta diez pagos por operación.')
  return entries.map((entry, index) => {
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

    const { name, bytes } = attachments[index]
    return { ...payment, attachment: bytes, attachmentName: name }
  })
}

function createSalesService(database, sales, cash, inventory, decodeImage) {
  const checkRequest = createOperationRequests(database)
  const paymentMethods = createPaymentMethods(database)
  const capitalRepository = createCapitalRepository(database)
  const combos = createCombosService(database, inventory)
  const unavailableWarning = 'Quitá los productos no disponibles del carrito antes de confirmar la venta.'
  const quantities = draft => new Map((draft.lines ?? []).map(line => [line.itemId, line.quantity]))

  function validateTicketAttachments(id, files) {
    const current = id ? sales.attachmentUsage(id) : { bytes: 0, count: 0 }
    validate(current.bytes + files.reduce((sum, bytes) => sum + bytes.length, 0) <= maxTicketBytes &&
      current.count + files.length <= maxTicketFiles, 'El ticket admite hasta 25 archivos y 25 MB en total.')
  }

  async function withAttachments(input, assertCurrent, action, findPrior, { documents, payments }) {
    const prepared = resultOf(() => {
      const key = operationKey(input?.operationKey)
      if (findPrior(key)) return { replay: true }
      const files = documents ? input.documents ?? [] : []
      const entries = payments ? input.payments ?? [] : []
      validate(Array.isArray(files) && files.length <= 5, 'Podés adjuntar hasta cinco documentos por operación.')
      validate(Array.isArray(entries) && entries.length <= 10, 'Ingresá hasta diez pagos por operación.')
      const raw = [...files, ...entries.map(entry => entry?.attachment).filter(file => file != null)]
      const total = raw.reduce((bytes, file) => bytes + (file?.bytes instanceof Uint8Array ? file.bytes.length : 0), 0)
      validate(total <= maxTicketBytes, 'El ticket admite hasta 25 MB en total.')
      const docs = files.map(file => readAttachment(file, 'documento', decodeImage))
      const proofs = entries.map(entry => entry?.attachment == null ? null : readAttachment(entry.attachment, 'comprobante', decodeImage))
      const snapshot = { ...input }
      if (docs.length) snapshot.documents = docs.map((doc, index) => ({ ...files[index], bytes: doc.bytes }))
      if (entries.length) snapshot.payments = entries.map((entry, index) =>
        proofs[index] ? { ...entry, attachment: { ...entry.attachment, bytes: proofs[index].bytes } } : entry && { ...entry })
      return { snapshot, docs, proofs, pdfs: [...docs, ...proofs].filter(file => file?.format === 'pdf').map(file => file.bytes) }
    })
    if (!prepared.ok) return prepared
    if (prepared.data.replay) return action(input)
    const { pdfs, snapshot, docs, proofs } = prepared.data
    if (pdfs.length) {
      const error = await validatePdfs(pdfs)
      if (error) return { ok: false, message: error }
    }
    assertCurrent?.()
    return action(snapshot, docs, proofs)
  }

  function compute(draft, priorQuantities) {
    const rows = draft.lines ?? []
    validate(Array.isArray(rows) && rows.length <= 100, 'El carrito admite hasta cien productos o variantes.')
    const seen = new Set()
    const lines = []
    const demand = new Map()
    let stockWarning = ''
    function requireStock(id, quantity, stock, name) {
      const total = (demand.get(id)?.quantity ?? 0n) + quantity
      demand.set(id, { quantity: total, stock, name })
    }
    for (const row of rows) {
      const id = readId(row?.itemId, undefined, 'El producto no es válido.')
      validate(!seen.has(id), 'El carrito tiene un SKU repetido.')
      seen.add(id)
      const item = sales.getItem(id) ?? combos.get(id)
      if (!item?.active) {
        validate(priorQuantities?.has(id) && priorQuantities.get(id) === row.quantity, unavailableWarning)
        continue
      }
      const quantity = readDecimal(row.quantity, 'quantity', 'la cantidad', item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      validate(quantity > 0, 'La cantidad debe ser mayor a cero.', 'quantity')
      const variant = [item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
      let combo
      if (item.isCombo) {
        validate(priorQuantities || draft.comboRevisions?.[id] === item.revision,
          `Cambió el combo ${item.name}. Revisá el carrito antes de confirmar.`)
        if (item.reason) stockWarning ||= `${item.name} · ${item.reason}`
        const components = item.components.map(({ itemId, productId, name, sku, quantity: units, cost, price, stock }) => {
          requireStock(itemId, BigInt(units) * BigInt(quantity / 1000), stock, name)
          return { itemId, productId, name, sku, quantity: units, cost, price }
        })
        combo = { id, productId: item.productId, name: item.name, sku: item.sku, components,
          discount: item.discount, discountMode: item.discountMode, discountValue: item.discountValue,
          price: item.price, cost: item.cost }
      } else {
        requireStock(id, BigInt(quantity), item.stock, variant ? `${item.name} · ${variant}` : item.name)
      }
      const subtotal = roundRatio(BigInt(quantity) * BigInt(item.price), 1000)
      validate(item.cost !== null, 'El costo de los componentes supera el máximo admitido.')
      const costSubtotal = roundRatio(BigInt(quantity) * BigInt(item.cost), 1000)
      validate(subtotal <= maxTotal && costSubtotal <= maxTotal, 'La cantidad supera el límite de importes del carrito.')
      lines.push({ ...item, variant, quantity, subtotal, costSubtotal, ...(combo ? { combo } : {}) })
    }
    for (const { quantity, stock, name } of demand.values()) {
      if (quantity > BigInt(stock)) stockWarning ||= `Stock insuficiente para ${name} considerando todo el carrito.`
    }
    validate(priorQuantities || !stockWarning, stockWarning, 'quantity')
    const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0)
    const discount = readDiscount(draft, subtotal)
    const total = subtotal - discount
    validate(discount <= subtotal, 'El descuento supera el subtotal.', 'discount')
    validate(total <= maxTotal, 'El total supera el importe máximo.')
    const note = readText(draft.note ?? '', 'note', 'la nota', 1000, false)
    return { lines, subtotal, discount, total, note, demand, stockWarning }
  }

  function readCart() {
    const draft = sales.getCart()
    try {
      const { demand, stockWarning, ...totals } = compute(draft, quantities(draft))
      const warnings = []
      if (stockWarning) warnings.push(stockWarning)
      if (totals.lines.length < (draft.lines?.length ?? 0)) warnings.push(unavailableWarning)
      if (draft.surchargeMode && draft.surchargeMode !== 'none') warnings.push('El recargo manual del borrador fue reemplazado por el recargo de cada forma de pago.')
      const warning = warnings.join(' ') || null
      return { draft, totals, warning, stockWarning }
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error
      return { draft, totals: null, warning: error.message }
    }
  }

  function getRegister(input) {
    return transaction(database, () => {
      const sessionId = cash.getActive()?.id ?? null
      return {
        ...readCart(), ...(input?.compact === true ? {} : { catalog: [...sales.listCatalog(), ...combos.list().filter(combo => combo.active)] }),
        cashOpen: sessionId !== null, sessionId, cashInitialized: Boolean(capitalRepository.getState()?.initialized),
      }
    }, false)
  }

  function catalogPage(input) {
    return resultOf(() => transaction(database, () => {
      const normalize = value => value?.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
      const term = normalize(readText(input?.query ?? '', 'query', 'la búsqueda', 120, false))
      const skip = input?.skip ?? 0
      validate(Number.isSafeInteger(skip) && skip >= 0, 'La página del catálogo no es válida.')
      if (input?.section !== 'combos') {
        const items = sales.catalogPage(term, skip)
        if (items.length >= 61) return { items: items.slice(0, 60), next: { section: 'products', skip: skip + 60 } }
        const matches = matchingCombos()
        return { items: [...items, ...matches.slice(0, 60 - items.length)], next: matches.length > 60 - items.length
          ? { section: 'combos', skip: 60 - items.length } : null }
      }
      const matches = matchingCombos()
      return { items: matches.slice(skip, skip + 60), next: matches.length > skip + 60 ? { section: 'combos', skip: skip + 60 } : null }

      function matchingCombos() {
        return combos.list().filter(combo => combo.active && (!term ||
          [combo.name, combo.brand, combo.sku, 'combo', ...combo.components.map(component => component.name)]
            .some(value => normalize(value)?.includes(term))))
      }
    }, false))
  }

  function saveCart(input) {
    return resultOf(() => transaction(database, () => {
      const current = sales.getCart()
      validate(input?.revision === current.revision, 'El carrito cambió. Volvé a cargarlo para continuar.')
      const draft = {
        lines: input.lines, note: input.note,
        discountMode: input.discountMode, discount: input.discount,
      }
      const { lines, note } = compute(draft, quantities(current))
      draft.note = note
      const comboRevisions = Object.fromEntries(lines.filter(line => line.isCombo).map(line => [line.id, line.revision]))
      if (Object.keys(comboRevisions).length) draft.comboRevisions = comboRevisions
      draft.lines = (draft.lines ?? []).map(({ itemId, quantity }) => ({ itemId, quantity }))
      sales.setCart(draft)
      return readCart()
    }))
  }

  function saleDetails(sale) {
    const payments = sales.listPayments(sale.id)
    const paid = safe(sum(payments, 'amount'))
    const pending = safe(BigInt(sale.total) - sum(payments, 'credited'))
    return { ...sale, paid, balance: sale.canceledAt ? 0 : pending,
      balanceAtCancellation: sale.canceledAt ? pending : null,
      payments, lines: sales.listLines(sale.id), documents: sales.listDocuments(sale.id) }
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
      const rawTicket = typeof input.ticket === 'string' ? input.ticket.trim() : input.ticket
      const hasTicket = rawTicket != null && rawTicket !== ''
      validate(!hasTicket || typeof rawTicket === 'number' || (typeof rawTicket === 'string' && /^\d+$/.test(rawTicket)),
        'Ingresá un número de ticket válido.')
      const ticket = hasTicket ? readId(Number(rawTicket), undefined, 'Ingresá un número de ticket válido.') : null
      const filters = { ...period, status, ticket,
        customer: readText(input.customer ?? '', undefined, 'el cliente', 120, false),
        method: input.method ? readText(input.method, undefined, 'la forma de pago', 36) : null }
      const rows = sales.history(filters, before)
      return { rows: rows.slice(0, 40).map(row => ({ ...row, methods: JSON.parse(row.methods) })),
        hasMore: rows.length > 40,
        ...(input.before === undefined ? { summary: sales.historyTotals(filters), methods: sales.historyMethods() } : {}) }
    }, false))
  }

  function addDocuments(input, documents) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.saleId, undefined, 'La venta no es válida.')
      const sale = sales.getSale(id)
      validate(sale, 'La venta ya no está disponible.')
      const key = operationKey(input.operationKey)
      const prior = sales.documentOperation(key)
      checkRequest('sale-documents', key, input, prior)
      validate(!prior || prior.saleId === id, 'El identificador de la operación ya se usó.')
      if (!prior) {
        validate(documents.length, 'Elegí al menos un documento.')
        validateTicketAttachments(id, documents.map(doc => doc.bytes))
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

  function checkout(input, documents, attachments) {
    return resultOf(() => transaction(database, () => {
      const key = operationKey(input?.operationKey)
      const prior = sales.getSaleByKey(key)
      checkRequest('checkout', key, input, prior)
      if (prior) return { sale: saleDetails(sales.getSale(prior.id)), ...readCart() }
      capitalRepository.requireReady()
      validate(!sales.getPaymentBatch(key), 'El identificador de la operación ya se usó.')
      validate(input.type === 'ticket' || input.type === 'debt', 'Elegí un tipo de venta válido.')
      const draft = sales.getCart()
      validate(input.revision === draft.revision, 'El carrito cambió. Volvé a cargarlo antes de confirmar.')
      const cart = compute(draft)
      validate(cart.lines.length, 'Agregá al menos un producto al carrito.')
      validate(input.expectedTotal === cart.total, 'Cambió el total del carrito. Revisá los importes y volvé a intentar.')
      const entries = readPayments(input.payments, paymentMethods, attachments)
      validateTicketAttachments(null, [...documents.map(doc => doc.bytes), ...entries.map(entry => entry.attachment).filter(Boolean)])
      const paid = entries.reduce((sum, payment) => sum + payment.base, 0)
      const isDebt = input.type === 'debt'
      validate(isDebt ? (paid < cart.total) : (paid === cart.total),
        isDebt ? 'El pago inicial debe dejar un saldo pendiente.' : 'Los pagos deben sumar exactamente el total de la venta.')
      const debtor = readText(input.debtor ?? '', 'debtor', isDebt ? 'el nombre del deudor' : 'el nombre del cliente', 120, isDebt)
      const session = cash.getActive()
      validate((isDebt && !entries.length) || session, 'Abrí Caja antes de registrar un ticket o un cobro.')
      validate(!entries.length || input.sessionId === undefined || input.sessionId === session?.id,
        'La sesión de Caja cambió. Volvé a abrir la confirmación.')

      const surcharge = entries.reduce((sum, payment) => sum + payment.surcharge, 0)
      const total = cart.total + surcharge
      validate(total <= maxTotal, 'El total con recargos supera el máximo permitido.')
      const saleId = sales.createSale(key, input.type, debtor, { ...cart, surcharge, total })
      for (const line of cart.lines) sales.createLine(saleId, line)
      for (const [id, { quantity }] of cart.demand) {
        const before = inventory.findItem(id)
        const updated = inventory.updateStock(id, before.stockUnits - Number(quantity), before.costCents, false)
        inventory.recordMovement('sale', before, updated, `Venta #${saleId}`)
      }
      recordPayments(key, saleId, entries, session, 'initial')
      documents.forEach((doc, index) => sales.addDocument(saleId, 'sale:' + key, index, doc))
      sales.setCart({})
      return { sale: saleDetails(sales.getSale(saleId)), ...readCart() }
    }))
  }

  function payDebt(input, _documents, attachments) {
    return resultOf(() => transaction(database, () => {
      const key = operationKey(input?.operationKey)
      const saleId = readId(input.saleId, undefined, 'La deuda no es válida.')
      const prior = sales.getPaymentBatch(key)
      checkRequest('debt-payment', key, input, prior)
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
      validate(input.sessionId === undefined || input.sessionId === session.id, 'La sesión de Caja cambió. Volvé a abrir la confirmación.')
      const entries = readPayments(input.payments, paymentMethods, attachments)
      validateTicketAttachments(saleId, entries.map(entry => entry.attachment).filter(Boolean))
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
      const restored = new Map()
      for (const line of sales.listLines(id)) {
        if (!line.combo) {
          restored.set(line.itemId, (restored.get(line.itemId) ?? 0) + line.quantity)
          continue
        }
        for (const component of line.combo.components) {
          const units = component.quantity * (line.quantity / 1000)
          restored.set(component.itemId, (restored.get(component.itemId) ?? 0) + units)
        }
      }
      for (const [itemId, units] of restored) {
        const before = inventory.findStockItem(itemId)
        validate(before && before.stockUnits + units <= maxStock, 'La devolución supera el límite de stock admitido.')
        const updated = inventory.updateStock(itemId, before.stockUnits + units, before.costCents, false)
        inventory.recordMovement('adjustment', before, updated, `Reingreso de stock por anulación de la venta #${id}`)
      }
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

  return { getRegister, catalogPage, saveCart, listSales, history, getSale, cancelSale, getAttachment, getDocument,
    checkout: (input, current) => withAttachments(input, current, checkout, sales.getSaleByKey, { documents: true, payments: true }),
    payDebt: (input, current) => withAttachments(input, current, payDebt, sales.getPaymentBatch, { payments: true }),
    addDocuments: (input, current) => withAttachments(input, current, addDocuments, sales.documentOperation, { documents: true }),
  }
}

module.exports = { createSalesService }
