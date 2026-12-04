module.exports = `
  ALTER TABLE inventory_categories ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1));
  CREATE TABLE inventory_measures (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(name) BETWEEN 1 AND 40),
    fractional INTEGER NOT NULL CHECK (fractional IN (0, 1))
  ) STRICT;
  INSERT INTO inventory_measures VALUES (1, 'Unidad', 0), (2, 'Cantidad fraccionada', 1);

  ALTER TABLE inventory_products RENAME TO legacy_inventory_products;
  ALTER TABLE inventory_corrections RENAME TO legacy_inventory_corrections;
  DROP INDEX inventory_products_category;
  CREATE TABLE inventory_products (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES inventory_categories(id),
    measure_id INTEGER NOT NULL REFERENCES inventory_measures(id),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK (length(description) <= 1000),
    brand TEXT NOT NULL CHECK (length(brand) <= 80),
    attribute_one TEXT NOT NULL CHECK (length(attribute_one) <= 40),
    attribute_two TEXT NOT NULL CHECK (length(attribute_two) <= 40),
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    CHECK (attribute_one <> '' OR attribute_two = '')
  ) STRICT;
  CREATE INDEX inventory_products_category ON inventory_products(category_id);

  CREATE TABLE inventory_items (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES inventory_products(id),
    value_one TEXT NOT NULL,
    value_two TEXT NOT NULL,
    variant_key TEXT NOT NULL,
    sku TEXT NOT NULL CHECK (length(sku) BETWEEN 1 AND 64),
    sku_key TEXT NOT NULL UNIQUE,
    barcode TEXT UNIQUE CHECK (length(barcode) BETWEEN 1 AND 64),
    cost_cents INTEGER NOT NULL CHECK (cost_cents BETWEEN 0 AND 999999999999),
    price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 999999999999),
    stock_units INTEGER NOT NULL CHECK (stock_units BETWEEN 0 AND 9999999999999),
    minimum_units INTEGER NOT NULL CHECK (minimum_units BETWEEN 0 AND 9999999999999),
    cost_updated_at TEXT,
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    UNIQUE (product_id, variant_key)
  ) STRICT;

  CREATE TABLE inventory_movements (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES inventory_items(id),
    kind TEXT NOT NULL CHECK (kind IN ('initial', 'adjustment', 'restock', 'sale')),
    stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
    stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
    cost_before INTEGER NOT NULL CHECK (cost_before >= 0),
    cost_after INTEGER NOT NULL CHECK (cost_after >= 0),
    acquisition_cost INTEGER CHECK (acquisition_cost >= 0),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 250),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX inventory_movements_item ON inventory_movements(item_id, id);

  INSERT INTO inventory_products (id, category_id, measure_id, name, description, brand, attribute_one, attribute_two, active, revision)
  SELECT id, category_id, 2, name, description, '', '', '', 1, revision FROM legacy_inventory_products;

  INSERT INTO inventory_items (id, product_id, value_one, value_two, variant_key, sku, sku_key, barcode,
    cost_cents, price_cents, stock_units, minimum_units, cost_updated_at, active)
  SELECT p.id, p.id, '', '', '["",""]', p.sku, p.sku_key, p.barcode, p.cost_cents, p.price_cents, p.stock_units,
    p.minimum_units, (
      SELECT MAX(c.recorded_at) FROM legacy_inventory_corrections c
      WHERE c.product_id = p.id AND c.cost_cents <> c.previous_cost_cents
    ), 1
  FROM legacy_inventory_products p;

  INSERT INTO inventory_movements (id, item_id, kind, stock_before, stock_after, cost_before, cost_after, reason, created_at)
  SELECT id, product_id, 'adjustment', previous_stock_units, stock_units, previous_cost_cents, cost_cents, reason, recorded_at
  FROM legacy_inventory_corrections;
  DROP TABLE legacy_inventory_corrections;
  DROP TABLE legacy_inventory_products;
`
