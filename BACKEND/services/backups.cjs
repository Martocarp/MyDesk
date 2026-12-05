const { copyFileSync, existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { basename, dirname, isAbsolute, join, relative, sep } = require('node:path')
const { randomUUID } = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { openDatabase, schemaVersion } = require('../database/database.cjs')
const { validate } = require('../validators/validation.cjs')
const { reconcileSnapshot } = require('./backup-reconciliation.cjs')

const pendingName = 'mydesk-restauracion.sqlite'
const configurationName = 'backup-settings.json'
const fingerprint = "SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type, name"
const dayName = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0')].join('-')

function inside(base, location) {
  const subpath = relative(base, location)
  return subpath !== '..' && !subpath.startsWith('..' + sep) && !isAbsolute(subpath)
}

function snapshot(database, filename) {
  database.prepare('VACUUM INTO ?').run(filename)
}

function settings(profile) {
  const file = join(profile, configurationName)
  if (!existsSync(file)) return { directory: null }
  return { directory: JSON.parse(readFileSync(file, 'utf8')).directory ?? null }
}

function setBackupDirectory(profile, repository, directory) {
  const canonical = realpathSync(directory)
  validate(!inside(realpathSync(profile), canonical) && !inside(realpathSync(repository), canonical),
    'Elegí una carpeta externa al perfil de MyDesk y al proyecto.')
  const file = join(profile, configurationName)
  const temporary = file + '.' + randomUUID()
  try {
    writeFileSync(temporary, JSON.stringify({ directory: canonical }), { flag: 'wx' })
    renameSync(temporary, file)
  } finally {
    rmSync(temporary, { force: true })
  }
  return { directory: canonical }
}

function autoBackup(database, profile, date = new Date()) {
  const { directory } = settings(profile)
  if (!directory || !database.prepare('SELECT 1 FROM business WHERE id = 1').get()) return
  const filename = join(directory, 'MyDesk-' + dayName(date) + '.sqlite')
  if (existsSync(filename)) return
  const temporary = filename + '.' + randomUUID()
  try {
    snapshot(database, temporary)
    renameSync(temporary, filename)
  } finally {
    rmSync(temporary, { force: true })
  }
}

function validateSnapshot(filename) {
  let actual
  let expected
  try {
    actual = new DatabaseSync(filename, { readOnly: true, enableForeignKeyConstraints: true })
    actual.exec('PRAGMA trusted_schema = OFF')
    const version = actual.prepare('PRAGMA user_version').get().user_version
    validate(version >= 1 && version <= schemaVersion,
      'El respaldo corresponde a otra versión del esquema de MyDesk.')
    expected = openDatabase(':memory:', version)
    validate(JSON.stringify(actual.prepare(fingerprint).all()) === JSON.stringify(expected.prepare(fingerprint).all()),
      'El respaldo no tiene el esquema esperado de MyDesk.')
    validate(actual.prepare('PRAGMA quick_check').all().every(row => row.quick_check === 'ok') &&
      !actual.prepare('PRAGMA foreign_key_check').get(), 'El respaldo tiene datos inconsistentes.')
    validate(actual.prepare('SELECT 1 FROM business WHERE id = 1').get(), 'El respaldo no contiene un comercio configurado.')
    reconcileSnapshot(actual, version)
  } finally {
    actual?.close()
    expected?.close()
  }
}

function prepareRestore(candidate) {
  validateSnapshot(candidate)
  openDatabase(candidate).close()
  validateSnapshot(candidate)
}

function stageRestore(profile, source) {
  const candidate = join(profile, pendingName)
  validate(!existsSync(candidate), 'Ya hay una restauración pendiente. Reiniciá MyDesk para aplicarla.')
  validate(!existsSync(source + '-wal') && !existsSync(source + '-journal'), 'Elegí un respaldo creado desde MyDesk.')
  const staging = candidate + '.' + randomUUID()
  try {
    copyFileSync(source, staging)
    prepareRestore(staging)
    renameSync(staging, candidate)
  } finally {
    rmSync(staging, { force: true })
  }
}

function applyRestore(filename) {
  const profile = dirname(filename)
  const candidate = join(profile, pendingName)
  if (!existsSync(candidate)) return
  try {
    prepareRestore(candidate)
    const restored = openDatabase(candidate)
    try {
      restored.exec(`UPDATE business SET recovery_hash = NULL, recovery_salt = NULL,
        recovery_pending = 1, recovery_failures = 0, recovery_retry_after = 0`)
    } finally {
      restored.close()
    }
    const recoveryName = 'MyDesk-recuperacion-' + dayName(new Date()) + '-' + randomUUID() + '.sqlite'
    if (existsSync(filename)) {
      const current = new DatabaseSync(filename, { readOnly: true })
      try { snapshot(current, join(profile, recoveryName)) } finally { current.close() }
    }
    renameSync(candidate, filename)
  } catch (error) {
    renameSync(candidate, join(profile, 'MyDesk-restauracion-rechazada-' + randomUUID() + '.sqlite'))
    throw error
  }
}

function writeManualBackup(database, profile, repository, filename) {
  const directory = realpathSync(dirname(filename))
  validate(!inside(realpathSync(profile), directory) && !inside(realpathSync(repository), directory),
    'Guardá el respaldo en una carpeta externa al perfil y al proyecto.')
  const target = join(directory, basename(filename))
  validate(!existsSync(target), 'Elegí un nombre de archivo nuevo para el respaldo.')
  snapshot(database, target)
}

module.exports = { settings, setBackupDirectory, autoBackup, stageRestore, applyRestore, writeManualBackup, validateSnapshot }
