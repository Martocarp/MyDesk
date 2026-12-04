module.exports = `
  CREATE TABLE sale_cart (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL CHECK (revision >= 0),
    draft TEXT NOT NULL CHECK (json_valid(draft))
  ) STRICT;
  INSERT INTO sale_cart VALUES (1, 0, '{}');

  CREATE TABLE sales (
    id INTEGER PRIMARY KEY,
    operation_key TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('ticket', 'debt')),
    debtor TEXT NOT NULL,
    note TEXT NOT NULL,
    subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
    discount_cents INTEGER NOT NULL CHECK (discount_cents BETWEEN 0 AND subtotal_cents),
    surcharge_cents INTEGER NOT NULL CHECK (surcharge_cents >= 0),
    total_cents INTEGER NOT NULL CHECK (total_cents = subtotal_cents - discount_cents + surcharge_cents),
    canceled_at TEXT,
    cancel_reason TEXT,
    settlement_pending INTEGER NOT NULL DEFAULT 0 CHECK (settlement_pending IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX sales_date ON sales(created_at);

  CREATE TABLE sale_lines (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    item_id INTEGER NOT NULL REFERENCES inventory_items(id),
    product_name TEXT NOT NULL,
    category_name TEXT NOT NULL,
    variant_name TEXT NOT NULL,
    sku TEXT NOT NULL,
    quantity_units INTEGER NOT NULL CHECK (quantity_units > 0),
    unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
    unit_cost_cents INTEGER NOT NULL CHECK (unit_cost_cents >= 0),
    subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
    cost_cents INTEGER NOT NULL CHECK (cost_cents >= 0),
    UNIQUE (sale_id, item_id)
  ) STRICT;

  CREATE TABLE sale_payment_batches (
    id INTEGER PRIMARY KEY,
    operation_key TEXT NOT NULL UNIQUE,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    kind TEXT NOT NULL CHECK (kind IN ('initial', 'debt_payment'))
  ) STRICT;
  CREATE TABLE sale_payments (
    id INTEGER PRIMARY KEY,
    batch_id INTEGER NOT NULL REFERENCES sale_payment_batches(id),
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    cash_movement_id INTEGER NOT NULL UNIQUE REFERENCES cash_movements(id),
    method TEXT NOT NULL CHECK (method IN ('cash', 'transfer', 'card')),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    attachment_name TEXT,
    attachment BLOB,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((attachment IS NULL) = (attachment_name IS NULL))
  ) STRICT;
  CREATE INDEX sale_payments_sale ON sale_payments(sale_id);
  CREATE INDEX sale_payments_date ON sale_payments(created_at);
`
