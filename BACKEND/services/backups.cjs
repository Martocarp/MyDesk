const { text } = require('../utils/i18n.cjs')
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
    text('backups.choose_a_folder_outside_the_mydesk_profile_and_project'))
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
      text('backups.the_backup_belongs_to_a_different_mydesk_schema_version'))
    expected = openDatabase(':memory:', version)
    validate(JSON.stringify(actual.prepare(fingerprint).all()) === JSON.stringify(expected.prepare(fingerprint).all()),
      text('backups.the_backup_does_not_have_the_expected_mydesk_schema'))
    validate(actual.prepare('PRAGMA quick_check').all().every(row => row.quick_check === 'ok') &&
      !actual.prepare('PRAGMA foreign_key_check').get(), text('backups.the_backup_contains_inconsistent_data'))
    validate(actual.prepare('SELECT 1 FROM business WHERE id = 1').get(), text('backups.the_backup_does_not_contain_a_configured_business'))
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
  validate(!existsSync(candidate), text('backups.a_restore_is_already_pending_restart_mydesk_to_apply_it'))
  validate(!existsSync(source + '-wal') && !existsSync(source + '-journal'), text('backups.choose_a_backup_created_in_mydesk'))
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
    text('backups.save_the_backup_outside_the_profile_and_project_folders'))
  const target = join(directory, basename(filename))
  validate(!existsSync(target), text('backups.choose_a_new_filename_for_the_backup'))
  snapshot(database, target)
}

module.exports = { settings, setBackupDirectory, autoBackup, stageRestore, applyRestore, writeManualBackup, validateSnapshot }
