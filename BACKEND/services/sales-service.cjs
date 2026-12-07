const { text } = require('../utils/i18n.cjs')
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
  const name = readText(file?.name, undefined, text('sales.the_name_of_the_v1', { v1: label }), 120)
  validate(file.bytes instanceof Uint8Array && file.bytes.length <= maxAttachment, text('sales.each_v1_must_be_no_larger_than_5_mb', { v1: label }))
  const bytes = Buffer.from(file.bytes)
  const format = signatures.find(([, signature]) => bytes.subarray(0, signature.length).equals(signature))?.[0]
  const extension = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase()
  validate(format && (extension === format || (format === 'jpg' && extension === 'jpeg')), text('sales.attach_pdf_png_or_jpg_files_with_the_corresponding_extension'))
  validate(format === 'pdf' || validAttachment(format, bytes), text('sales.the_file_is_damaged_incomplete_or_exceeds_the_allowed_dimensions'))
  validate(format === 'pdf' || !decodeImage || decodeImage(bytes), text('sales.the_image_could_not_be_decoded'))
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\.[^.]*$/, '').replace(/^[. ]+|[. ]+$/g, '')
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/iu.test(safeName)
  return { name: `${reserved ? label : safeName || label}.${format}`, bytes, format }
}

function readDiscount(draft, subtotal) {
  const mode = draft.discountMode ?? 'none'
  validate(['none', 'fixed', 'percent'].includes(mode), text('sales.choose_a_valid_adjustment_type'))
  if (mode === 'none') return 0
  const value = readDecimal(draft.discount, 'discount', text('combos.the_discount'), 2)
  if (mode === 'fixed') return value
  validate(value <= 10000, text('sales.enter_a_percentage_between_0_and_100'), 'discount')
  return roundRatio(BigInt(subtotal) * BigInt(value), 10000)
}

function readPayments(input, paymentMethods, attachments) {
  const entries = input ?? []
  validate(Array.isArray(entries) && entries.length <= 10, text('sales.enter_up_to_ten_payments_per_operation'))
  return entries.map((entry, index) => {
    const method = paymentMethods.find(entry?.method)
    validate(method?.active, text('cash.choose_an_enabled_payment_method'))
    validate(entry.expectedRate === undefined || entry.expectedRate === method.rate,
      text('sales.the_payment_method_surcharge_changed_close_and_reopen_the_form'))
    const base = readDecimal(entry.amount, 'amount', text('sales.the_base_payment_amount'), 2)
    validate(base > 0, text('sales.each_payment_must_have_an_amount_greater_than_zero'), 'amount')
    const surcharge = roundRatio(BigInt(base) * BigInt(method.rate), 10000)
    const amount = base + surcharge
    validate(amount <= maxTotal, text('sales.the_amount_including_surcharge_exceeds_the_maximum_allowed'))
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
  const unavailableWarning = text('sales.remove_unavailable_products_from_the_cart_before_confirming_the_sale')
  const quantities = draft => new Map((draft.lines ?? []).map(line => [line.itemId, line.quantity]))

  function validateTicketAttachments(id, files) {
    const current = id ? sales.attachmentUsage(id) : { bytes: 0, count: 0 }
    validate(current.bytes + files.reduce((sum, bytes) => sum + bytes.length, 0) <= maxTicketBytes &&
      current.count + files.length <= maxTicketFiles, text('sales.the_receipt_allows_up_to_25_files_and_25_mb_in_total'))
  }

  async function withAttachments(input, assertCurrent, action, findPrior, { documents, payments }) {
    const prepared = resultOf(() => {
      const key = operationKey(input?.operationKey)
      if (findPrior(key)) return { replay: true }
      const files = documents ? input.documents ?? [] : []
      const entries = payments ? input.payments ?? [] : []
      validate(Array.isArray(files) && files.length <= 5, text('sales.you_can_attach_up_to_five_documents_per_operation'))
      validate(Array.isArray(entries) && entries.length <= 10, text('sales.enter_up_to_ten_payments_per_operation'))
      const raw = [...files, ...entries.map(entry => entry?.attachment).filter(file => file != null)]
      const total = raw.reduce((bytes, file) => bytes + (file?.bytes instanceof Uint8Array ? file.bytes.length : 0), 0)
      validate(total <= maxTicketBytes, text('sales.the_receipt_allows_up_to_25_mb_in_total'))
      const docs = files.map(file => readAttachment(file, text('sales.document'), decodeImage))
      const proofs = entries.map(entry => entry?.attachment == null ? null : readAttachment(entry.attachment, text('sales.payment_receipt'), decodeImage))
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
    validate(Array.isArray(rows) && rows.length <= 100, text('sales.the_cart_allows_up_to_one_hundred_products_or_variants'))
    const seen = new Set()
    const lines = []
    const demand = new Map()
    let stockWarning = ''
    function requireStock(id, quantity, stock, name) {
      const total = (demand.get(id)?.quantity ?? 0n) + quantity
      demand.set(id, { quantity: total, stock, name })
    }
    for (const row of rows) {
      const id = readId(row?.itemId, undefined, text('inventory.invalid_product'))
      validate(!seen.has(id), text('sales.the_cart_contains_a_duplicate_sku'))
      seen.add(id)
      const item = sales.getItem(id) ?? combos.get(id)
      if (!item?.active) {
        validate(priorQuantities?.has(id) && priorQuantities.get(id) === row.quantity, unavailableWarning)
        continue
      }
      const quantity = readDecimal(row.quantity, 'quantity', text('purchases.the_quantity'), item.fractional ? 3 : 0) * (item.fractional ? 1 : 1000)
      validate(quantity > 0, text('sales.the_quantity_must_be_greater_than_zero'), 'quantity')
      const variant = [item.valueOne, item.valueTwo].filter(Boolean).join(' · ')
      let combo
      if (item.isCombo) {
        validate(priorQuantities || draft.comboRevisions?.[id] === item.revision,
          text('sales.bundle_v1_changed_review_the_cart_before_confirming', { v1: item.name }))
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
      validate(item.cost !== null, text('sales.the_component_cost_exceeds_the_allowed_maximum'))
      const costSubtotal = roundRatio(BigInt(quantity) * BigInt(item.cost), 1000)
      validate(subtotal <= maxTotal && costSubtotal <= maxTotal, text('sales.the_quantity_exceeds_the_cart_amount_limit'))
      lines.push({ ...item, variant, quantity, subtotal, costSubtotal, ...(combo ? { combo } : {}) })
    }
    for (const { quantity, stock, name } of demand.values()) {
      if (quantity > BigInt(stock)) stockWarning ||= text('sales.insufficient_stock_for_v1_considering_the_entire_cart', { v1: name })
    }
    validate(priorQuantities || !stockWarning, stockWarning, 'quantity')
    const subtotal = lines.reduce((sum, line) => sum + line.subtotal, 0)
    const discount = readDiscount(draft, subtotal)
    const total = subtotal - discount
    validate(discount <= subtotal, text('sales.the_discount_exceeds_the_subtotal'), 'discount')
    validate(total <= maxTotal, text('sales.the_total_exceeds_the_maximum_amount'))
    const note = readText(draft.note ?? '', 'note', text('sales.the_note'), 1000, false)
    return { lines, subtotal, discount, total, note, demand, stockWarning }
  }

  function readCart() {
    const draft = sales.getCart()
    try {
      const { demand, stockWarning, ...totals } = compute(draft, quantities(draft))
      const warnings = []
      if (stockWarning) warnings.push(stockWarning)
      if (totals.lines.length < (draft.lines?.length ?? 0)) warnings.push(unavailableWarning)
      if (draft.surchargeMode && draft.surchargeMode !== 'none') warnings.push(text('sales.the_draft_s_manual_surcharge_was_replaced_by_the_surcharge_of_each_payment_'))
      const warning = warnings.length === 2
        ? text('sales.warning_pair', { v1: warnings[0], v2: warnings[1] })
        : warnings.length === 3
          ? text('sales.warning_triple', { v1: warnings[0], v2: warnings[1], v3: warnings[2] })
          : warnings[0] ?? null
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
      const term = normalize(readText(input?.query ?? '', 'query', text('common.the_search_query'), 120, false))
      const skip = input?.skip ?? 0
      validate(Number.isSafeInteger(skip) && skip >= 0, text('sales.invalid_catalog_page'))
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
      validate(input?.revision === current.revision, text('sales.the_cart_changed_reload_it_to_continue'))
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
      const sale = sales.getSale(readId(input?.id, undefined, text('sales.invalid_sale')))
      validate(sale, text('sales.the_sale_is_no_longer_available'))
      return saleDetails(sale)
    }, false))
  }

  function history(input) {
    return resultOf(() => transaction(database, () => {
      const period = localPeriod(input)
      const before = readId(input.before ?? Number.MAX_SAFE_INTEGER, undefined, text('common.invalid_page'))
      const status = input.status || null
      validate(status === null || ['paid', 'partial', 'pending', 'canceled'].includes(status), text('sales.invalid_payment_status'))
      const rawTicket = typeof input.ticket === 'string' ? input.ticket.trim() : input.ticket
      const hasTicket = rawTicket != null && rawTicket !== ''
      validate(!hasTicket || typeof rawTicket === 'number' || (typeof rawTicket === 'string' && /^\d+$/.test(rawTicket)),
        text('sales.enter_a_valid_receipt_number'))
      const ticket = hasTicket ? readId(Number(rawTicket), undefined, text('sales.enter_a_valid_receipt_number')) : null
      const filters = { ...period, status, ticket,
        customer: readText(input.customer ?? '', undefined, text('sales.the_customer'), 120, false),
        method: input.method ? readText(input.method, undefined, text('payment_methods.the_payment_method'), 36) : null }
      const rows = sales.history(filters, before)
      return { rows: rows.slice(0, 40).map(row => ({
        ...row, methods: JSON.parse(row.methods), paymentLabels: JSON.parse(row.paymentLabels),
      })),
        hasMore: rows.length > 40,
        ...(input.before === undefined ? { summary: sales.historyTotals(filters), methods: sales.historyMethods() } : {}) }
    }, false))
  }

  function addDocuments(input, documents) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.saleId, undefined, text('sales.invalid_sale'))
      const sale = sales.getSale(id)
      validate(sale, text('sales.the_sale_is_no_longer_available'))
      const key = operationKey(input.operationKey)
      const prior = sales.documentOperation(key)
      checkRequest('sale-documents', key, input, prior)
      validate(!prior || prior.saleId === id, text('common.the_operation_id_has_already_been_used'))
      if (!prior) {
        validate(documents.length, text('sales.choose_at_least_one_document'))
        validateTicketAttachments(id, documents.map(doc => doc.bytes))
        documents.forEach((doc, index) => sales.addDocument(id, key, index, doc))
      }
      return sales.listDocuments(id)
    }))
  }

  function listSales(input) {
    return resultOf(() => transaction(database, () => {
      const before = readId(input?.before ?? Number.MAX_SAFE_INTEGER, undefined, text('inventory.invalid_selected_page'))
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
      validate(!sales.getPaymentBatch(key), text('common.the_operation_id_has_already_been_used'))
      validate(input.type === 'ticket' || input.type === 'debt', text('sales.choose_a_valid_sale_type'))
      const draft = sales.getCart()
      validate(input.revision === draft.revision, text('sales.the_cart_changed_reload_it_before_confirming'))
      const cart = compute(draft)
      validate(cart.lines.length, text('sales.add_at_least_one_product_to_the_cart'))
      validate(input.expectedTotal === cart.total, text('sales.the_cart_total_changed_review_the_amounts_and_try_again'))
      const entries = readPayments(input.payments, paymentMethods, attachments)
      validateTicketAttachments(null, [...documents.map(doc => doc.bytes), ...entries.map(entry => entry.attachment).filter(Boolean)])
      const paid = entries.reduce((sum, payment) => sum + payment.base, 0)
      const isDebt = input.type === 'debt'
      validate(isDebt ? (paid < cart.total) : (paid === cart.total),
        isDebt ? text('sales.the_initial_payment_must_leave_an_outstanding_balance') : text('sales.payments_must_add_up_to_the_exact_sale_total'))
      const debtor = readText(input.debtor ?? '', 'debtor', isDebt ? text('sales.the_debtor_s_name') : text('sales.the_customer_s_name'), 120, isDebt)
      const session = cash.getActive()
      validate((isDebt && !entries.length) || session, text('sales.open_cash_before_recording_a_sale_or_payment'))
      validate(!entries.length || input.sessionId === undefined || input.sessionId === session?.id,
        text('sales.the_cash_session_changed_reopen_the_confirmation'))

      const surcharge = entries.reduce((sum, payment) => sum + payment.surcharge, 0)
      const total = cart.total + surcharge
      validate(total <= maxTotal, text('sales.the_total_including_surcharges_exceeds_the_allowed_maximum'))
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
      const saleId = readId(input.saleId, undefined, text('sales.invalid_debt'))
      const prior = sales.getPaymentBatch(key)
      checkRequest('debt-payment', key, input, prior)
      if (prior) {
        validate(prior.saleId === saleId && !sales.getSaleByKey(key), text('common.the_operation_id_has_already_been_used'))
        return saleDetails(sales.getSale(saleId))
      }
      capitalRepository.requireReady()
      validate(!sales.getSaleByKey(key), text('common.the_operation_id_has_already_been_used'))
      const sale = sales.getSale(saleId)
      validate(sale?.type === 'debt' && !sale.canceledAt, text('sales.the_debt_is_not_available_for_collection'))
      const session = cash.getActive()
      validate(session, text('sales.open_cash_to_collect_the_debt'))
      validate(input.sessionId === undefined || input.sessionId === session.id, text('sales.the_cash_session_changed_reopen_the_confirmation'))
      const entries = readPayments(input.payments, paymentMethods, attachments)
      validateTicketAttachments(saleId, entries.map(entry => entry.attachment).filter(Boolean))
      const amount = entries.reduce((sum, payment) => sum + payment.base, 0)
      const balance = saleDetails(sale).balance
      validate(amount > 0 && amount <= balance, text('sales.enter_a_payment_greater_than_zero_that_does_not_exceed_the_balance'))
      recordPayments(key, saleId, entries, session, 'debt_payment')
      return saleDetails(sale)
    }))
  }

  function cancelSale(input) {
    return resultOf(() => transaction(database, () => {
      const id = readId(input?.saleId, undefined, text('sales.invalid_sale'))
      const sale = sales.getSale(id)
      validate(sale && !sale.canceledAt, text('sales.the_sale_is_not_available_for_cancellation'))
      const reason = readText(input.reason, 'reason', text('sales.the_cancellation_reason'), 250)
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
        validate(before && before.stockUnits + units <= maxStock, text('sales.the_return_exceeds_the_allowed_stock_limit'))
        const updated = inventory.updateStock(itemId, before.stockUnits + units, before.costCents, false)
        inventory.recordMovement('adjustment', before, updated, `Reingreso de stock por anulación de la venta #${id}`)
      }
      sales.cancelSale(id, reason)
      return saleDetails(sales.getSale(id))
    }))
  }

  function getAttachment(id) {
    return resultOf(() => {
      const payment = sales.getAttachment(readId(id, undefined, text('sales.invalid_payment_receipt')))
      validate(payment?.bytes, text('sales.that_payment_has_no_attached_receipt'))
      return payment
    })
  }

  function getDocument(id) {
    return resultOf(() => {
      const document = sales.getDocument(readId(id, undefined, text('sales.invalid_document')))
      validate(document, text('sales.the_document_is_no_longer_available'))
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
