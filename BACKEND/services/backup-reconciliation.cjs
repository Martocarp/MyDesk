const { text } = require('../utils/i18n.cjs')
const { validate } = require('../validators/validation.cjs')

function reconcileSnapshot(database, version) {
  const check = (query, reason) => validate(!database.prepare(query).get(), text('backup_reconciliation.the_backup_cannot_be_restored_v1', { v1: reason }))
  if (version >= 4) {
    check(`SELECT 1 FROM cash_sessions s WHERE s.closed_at IS NOT NULL AND s.expected_cents <> s.opening_cents +
      COALESCE((SELECT SUM(m.direction * m.amount_cents) FROM cash_movements m
        WHERE m.session_id = s.id AND m.method = 'cash'), 0) LIMIT 1`,
    text('backup_reconciliation.the_expected_cash_in_a_reconciliation_does_not_match_the_opening_balance_an'))
  }
  if (version >= 17) {
    check(`SELECT 1 FROM legacy_cash_baseline b JOIN cash_sessions s ON s.id = b.session_id
      WHERE b.cash_cents IS NOT CASE b.includes_session WHEN 1 THEN s.counted_cents ELSE s.opening_cents END
        OR EXISTS (SELECT 1 FROM business_capital c WHERE c.business_id = b.business_id) LIMIT 1`,
    text('backup_reconciliation.the_historical_cash_baseline_does_not_match_its_source_record'))
  }
  if (version >= 5) {
    check(`SELECT 1 FROM sale_payments p JOIN sale_payment_batches b ON b.id = p.batch_id
      JOIN sales s ON s.id = p.sale_id JOIN cash_movements m ON m.id = p.cash_movement_id
      WHERE p.sale_id <> b.sale_id OR p.amount_cents <> m.amount_cents OR p.method <> m.method OR m.direction <> 1
        OR (b.kind = 'debt_payment' AND s.type <> 'debt')
        OR m.concept <> CASE b.kind WHEN 'initial' THEN 'sale_payment' ELSE 'debt_payment' END LIMIT 1`,
    text('backup_reconciliation.a_sale_or_debt_payment_does_not_match_its_cash_movement'))
    check(`SELECT 1 FROM cash_movements m WHERE m.concept IN ('sale_payment', 'debt_payment')
      AND NOT EXISTS (SELECT 1 FROM sale_payments p WHERE p.cash_movement_id = m.id) LIMIT 1`,
    text('backup_reconciliation.a_cash_receipt_has_no_linked_sale_payment'))
    const credit = version >= 12 ? "(p.amount_cents - CASE WHEN b.kind = 'debt_payment' THEN p.surcharge_cents ELSE 0 END)" : 'p.amount_cents'
    check(`SELECT 1 FROM sales s LEFT JOIN sale_payments p ON p.sale_id = s.id
      LEFT JOIN sale_payment_batches b ON b.id = p.batch_id
      GROUP BY s.id HAVING COALESCE(SUM(${credit}), 0) > s.total_cents
        OR (s.type = 'ticket' AND COALESCE(SUM(${credit}), 0) <> s.total_cents) LIMIT 1`,
    text('backup_reconciliation.the_credited_amount_of_a_ticket_or_debt_is_inconsistent'))
  }
  if (version < 16) return
  check(`SELECT 1 FROM cash_movements WHERE concept = 'internal_transfer'
    GROUP BY CASE WHEN method = 'cash' THEN substr(source_key, 1, length(source_key) - 5)
      WHEN method = 'transfer' THEN substr(source_key, 1, length(source_key) - 9) END
    HAVING COUNT(*) <> 2 OR COUNT(DISTINCT source_key) <> 2 OR COUNT(DISTINCT method) <> 2
      OR COUNT(DISTINCT session_id) <> 1 OR COUNT(DISTINCT amount_cents) <> 1
      OR MIN(source_key LIKE 'transfer:%:' || method) <> 1 OR SUM(direction) <> 0 LIMIT 1`,
  text('backup_reconciliation.an_internal_transfer_has_no_matching_entry_or_its_amounts_do_not_match'))
  check(`SELECT 1 FROM purchase_payments p JOIN cash_movements m ON m.id = p.movement_id
    WHERE m.method NOT IN ('cash','transfer') OR
      (p.receipt_id IS NOT NULL AND (m.direction <> -1 OR m.concept <> 'purchase_shipping'))
      OR (p.receipt_id IS NULL AND m.concept <> CASE m.direction WHEN -1 THEN 'purchase_payment' ELSE 'supplier_refund' END) LIMIT 1`,
  text('backup_reconciliation.a_purchase_shipping_or_refund_payment_has_an_invalid_matching_entry'))
  check(`SELECT 1 FROM cash_movements m WHERE m.concept IN ('purchase_payment','purchase_shipping','supplier_refund')
    AND NOT EXISTS (SELECT 1 FROM purchase_payments p WHERE p.movement_id = m.id) LIMIT 1`,
  text('backup_reconciliation.a_purchase_movement_has_no_linked_obligation'))
  check(`SELECT 1 FROM purchase_orders o JOIN purchase_payments p ON p.order_id = o.id
    JOIN cash_movements m ON m.id = p.movement_id WHERE p.receipt_id IS NULL GROUP BY o.id
    HAVING SUM(-m.direction * m.amount_cents) < 0 LIMIT 1`,
  text('backup_reconciliation.an_order_has_refunds_exceeding_recorded_payments'))
  check(`SELECT 1 FROM purchase_receipts r JOIN purchase_payments p ON p.receipt_id = r.id
    JOIN cash_movements m ON m.id = p.movement_id GROUP BY r.id HAVING SUM(m.amount_cents) > r.shipping LIMIT 1`,
  text('backup_reconciliation.shipping_payments_exceed_the_amount_due'))
  check(`SELECT 1 FROM purchase_receipts WHERE json_type(lines) <> 'array' OR json_array_length(lines) = 0 LIMIT 1`,
  text('backup_reconciliation.a_receipt_has_no_valid_merchandise_lines'))
  check(`SELECT 1 FROM purchase_receipts r, json_each(r.lines) j WHERE j.type <> 'object' LIMIT 1`,
  text('backup_reconciliation.a_receipt_line_has_an_invalid_format'))
  check(`WITH received AS (
      SELECT r.order_id, r.id, json_extract(j.value,'$.itemId') AS item,
        json_extract(j.value,'$.quantity') AS quantity, json_extract(j.value,'$.shipping') AS shipping,
        json_extract(j.value,'$.movementId') AS movement, json_extract(j.value,'$.cost') AS cost,
        json_extract(j.value,'$.acquiredCost') AS acquired
      FROM purchase_receipts r, json_each(r.lines) j
    )
    SELECT 1 FROM received r LEFT JOIN purchase_lines l ON l.order_id = r.order_id AND l.item_id = r.item
      LEFT JOIN inventory_movements m ON m.id = r.movement
    WHERE l.item_id IS NULL OR m.id IS NULL OR m.item_id <> r.item OR m.kind <> 'restock'
      OR typeof(r.quantity) <> 'integer' OR r.quantity <= 0 OR m.stock_after - m.stock_before <> r.quantity
      OR typeof(r.shipping) <> 'integer' OR r.shipping < 0
      OR m.cost_after IS NOT r.cost OR m.acquisition_cost IS NOT r.acquired
    UNION ALL SELECT 1 FROM received GROUP BY movement HAVING COUNT(*) > 1
    UNION ALL SELECT 1 FROM inventory_movements m WHERE m.operation_key LIKE 'purchase:%'
      AND NOT EXISTS (SELECT 1 FROM received r WHERE r.movement = m.id)
    UNION ALL SELECT 1 FROM purchase_receipts p JOIN received r ON r.id = p.id GROUP BY p.id HAVING SUM(r.shipping) <> p.shipping
    UNION ALL SELECT 1 FROM purchase_lines l LEFT JOIN received r ON r.order_id = l.order_id AND r.item = l.item_id
      GROUP BY l.order_id, l.item_id HAVING l.received <> COALESCE(SUM(r.quantity), 0) LIMIT 1`,
  text('backup_reconciliation.receipts_do_not_match_stock_costs_or_shipping_allocation'))
  check(`SELECT 1 FROM purchase_orders o LEFT JOIN purchase_lines l ON l.order_id = o.id GROUP BY o.id
    HAVING COUNT(l.item_id) = 0 OR o.total_cents <> SUM(
      ((CASE WHEN o.status IN ('canceled','received') THEN l.received ELSE l.quantity END) * l.unit_cost + 500) / 1000)
      OR o.status <> CASE WHEN SUM(l.received) = 0 THEN CASE WHEN SUM(l.canceled) = 0 THEN 'pending' ELSE 'canceled' END
        WHEN SUM(l.quantity - l.received - l.canceled) = 0 THEN 'received' ELSE 'partial' END LIMIT 1`,
  text('backup_reconciliation.an_order_has_amounts_or_statuses_incompatible_with_its_lines'))
}

module.exports = { reconcileSnapshot }
