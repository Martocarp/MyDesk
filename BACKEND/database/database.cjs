const { text } = require('../utils/i18n.cjs')
const { mkdirSync } = require('node:fs')
const { dirname } = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const inventoryMigration = require('../migrations/inventory-migration.cjs')
const inventoryDeletionMigration = require('../migrations/inventory-deletion-migration.cjs')
const cashMigration = require('../migrations/cash-migration.cjs')
const salesMigration = require('../migrations/sales-migration.cjs')
const combosMigration = require('../migrations/combos-migration.cjs')
const purchasesMigration = require('../migrations/purchases-migration.cjs')

const migrations = [
  `CREATE TABLE business (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    category TEXT NOT NULL CHECK (length(category) BETWEEN 1 AND 100),
    theme TEXT NOT NULL CHECK (theme IN ('blue', 'red', 'green', 'violet')),
    logo_png BLOB,
    password_salt BLOB NOT NULL CHECK (length(password_salt) = 16),
    password_hash BLOB NOT NULL CHECK (length(password_hash) = 64)
  ) STRICT`,
  `CREATE TABLE inventory_categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
    name_key TEXT NOT NULL UNIQUE
  ) STRICT;

  CREATE TABLE inventory_products (
    id INTEGER PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES inventory_categories(id),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
    description TEXT NOT NULL CHECK (length(description) <= 1000),
    sku TEXT NOT NULL CHECK (length(sku) BETWEEN 1 AND 64),
    sku_key TEXT NOT NULL UNIQUE,
    barcode TEXT UNIQUE CHECK (length(barcode) BETWEEN 1 AND 64),
    cost_cents INTEGER NOT NULL CHECK (cost_cents BETWEEN 0 AND 999999999999),
    price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 999999999999),
    stock_units INTEGER NOT NULL CHECK (stock_units BETWEEN 0 AND 9999999999999),
    minimum_units INTEGER NOT NULL CHECK (minimum_units BETWEEN 0 AND 9999999999999),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0)
  ) STRICT;
  CREATE INDEX inventory_products_category ON inventory_products(category_id);

  CREATE TABLE inventory_corrections (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES inventory_products(id),
    previous_cost_cents INTEGER NOT NULL,
    cost_cents INTEGER NOT NULL,
    previous_stock_units INTEGER NOT NULL,
    stock_units INTEGER NOT NULL,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 250),
    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (previous_cost_cents <> cost_cents OR previous_stock_units <> stock_units)
  ) STRICT`,
  inventoryMigration,
  cashMigration,
  salesMigration,
  `ALTER TABLE inventory_movements ADD COLUMN operation_key TEXT;
  CREATE UNIQUE INDEX inventory_movement_operation ON inventory_movements(operation_key) WHERE operation_key IS NOT NULL`,
  `ALTER TABLE business ADD COLUMN preferred_payment TEXT NOT NULL DEFAULT 'cash'
    CHECK (preferred_payment IN ('cash', 'transfer', 'card'))`,
  `ALTER TABLE business ADD COLUMN recovery_salt BLOB CHECK (length(recovery_salt) = 16);
  ALTER TABLE business ADD COLUMN recovery_hash BLOB CHECK (
    (recovery_hash IS NULL AND recovery_salt IS NULL) OR
    (recovery_hash IS NOT NULL AND length(recovery_hash) = 64 AND recovery_salt IS NOT NULL)
  );
  ALTER TABLE business ADD COLUMN recovery_pending INTEGER NOT NULL DEFAULT 1 CHECK (recovery_pending IN (0, 1));
  ALTER TABLE business ADD COLUMN recovery_failures INTEGER NOT NULL DEFAULT 0 CHECK (recovery_failures BETWEEN 0 AND 4);
  ALTER TABLE business ADD COLUMN recovery_retry_after INTEGER NOT NULL DEFAULT 0 CHECK (recovery_retry_after >= 0)`,
  `ALTER TABLE inventory_products ADD COLUMN variant_defaults TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(variant_defaults));
  ALTER TABLE inventory_items ADD COLUMN name TEXT CHECK (length(name) BETWEEN 1 AND 120);
  ALTER TABLE inventory_items ADD COLUMN brand TEXT CHECK (length(brand) <= 80);
  ALTER TABLE inventory_items ADD COLUMN category_id INTEGER REFERENCES inventory_categories(id);
  ALTER TABLE inventory_items ADD COLUMN measure_id INTEGER REFERENCES inventory_measures(id);
  ALTER TABLE inventory_items ADD COLUMN retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1) AND (retired = 0 OR active = 0));
  CREATE INDEX inventory_items_category ON inventory_items(category_id) WHERE category_id IS NOT NULL;
  CREATE INDEX sale_lines_inventory_item ON sale_lines(item_id);
  CREATE TABLE inventory_ids (
    entity TEXT PRIMARY KEY,
    last_id INTEGER NOT NULL
  ) STRICT;
  INSERT INTO inventory_ids VALUES
    ('category', (SELECT COALESCE(MAX(id), 0) FROM inventory_categories)),
    ('product', (SELECT COALESCE(MAX(id), 0) FROM inventory_products)),
    ('item', (SELECT COALESCE(MAX(id), 0) FROM inventory_items))`,
  `CREATE TABLE inventory_formats (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
    name_key TEXT NOT NULL UNIQUE
  ) STRICT;
  INSERT INTO inventory_formats (name, name_key) VALUES ('UNITARIO', 'unitario');
  ALTER TABLE inventory_items ADD COLUMN format_id INTEGER REFERENCES inventory_formats(id);
  ALTER TABLE inventory_items ADD COLUMN format_reference INTEGER
    CHECK (format_reference IS NULL OR (format_reference BETWEEN 1 AND 9999999999999 AND format_id IS NOT NULL))`,
  inventoryDeletionMigration,
  `CREATE TABLE payment_methods (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    name_key TEXT NOT NULL,
    ledger_method TEXT NOT NULL CHECK (ledger_method IN ('cash', 'transfer', 'card')),
    rate INTEGER NOT NULL DEFAULT 0 CHECK (rate BETWEEN 0 AND 999999999999),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1) AND (deleted = 0 OR active = 0)),
    CHECK (id <> 'cash' OR (ledger_method = 'cash' AND active = 1 AND deleted = 0))
  ) STRICT;
  CREATE UNIQUE INDEX payment_methods_active_name ON payment_methods(name_key) WHERE active = 1;
  INSERT INTO payment_methods (id, name, name_key, ledger_method) VALUES
    ('cash', 'Efectivo', 'efectivo', 'cash'),
    ('transfer', 'Transferencia', 'transferencia', 'transfer'),
    ('card', 'Tarjeta', 'tarjeta', 'card');
  ALTER TABLE business ADD COLUMN preferred_payment_id TEXT REFERENCES payment_methods(id);
  ALTER TABLE cash_movements ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);
  ALTER TABLE cash_movements ADD COLUMN payment_method_name TEXT;
  ALTER TABLE sale_payments ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);
  ALTER TABLE sale_payments ADD COLUMN payment_method_name TEXT;
  ALTER TABLE sale_payments ADD COLUMN surcharge_rate INTEGER NOT NULL DEFAULT 0 CHECK (surcharge_rate >= 0);
  ALTER TABLE sale_payments ADD COLUMN surcharge_cents INTEGER NOT NULL DEFAULT 0
    CHECK (surcharge_cents >= 0 AND surcharge_cents < amount_cents)`,
  `CREATE TABLE business_capital (
    business_id INTEGER PRIMARY KEY REFERENCES business(id),
    cash_cents INTEGER NOT NULL CHECK (cash_cents BETWEEN 0 AND 999999999999),
    virtual_cents INTEGER NOT NULL CHECK (virtual_cents BETWEEN 0 AND 999999999999),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  ALTER TABLE sale_lines ADD COLUMN product_brand TEXT;
  CREATE TABLE sale_documents (
    id INTEGER PRIMARY KEY,
    sale_id INTEGER NOT NULL REFERENCES sales(id),
    operation_key TEXT NOT NULL,
    position INTEGER NOT NULL,
    name TEXT NOT NULL,
    bytes BLOB NOT NULL CHECK (length(bytes) BETWEEN 1 AND 5242880),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (operation_key, position)
  ) STRICT;
  CREATE INDEX sale_documents_sale ON sale_documents(sale_id);
  CREATE INDEX cash_movements_date ON cash_movements(created_at);
  CREATE INDEX cash_sessions_open_date ON cash_sessions(opened_at);
  CREATE INDEX cash_sessions_close_date ON cash_sessions(closed_at)`,
  `ALTER TABLE business ADD COLUMN cash_initialized INTEGER NOT NULL DEFAULT 0 CHECK (cash_initialized IN (0, 1));
  UPDATE business SET cash_initialized = 1
    WHERE EXISTS (SELECT 1 FROM business_capital WHERE business_id = business.id)
      OR EXISTS (SELECT 1 FROM cash_sessions)
      OR EXISTS (SELECT 1 FROM cash_movements)
      OR EXISTS (SELECT 1 FROM sales)`,
  combosMigration,
  purchasesMigration,
  require('../migrations/audit-integrity-migration.cjs'),
]

function transaction(database, action, writable = true) {
  database.exec(writable ? 'BEGIN IMMEDIATE' : 'BEGIN')
  try {
    const result = action()
    database.exec('COMMIT')
    return result
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK')
    throw error
  }
}

function openDatabase(filename, targetVersion = migrations.length) {
  if (!Number.isInteger(targetVersion) || targetVersion < 1 || targetVersion > migrations.length) {
    throw new Error(text('database.unsupported_mydesk_sqlite_version'))
  }
  mkdirSync(dirname(filename), { recursive: true })
  const database = new DatabaseSync(filename, { timeout: 3000, enableForeignKeyConstraints: true })

  try {
    database.exec('PRAGMA trusted_schema = OFF')
    database.exec('BEGIN IMMEDIATE')
    const { user_version: version } = database.prepare('PRAGMA user_version').get()
    if (version > targetVersion) {
      throw new Error(text('database.the_database_requires_a_newer_version_of_mydesk'))
    }

    for (let index = version; index < targetVersion; index += 1) {
      database.exec(migrations[index])
      database.exec(`PRAGMA user_version = ${index + 1}`)
    }
    database.exec('COMMIT')
    return database
  } catch (error) {
    database.close()
    throw error
  }
}

module.exports = { openDatabase, transaction, schemaVersion: migrations.length }
