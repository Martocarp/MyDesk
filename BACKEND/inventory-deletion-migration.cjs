// Las restricciones UNIQUE originales son parte de las tablas. Se copia solo
// ese árbol de referencias, con las claves foráneas habilitadas en cada paso.
module.exports = `
  CREATE TABLE inventory_categories_v11 (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    name_key TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    deleted_at TEXT CHECK (deleted_at IS NULL OR active = 0)
  ) STRICT;

  CREATE TABLE inventory_products_v11 (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES inventory_categories_v11(id),
    measure_id INTEGER NOT NULL REFERENCES inventory_measures(id),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK (length(description) <= 1000),
    brand TEXT NOT NULL CHECK (length(brand) <= 80),
    attribute_one TEXT NOT NULL CHECK (length(attribute_one) <= 40),
    attribute_two TEXT NOT NULL CHECK (length(attribute_two) <= 40),
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    variant_defaults TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(variant_defaults)),
    deleted_at TEXT CHECK (deleted_at IS NULL OR active = 0),
    CHECK (attribute_one <> '' OR attribute_two = '')
  ) STRICT;

  CREATE TABLE inventory_items_v11 (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES inventory_products_v11(id),
    value_one TEXT NOT NULL,
    value_two TEXT NOT NULL,
    variant_key TEXT NOT NULL,
    sku TEXT NOT NULL CHECK (length(sku) BETWEEN 1 AND 64),
    sku_key TEXT NOT NULL,
    barcode TEXT UNIQUE CHECK (length(barcode) BETWEEN 1 AND 64),
    cost_cents INTEGER NOT NULL CHECK (cost_cents BETWEEN 0 AND 999999999999),
    price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 999999999999),
    stock_units INTEGER NOT NULL CHECK (stock_units BETWEEN 0 AND 9999999999999),
    minimum_units INTEGER NOT NULL CHECK (minimum_units BETWEEN 0 AND 9999999999999),
    cost_updated_at TEXT,
    active INTEGER NOT NULL CHECK (active IN (0, 1)),
    name TEXT CHECK (length(name) BETWEEN 1 AND 120),
    brand TEXT CHECK (length(brand) <= 80),
    category_id INTEGER REFERENCES inventory_categories_v11(id),
    measure_id INTEGER REFERENCES inventory_measures(id),
    retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1) AND (retired = 0 OR active = 0)),
    format_id INTEGER REFERENCES inventory_formats(id),
    format_reference INTEGER CHECK (format_reference IS NULL OR (format_reference BETWEEN 1 AND 9999999999999 AND format_id IS NOT NULL)),
    deleted_at TEXT CHECK (deleted_at IS NULL OR active = 0),
    UNIQUE (product_id, variant_key)
  ) STRICT;

  CREATE TABLE inventory_movements_v11 (
    id INTEGER PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES inventory_items_v11(id),
    kind TEXT NOT NULL CHECK (kind IN ('initial', 'adjustment', 'restock', 'sale')),
    stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
    stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
    cost_before INTEGER NOT NULL CHECK (cost_before >= 0),
    cost_after INTEGER NOT NULL CHECK (cost_after >= 0),
    acquisition_cost INTEGER CHECK (acquisition_cost >= 0),
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 250),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    operation_key TEXT
  ) STRICT;

  CREATE TABLE sale_lines_v11 (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    item_id INTEGER NOT NULL REFERENCES inventory_items_v11(id),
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

  INSERT INTO inventory_categories_v11 SELECT *, NULL FROM inventory_categories;
  INSERT INTO inventory_products_v11 SELECT *, NULL FROM inventory_products;
  INSERT INTO inventory_items_v11 SELECT *, NULL FROM inventory_items;
  INSERT INTO inventory_movements_v11 SELECT * FROM inventory_movements;
  INSERT INTO sale_lines_v11 SELECT * FROM sale_lines;

  DROP TABLE sale_lines;
  DROP TABLE inventory_movements;
  DROP TABLE inventory_items;
  DROP TABLE inventory_products;
  DROP TABLE inventory_categories;

  ALTER TABLE inventory_categories_v11 RENAME TO inventory_categories;
  ALTER TABLE inventory_products_v11 RENAME TO inventory_products;
  ALTER TABLE inventory_items_v11 RENAME TO inventory_items;
  ALTER TABLE inventory_movements_v11 RENAME TO inventory_movements;
  ALTER TABLE sale_lines_v11 RENAME TO sale_lines;

  CREATE UNIQUE INDEX inventory_category_name_available ON inventory_categories(name_key) WHERE deleted_at IS NULL;
  CREATE UNIQUE INDEX inventory_item_sku_available ON inventory_items(sku_key) WHERE deleted_at IS NULL;
  CREATE INDEX inventory_products_category ON inventory_products(category_id);
  CREATE INDEX inventory_items_category ON inventory_items(category_id) WHERE category_id IS NOT NULL;
  CREATE INDEX inventory_movements_item ON inventory_movements(item_id, id);
  CREATE UNIQUE INDEX inventory_movement_operation ON inventory_movements(operation_key) WHERE operation_key IS NOT NULL;
  CREATE INDEX sale_lines_inventory_item ON sale_lines(item_id);
`
