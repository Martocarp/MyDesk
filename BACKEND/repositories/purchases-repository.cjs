const { exact, safeRow } = require('../utils/exact-integers.cjs')
const supplierFields = `id, name, phone, email, tax_id AS taxId, note, active, deleted_at AS deletedAt, revision`
const orderFields = `o.id, o.supplier_id AS supplierId, o.supplier_snapshot AS supplier, o.note, o.status, o.revision,
  o.total_cents AS total, o.created_at AS createdAt,
  COALESCE((SELECT SUM(-m.direction * m.amount_cents) FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id
    WHERE p.order_id = o.id AND p.receipt_id IS NULL), 0) AS paid,
  COALESCE((SELECT SUM(r.shipping) FROM purchase_receipts r WHERE r.order_id = o.id), 0) -
  COALESCE((SELECT SUM(-m.direction * m.amount_cents) FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id
    WHERE p.order_id = o.id AND p.receipt_id IS NOT NULL), 0) AS shippingDue,
  COALESCE((SELECT SUM(l.quantity) FROM purchase_lines l WHERE l.order_id = o.id), 0) AS quantity,
  COALESCE((SELECT SUM(l.received) FROM purchase_lines l WHERE l.order_id = o.id), 0) AS received,
  COALESCE((SELECT SUM(l.canceled) FROM purchase_lines l WHERE l.order_id = o.id), 0) AS canceled`

function createPurchasesRepository(database) {
  const business = database.prepare('SELECT name, category FROM business WHERE id = 1')
  const supplier = database.prepare(`SELECT ${supplierFields} FROM suppliers WHERE id = ?`)
  const suppliers = database.prepare(`SELECT s.*, COALESCE((SELECT SUM(max(o.total_cents - COALESCE((SELECT SUM(-m.direction * m.amount_cents)
    FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id WHERE p.order_id = o.id AND p.receipt_id IS NULL), 0), 0)
    + COALESCE((SELECT SUM(r.shipping) FROM purchase_receipts r WHERE r.order_id = o.id), 0)
    - COALESCE((SELECT SUM(m.amount_cents) FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id
      WHERE p.order_id = o.id AND p.receipt_id IS NOT NULL), 0)) FROM purchase_orders o WHERE o.supplier_id = s.id), 0) AS balance
    FROM (SELECT ${supplierFields} FROM suppliers WHERE deleted_at IS NULL) s ORDER BY name COLLATE NOCASE, id`)
  const addSupplier = database.prepare(`INSERT INTO suppliers (name, phone, email, tax_id, note)
    VALUES ($name, $phone, $email, $taxId, $note) RETURNING ${supplierFields}`)
  const editSupplier = database.prepare(`UPDATE suppliers SET name = $name, phone = $phone, email = $email, tax_id = $taxId,
    note = $note, revision = revision + 1 WHERE id = $id RETURNING ${supplierFields}`)
  const setSupplierActive = database.prepare('UPDATE suppliers SET active = ?, revision = revision + 1 WHERE id = ?')
  const deleteSupplier = database.prepare('UPDATE suppliers SET deleted_at = CURRENT_TIMESTAMP, active = 0, revision = revision + 1 WHERE id = ?')

  const order = database.prepare(`SELECT ${orderFields} FROM purchase_orders o WHERE o.id = ?`)
  const orders = database.prepare(`WITH orders AS (SELECT ${orderFields} FROM purchase_orders o
    WHERE o.id < $before AND o.created_at >= $start AND o.created_at < $end AND ($supplierId IS NULL OR o.supplier_id = $supplierId)
      AND ($status = '' OR o.status = $status) AND ($query = '' OR instr(lower(json_extract(o.supplier_snapshot, '$.name')), lower($query)) > 0
        OR instr(CAST(o.id AS TEXT), $query) > 0))
    SELECT * FROM orders WHERE $financial = '' OR ($financial = 'pending' AND paid < total)
      OR ($financial = 'paid' AND paid = total AND status <> 'canceled') OR ($financial = 'refund' AND paid > total)
    ORDER BY id DESC LIMIT 41`)
  const addOrder = database.prepare('INSERT INTO purchase_orders (supplier_id, supplier_snapshot, note, total_cents) VALUES (?, ?, ?, ?) RETURNING id')
  const updateOrder = database.prepare('UPDATE purchase_orders SET note = ?, total_cents = ?, status = ?, revision = revision + 1 WHERE id = ?')
  const lines = database.prepare(`SELECT item_id AS itemId, name, brand, sku, fractional, quantity, unit_cost AS unitCost, received, canceled
    FROM purchase_lines WHERE order_id = ? ORDER BY item_id`)
  const clearLines = database.prepare('DELETE FROM purchase_lines WHERE order_id = ?')
  const addLine = database.prepare(`INSERT INTO purchase_lines (order_id, item_id, name, brand, sku, fractional, quantity, unit_cost)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
  const receive = database.prepare('UPDATE purchase_lines SET received = received + ? WHERE order_id = ? AND item_id = ?')
  const cancelRemaining = database.prepare('UPDATE purchase_lines SET canceled = quantity - received WHERE order_id = ?')

  const receipts = database.prepare(`SELECT r.id, r.shipping, r.lines, r.created_at AS createdAt,
    r.shipping - COALESCE((SELECT SUM(m.amount_cents) FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id
      WHERE p.order_id = r.order_id AND p.receipt_id = r.id), 0) AS due
    FROM purchase_receipts r WHERE r.order_id = ? ORDER BY r.id`)
  const addReceipt = database.prepare('INSERT INTO purchase_receipts (order_id, shipping, lines) VALUES (?, ?, ?) RETURNING id')
  const addPayment = database.prepare('INSERT INTO purchase_payments (order_id, receipt_id, movement_id) VALUES (?, ?, ?)')
  const payments = database.prepare(`SELECT p.movement_id AS id, p.receipt_id AS receiptId, m.amount_cents AS amount, m.direction,
    m.method, m.payment_method_id AS methodId, m.payment_method_name AS methodName, m.created_at AS createdAt
    FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id WHERE p.order_id = ? ORDER BY p.movement_id`)
  const addEvent = database.prepare('INSERT INTO purchase_events (operation_key, order_id, kind, detail) VALUES (?, ?, ?, ?)')
  const event = database.prepare('SELECT order_id AS orderId, kind FROM purchase_events WHERE operation_key = ?')
  const events = database.prepare(`SELECT kind, detail AS snapshot, created_at AS createdAt FROM purchase_events WHERE order_id = ? ORDER BY rowid`)

  return {
    business: () => business.get(),
    supplier: id => supplier.get(id), suppliers: () => exact(suppliers).all().map(safeRow),
    saveSupplier: fields => fields.id ? editSupplier.get(fields) : addSupplier.get(fields),
    setSupplierActive: (id, active) => setSupplierActive.run(active, id), deleteSupplier: id => deleteSupplier.run(id),
    order: id => safeRow(exact(order).get(id)), orders: filters => exact(orders).all(filters).map(safeRow),
    addOrder: (supplier, note, total) => addOrder.get(supplier.id, JSON.stringify(supplier), note, total).id,
    updateOrder: (id, note, total, status) => updateOrder.run(note, total, status, id),
    lines: id => lines.all(id), replaceLines: (id, rows) => {
      clearLines.run(id)
      for (const row of rows) addLine.run(id, row.itemId, row.name, row.brand, row.sku, row.fractional, row.quantity, row.unitCost)
    },
    receive: (id, itemId, quantity) => receive.run(quantity, id, itemId), cancelRemaining: id => cancelRemaining.run(id),
    receipts: id => exact(receipts).all(id).map(safeRow).map(row => ({ ...row, lines: JSON.parse(row.lines) })),
    addReceipt: (id, shipping, items) => addReceipt.get(id, shipping, JSON.stringify(items)).id,
    addPayment: (orderId, receiptId, movementId) => addPayment.run(orderId, receiptId, movementId), payments: id => payments.all(id),
    event: key => event.get(key), events: id => events.all(id).map(row => ({ ...row, snapshot: JSON.parse(row.snapshot) })),
    addEvent: (key, id, kind, data) => addEvent.run(key, id, kind, JSON.stringify(data)),
  }
}

module.exports = { createPurchasesRepository }
