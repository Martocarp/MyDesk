const assert = require('node:assert/strict')
const { mkdtempSync, mkdirSync, readdirSync, unlinkSync, rmdirSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { test } = require('node:test')
const { openDatabase, schemaVersion } = require('../database/database.cjs')
const { stageRestore, applyRestore, autoBackup, setBackupDirectory, validateSnapshot, writeManualBackup } = require('../services/backups.cjs')

test('respaldo manual y diario preservan BLOB y restauran solo tras guardar la recuperación', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'mydesk-backup-test-'))
  const profile = join(base, 'profile')
  const external = join(base, 'external')
  const repository = join(base, 'repository')
  for (const directory of [profile, external, repository]) mkdirSync(directory)
  t.after(() => {
    for (const directory of [profile, external, repository]) {
      for (const filename of readdirSync(directory)) unlinkSync(join(directory, filename))
      rmdirSync(directory)
    }
    rmdirSync(base)
  })

  const current = join(profile, 'mydesk.sqlite')
  const snapshot = join(external, 'manual.sqlite')
  const logo = Buffer.from('blob para la prueba')
  const db = openDatabase(current)
  try {
    db.prepare(`INSERT INTO business (id, name, category, theme, logo_png, password_salt, password_hash)
      VALUES (1, 'Antes', 'Rubro', 'red', ?, zeroblob(16), zeroblob(64))`).run(logo)
    db.exec(`UPDATE business SET recovery_hash = zeroblob(64), recovery_salt = zeroblob(16),
      recovery_pending = 0 WHERE id = 1`)
    assert.throws(() => setBackupDirectory(profile, repository, profile), /externa/)
    setBackupDirectory(profile, repository, external)
    writeManualBackup(db, profile, repository, snapshot)
    const date = new Date(2026, 11, 1)
    autoBackup(db, profile, date)
    autoBackup(db, profile, date)
    assert.equal(readdirSync(external).length, 2)
    validateSnapshot(snapshot)
    const broken = join(external, 'broken.sqlite')
    writeFileSync(broken, 'archivo inválido')
    assert.throws(() => stageRestore(profile, broken))
    db.prepare("UPDATE business SET name = 'Después'").run()
    stageRestore(profile, snapshot)
    assert.equal(db.prepare('SELECT name FROM business').get().name, 'Después')
  } finally {
    db.close()
  }
  applyRestore(current)
  const recovery = readdirSync(profile).find(filename => filename.startsWith('MyDesk-recuperacion-'))
  assert.ok(recovery)
  const restored = openDatabase(current)
  const previous = openDatabase(join(profile, recovery))
  try {
    const row = restored.prepare('SELECT name, logo_png AS logo, recovery_hash, recovery_salt, recovery_pending FROM business').get()
    assert.equal(row.name, 'Antes')
    assert.deepEqual(Buffer.from(row.logo), logo)
    assert.deepEqual([row.recovery_hash, row.recovery_salt, row.recovery_pending], [null, null, 1])
    assert.equal(previous.prepare('SELECT name FROM business').get().name, 'Después')
  } finally {
    restored.close()
    previous.close()
  }
})

test('migra un respaldo v2 sin modificar el archivo original y conserva stock y ajustes', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'mydesk-backup-v2-'))
  t.after(() => {
    for (const file of readdirSync(base)) unlinkSync(join(base, file))
    rmdirSync(base)
  })
  const source = join(base, 'legacy.sqlite')
  const target = join(base, 'mydesk.sqlite')
  const legacy = openDatabase(source, 2)
  try {
    legacy.exec(`
      INSERT INTO business VALUES (1, 'Comercio temporal', 'Rubro', 'blue', NULL, zeroblob(16), zeroblob(64));
      INSERT INTO inventory_categories VALUES (1, 'Temporal', 'temporal');
      INSERT INTO inventory_products VALUES (1, 1, 'Prueba', '', 'SKU', 'sku', '00123', 4500, 8000, 2250, 1000, 2);
      INSERT INTO inventory_corrections (product_id, previous_cost_cents, cost_cents, previous_stock_units, stock_units, reason)
      VALUES (1, 4000, 4500, 4000, 2250, 'Recuento');
    `)
  } finally {
    legacy.close()
  }
  stageRestore(base, source)
  applyRestore(target)
  const original = openDatabase(source, 2)
  const restored = openDatabase(target)
  try {
    assert.equal(original.prepare('PRAGMA user_version').get().user_version, 2)
    assert.equal(restored.prepare('PRAGMA user_version').get().user_version, schemaVersion)
    const item = restored.prepare('SELECT barcode, stock_units AS stock, cost_cents AS cost FROM inventory_items').get()
    assert.deepEqual([item.barcode, item.stock, item.cost], ['00123', 2250, 4500])
    assert.equal(restored.prepare('SELECT reason FROM inventory_movements').get().reason, 'Recuento')
    assert.equal(restored.prepare('SELECT preferred_payment FROM business').get().preferred_payment, 'cash')
  } finally {
    original.close()
    restored.close()
  }
})
