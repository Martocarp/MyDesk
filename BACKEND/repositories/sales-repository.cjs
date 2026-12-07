const { exact, compact } = require('../utils/exact-integers.cjs')

const saleColumns = `
  id, type, debtor, note, subtotal_cents AS subtotal, discount_cents AS discount,
  surcharge_cents AS surcharge, total_cents AS total, canceled_at AS canceledAt,
  cancel_reason AS cancelReason, settlement_pending AS settlementPending, created_at AS createdAt
`
const catalogColumns = `
  i.id, i.product_id AS productId, i.sku, i.barcode, i.value_one AS valueOne, i.value_two AS valueTwo,
  i.price_cents AS price, i.cost_cents AS cost, i.stock_units AS stock, COALESCE(i.name, p.name) AS name,
  COALESCE(i.brand, p.brand) AS brand, c.name AS category,
  m.fractional, (i.active AND p.active AND c.active) AS active
`
const catalogJoins = `
  FROM inventory_items i JOIN inventory_products p ON p.id = i.product_id
  JOIN inventory_categories c ON c.id = COALESCE(i.category_id, p.category_id)
  JOIN inventory_measures m ON m.id = COALESCE(i.measure_id, p.measure_id)
`
const catalogAvailable = 'p.is_combo = 0 AND i.deleted_at IS NULL AND p.deleted_at IS NULL AND c.deleted_at IS NULL'
const creditedPayment = "(p.amount_cents - CASE WHEN b.kind = 'debt_payment' THEN p.surcharge_cents ELSE 0 END)"

function createSalesRepository(database) {
  database.function('mydesk_search', { deterministic: true }, value =>
    value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es'))
  const getCart = database.prepare('SELECT revision, draft FROM sale_cart WHERE id = 1')
  const setCart = database.prepare('UPDATE sale_cart SET draft = ?, revision = revision + 1 WHERE id = 1')
  const itemById = database.prepare(`SELECT ${catalogColumns} ${catalogJoins} WHERE i.id = ? AND ${catalogAvailable}`)
  const catalog = database.prepare(`SELECT ${catalogColumns} ${catalogJoins}
    WHERE i.active = 1 AND p.active = 1 AND c.active = 1 AND ${catalogAvailable} ORDER BY p.name COLLATE NOCASE, i.id`)
  const catalogPage = database.prepare(`SELECT ${catalogColumns} ${catalogJoins}
    WHERE i.active = 1 AND p.active = 1 AND c.active = 1 AND ${catalogAvailable}
      AND ($term = '' OR instr(mydesk_search(COALESCE(i.name, p.name)), $term) > 0
        OR instr(mydesk_search(COALESCE(i.brand, p.brand, '')), $term) > 0
        OR instr(mydesk_search(i.sku), $term) > 0 OR instr(mydesk_search(COALESCE(i.barcode, '')), $term) > 0
        OR instr(mydesk_search(i.value_one), $term) > 0 OR instr(mydesk_search(i.value_two), $term) > 0)
    ORDER BY p.name COLLATE NOCASE, i.id LIMIT 61 OFFSET $skip`)
  const saleById = database.prepare(`SELECT ${saleColumns} FROM sales WHERE id = ?`)
  const saleByKey = database.prepare('SELECT id FROM sales WHERE operation_key = ?')
  const salesPage = database.prepare(`SELECT ${saleColumns} FROM sales WHERE id < ? ORDER BY id DESC LIMIT 40`)
  const debtPage = database.prepare(`
    SELECT ${saleColumns} FROM sales WHERE id < ? AND type = 'debt' AND canceled_at IS NULL
      AND total_cents > COALESCE((SELECT SUM(${creditedPayment}) FROM sale_payments p
        JOIN sale_payment_batches b ON b.id = p.batch_id WHERE p.sale_id = sales.id), 0)
    ORDER BY id DESC LIMIT 40
  `)
  const historyFilter = `
    WITH candidates AS (
      SELECT s.*, COALESCE((SELECT SUM(${creditedPayment}) FROM sale_payments p
        JOIN sale_payment_batches b ON b.id = p.batch_id WHERE p.sale_id = s.id), 0) AS credited
      FROM sales s WHERE s.created_at >= $start AND s.created_at < $end
        AND ($ticket IS NULL OR s.id = $ticket)
        AND instr(mydesk_search(s.debtor), mydesk_search($customer)) > 0
        AND ($method IS NULL OR EXISTS (SELECT 1 FROM sale_payments p
          WHERE p.sale_id = s.id AND COALESCE(p.payment_method_id, p.method) = $method))
    ), filtered AS (
      SELECT *, total_cents - credited AS balance,
        CASE WHEN canceled_at IS NOT NULL THEN 'canceled' WHEN credited >= total_cents THEN 'paid'
          WHEN credited > 0 THEN 'partial' ELSE 'pending' END AS status
      FROM candidates
    )`
  const historyRows = database.prepare(historyFilter + `
    SELECT ${saleColumns}, status, CASE WHEN canceled_at IS NULL THEN balance ELSE 0 END AS balance,
      COALESCE((SELECT SUM(p.amount_cents) FROM sale_payments p WHERE p.sale_id = filtered.id), 0) AS paid,
      (SELECT json_group_array(DISTINCT COALESCE(p.payment_method_name, p.method)) FROM sale_payments p WHERE p.sale_id = filtered.id) AS methods,
      (SELECT json_group_array(DISTINCT json_object('method', p.method, 'methodId', p.payment_method_id,
        'methodName', p.payment_method_name)) FROM sale_payments p WHERE p.sale_id = filtered.id) AS paymentLabels,
      (SELECT COUNT(*) FROM sale_documents WHERE sale_id = filtered.id) +
        (SELECT COUNT(*) FROM sale_payments WHERE sale_id = filtered.id AND attachment_name IS NOT NULL) AS documents
    FROM filtered WHERE ($status IS NULL OR status = $status) AND id < $before ORDER BY id DESC LIMIT 41
  `)
  const historyTotals = exact(database.prepare(`
    WITH eligible AS (
      SELECT s.id, s.total_cents, s.canceled_at
      FROM sales s WHERE s.created_at >= $start AND s.created_at < $end AND ($ticket IS NULL OR s.id = $ticket)
        AND ($customer = '' OR instr(mydesk_search(s.debtor), mydesk_search($customer)) > 0)
        AND ($method IS NULL OR EXISTS (SELECT 1 FROM sale_payments p WHERE p.sale_id = s.id
          AND COALESCE(p.payment_method_id, p.method) = $method))
    ), balances AS (
      SELECT s.*, COALESCE(SUM(p.amount_cents),0) AS paid, COALESCE(SUM(${creditedPayment}),0) AS credited
      FROM eligible s LEFT JOIN sale_payments p ON p.sale_id = s.id
      LEFT JOIN sale_payment_batches b ON b.id = p.batch_id GROUP BY s.id
    )
    SELECT COUNT(*) AS count,
      COALESCE(SUM(CASE WHEN canceled_at IS NULL THEN total_cents END), 0) AS registered,
      COALESCE(SUM(CASE WHEN canceled_at IS NULL THEN total_cents - credited END), 0) AS outstanding,
      COALESCE(SUM(paid), 0) AS paid
    FROM balances WHERE $status IS NULL OR $status = CASE
      WHEN canceled_at IS NOT NULL THEN 'canceled' WHEN credited >= total_cents THEN 'paid'
      WHEN credited > 0 THEN 'partial' ELSE 'pending' END
  `))
  const historyMethods = database.prepare(`
    SELECT COALESCE(payment_method_id, method) AS id, MAX(payment_method_name) AS name
    FROM sale_payments GROUP BY COALESCE(payment_method_id, method) ORDER BY name, id
  `)
  const docs = database.prepare('SELECT id, name, created_at AS createdAt FROM sale_documents WHERE sale_id = ? ORDER BY id')
  const attachmentUsage = database.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(size), 0) AS bytes FROM (
      SELECT length(bytes) AS size FROM sale_documents WHERE sale_id = $id
      UNION ALL SELECT length(attachment) FROM sale_payments WHERE sale_id = $id AND attachment IS NOT NULL
    )
  `)
  const docBytes = database.prepare('SELECT name, bytes FROM sale_documents WHERE id = ?')
  const documentOperation = database.prepare('SELECT sale_id AS saleId FROM sale_documents WHERE operation_key = ? LIMIT 1')
  const insertDoc = database.prepare('INSERT INTO sale_documents (sale_id, operation_key, position, name, bytes) VALUES (?, ?, ?, ?, ?)')
  const lines = database.prepare(`
    SELECT item_id AS itemId, product_name AS name, product_brand AS brand, category_name AS category, variant_name AS variant, sku,
      quantity_units AS quantity, unit_price_cents AS price, unit_cost_cents AS cost, subtotal_cents AS subtotal,
      combo_snapshot AS snapshot
    FROM sale_lines WHERE sale_id = ? ORDER BY id
  `)
  const payments = database.prepare(`
    SELECT p.id, p.method, p.payment_method_id AS methodId, p.payment_method_name AS methodName, p.amount_cents AS amount, b.kind,
      p.surcharge_rate AS rate, p.surcharge_cents AS surcharge, ${creditedPayment} AS credited,
      p.attachment_name AS attachmentName, p.created_at AS createdAt
    FROM sale_payments p JOIN sale_payment_batches b ON b.id = p.batch_id WHERE p.sale_id = ? ORDER BY p.id
  `)
  const insertSale = database.prepare(`
    INSERT INTO sales (operation_key, type, debtor, note, subtotal_cents, discount_cents, surcharge_cents, total_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
  `)
  const insertLine = database.prepare(`
    INSERT INTO sale_lines (sale_id, item_id, product_name, category_name, variant_name, sku, quantity_units,
      unit_price_cents, unit_cost_cents, subtotal_cents, cost_cents, product_brand, combo_snapshot)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const batchByKey = database.prepare('SELECT sale_id AS saleId FROM sale_payment_batches WHERE operation_key = ?')
  const insertBatch = database.prepare('INSERT INTO sale_payment_batches (operation_key, sale_id, kind) VALUES (?, ?, ?) RETURNING id')
  const insertPayment = database.prepare(`
    INSERT INTO sale_payments (batch_id, sale_id, cash_movement_id, method, amount_cents, attachment_name, attachment,
      payment_method_id, payment_method_name, surcharge_rate, surcharge_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const attachment = database.prepare('SELECT attachment_name AS name, attachment AS bytes FROM sale_payments WHERE id = ?')
  const cancelSale = database.prepare(`
    UPDATE sales SET canceled_at = CURRENT_TIMESTAMP, cancel_reason = ?, settlement_pending = 1 WHERE id = ?
  `)

  return {
    attachmentUsage: id => attachmentUsage.get({ id }),
    catalogPage: (term, skip) => catalogPage.all({ term, skip }),
    getCart: () => { const item = getCart.get(); return { revision: item.revision, ...JSON.parse(item.draft) } },
    setCart: (draft) => setCart.run(JSON.stringify(draft)),
    getItem: (id) => itemById.get(id),
    listCatalog: () => catalog.all(),
    getSale: (id) => saleById.get(id),
    getSaleByKey: (key) => saleByKey.get(key),
    listSales: (before, debtOnly) => (debtOnly ? debtPage : salesPage).all(before),
    listLines: (id) => lines.all(id).map(({ snapshot, ...line }) => snapshot ? { ...line, combo: JSON.parse(snapshot) } : line),
    listPayments: (id) => payments.all(id),
    history: (filters, before) => historyRows.all({ ...filters, before }),
    historyTotals: filters => Object.fromEntries(Object.entries(historyTotals.get(filters)).map(([key, value]) => [key, compact(value)])),
    historyMethods: () => historyMethods.all(),
    listDocuments: id => docs.all(id),
    getDocument: id => docBytes.get(id),
    documentOperation: key => documentOperation.get(key),
    addDocument: (id, key, position, doc) => insertDoc.run(id, key, position, doc.name, doc.bytes),
    createSale: (key, type, debtor, cart) =>
      insertSale.get(key, type, debtor, cart.note, cart.subtotal, cart.discount, cart.surcharge, cart.total).id,
    createLine: (saleId, line) => insertLine.run(saleId, line.id, line.name, line.category, line.variant, line.sku,
      line.quantity, line.price, line.cost, line.subtotal, line.costSubtotal, line.brand ?? null,
      line.combo ? JSON.stringify(line.combo) : null),
    getPaymentBatch: (key) => batchByKey.get(key),
    createBatch: (key, saleId, kind) => insertBatch.get(key, saleId, kind).id,
    createPayment: (batchId, saleId, movementId, payment) => insertPayment.run(
      batchId, saleId, movementId, payment.method, payment.amount, payment.attachmentName, payment.attachment,
      payment.methodId, payment.methodName, payment.rate, payment.surcharge,
    ),
    getAttachment: (id) => attachment.get(id),
    cancelSale: (id, reason) => cancelSale.run(reason, id),
  }
}

module.exports = { createSalesRepository, creditedPayment }
