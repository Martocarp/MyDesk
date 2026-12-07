const { closeSync, fsyncSync, lstatSync, openSync, readdirSync, realpathSync, unlinkSync } = require('node:fs')
const { join } = require('node:path')
const { openDatabase } = require('../database/database.cjs')

const marker = 'business-reset.pending'
const databaseName = 'mydesk.sqlite'
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const sidecar = '(?:-wal|-shm|-journal)?'
const businessFiles = [
  /^mydesk\.sqlite(?:-wal|-shm|-journal)?$/i,
  new RegExp(`^mydesk-restauracion\\.sqlite(?:\\.${uuid})?${sidecar}$`, 'i'),
  new RegExp(`^MyDesk-(?:recuperacion-\\d{4}-\\d{2}-\\d{2}-|restauracion-rechazada-)${uuid}\\.sqlite${sidecar}$`, 'i'),
  new RegExp(`^backup-settings\\.json(?:\\.${uuid})?$`, 'i'),
]

function regularFile(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false })
  if (entry && !entry.isFile()) throw new Error('Unexpected business storage entry')
  return Boolean(entry)
}

function createBusinessReset(profile) {
  const directory = realpathSync(profile)
  const pending = join(directory, marker)
  const filename = join(directory, databaseName)
  const files = () => readdirSync(directory).filter(name => businessFiles.some(pattern => pattern.test(name)))
    .map(name => join(directory, name)).filter(regularFile)
  const pendingReset = () => regularFile(pending)

  function begin() {
    files()
    const handle = openSync(pending, 'wx', 0o600)
    try { fsyncSync(handle) } finally { closeSync(handle) }
  }

  function finish() {
    if (!pendingReset()) throw new Error('Missing business reset marker')
    for (const file of files()) unlinkSync(file)
    const database = openDatabase(filename)
    try {
      if (database.prepare('SELECT 1 FROM business').get() || database.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
        throw new Error('Could not verify the empty database')
      }
      unlinkSync(pending)
      return database
    } catch (error) {
      database.close()
      throw error
    }
  }

  return { filename, begin, finish, pendingReset }
}

module.exports = { createBusinessReset }
