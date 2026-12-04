module.exports = `
  ALTER TABLE inventory_categories ADD COLUMN is_combo_category INTEGER NOT NULL DEFAULT 0 CHECK (is_combo_category IN (0, 1));
  CREATE UNIQUE INDEX inventory_combo_category ON inventory_categories(is_combo_category) WHERE is_combo_category = 1;
  ALTER TABLE inventory_products ADD COLUMN is_combo INTEGER NOT NULL DEFAULT 0 CHECK (is_combo IN (0, 1));

  CREATE TABLE inventory_combos (
    item_id INTEGER PRIMARY KEY REFERENCES inventory_items(id),
    discount_mode TEXT NOT NULL CHECK (discount_mode IN ('percent', 'fixed')),
    discount_value INTEGER NOT NULL CHECK (discount_value BETWEEN 0 AND 999999999999),
    discount_cents INTEGER NOT NULL CHECK (discount_cents BETWEEN 0 AND 999999999999)
  ) STRICT;

  CREATE TABLE inventory_combo_components (
    combo_item_id INTEGER NOT NULL REFERENCES inventory_combos(item_id),
    item_id INTEGER NOT NULL REFERENCES inventory_items(id),
    quantity_units INTEGER NOT NULL CHECK (quantity_units BETWEEN 1 AND 9999999999999),
    PRIMARY KEY (combo_item_id, item_id),
    CHECK (combo_item_id <> item_id)
  ) STRICT;

  ALTER TABLE sale_lines ADD COLUMN combo_snapshot TEXT CHECK (combo_snapshot IS NULL OR json_valid(combo_snapshot));
`
