module.exports = `
  CREATE TABLE suppliers (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT NOT NULL,
    tax_id TEXT NOT NULL, note TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    deleted_at TEXT, revision INTEGER NOT NULL DEFAULT 1
  ) STRICT;

  CREATE TABLE purchase_orders (
    id INTEGER PRIMARY KEY, supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    supplier_snapshot TEXT NOT NULL CHECK (json_valid(supplier_snapshot)), note TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'partial', 'received', 'canceled')),
    total_cents INTEGER NOT NULL CHECK (total_cents >= 0), revision INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX purchase_orders_supplier ON purchase_orders(supplier_id, id);
  CREATE INDEX purchase_orders_created ON purchase_orders(created_at, id);

  CREATE TABLE purchase_lines (
    order_id INTEGER NOT NULL REFERENCES purchase_orders(id), item_id INTEGER NOT NULL REFERENCES inventory_items(id),
    name TEXT NOT NULL, brand TEXT NOT NULL, sku TEXT NOT NULL, fractional INTEGER NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0), unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    received INTEGER NOT NULL DEFAULT 0 CHECK (received >= 0), canceled INTEGER NOT NULL DEFAULT 0 CHECK (canceled >= 0),
    PRIMARY KEY (order_id, item_id), CHECK (received + canceled <= quantity)
  ) STRICT;

  CREATE TABLE purchase_receipts (
    id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
    shipping INTEGER NOT NULL CHECK (shipping >= 0), lines TEXT NOT NULL CHECK (json_valid(lines)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (order_id, id)
  ) STRICT;

  CREATE TABLE purchase_payments (
    movement_id INTEGER PRIMARY KEY REFERENCES cash_movements(id), order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
    receipt_id INTEGER, FOREIGN KEY (order_id, receipt_id) REFERENCES purchase_receipts(order_id, id)
  ) STRICT;
  CREATE INDEX purchase_payments_order ON purchase_payments(order_id, receipt_id);

  CREATE TABLE purchase_events (
    operation_key TEXT PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
    kind TEXT NOT NULL, detail TEXT NOT NULL CHECK (json_valid(detail)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX purchase_events_order ON purchase_events(order_id);
`
