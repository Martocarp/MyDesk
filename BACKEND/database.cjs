const { mkdirSync } = require('node:fs')
const { dirname } = require('node:path')
const { DatabaseSync } = require('node:sqlite')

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
]

function openDatabase(filename) {
  mkdirSync(dirname(filename), { recursive: true })
  const database = new DatabaseSync(filename, { timeout: 3000 })

  try {
    database.exec('BEGIN IMMEDIATE')
    const { user_version: version } = database.prepare('PRAGMA user_version').get()
    if (version > migrations.length) {
      throw new Error('La base de datos requiere una versión más reciente de MyDesk.')
    }

    for (let index = version; index < migrations.length; index += 1) {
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

module.exports = { openDatabase }
