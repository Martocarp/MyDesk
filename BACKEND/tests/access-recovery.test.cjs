const assert = require('node:assert/strict')
const test = require('node:test')
const { openDatabase } = require('../database/database.cjs')
const { hashSecret, matchesSecret } = require('../security/access-hash.cjs')
const { createRecovery } = require('../security/access-recovery.cjs')

async function fixture(t) {
  const db = openDatabase(':memory:')
  t.after(() => db.close())
  const previous = await hashSecret('Clave anterior')
  db.prepare(`INSERT INTO business (id, name, category, theme, password_salt, password_hash)
    VALUES (1, 'Temporal', 'Prueba', 'blue', ?, ?)`).run(previous.salt, previous.hash)
  const recovery = createRecovery(db)
  const current = () => true
  const { nextCode } = await recovery.enrollIfPending(previous.hash, current)
  assert.match(nextCode.code, /^[A-Za-z0-9]{8}$/)
  assert.equal(recovery.acknowledge(nextCode.hash), true)
  assert.equal((await recovery.enrollIfPending(previous.hash, current)).nextCode, undefined)
  return { db, recovery, current, code: nextCode.code }
}

test('rota contraseña y código en una sola escritura y rechaza el código anterior', async (t) => {
  const { db, recovery, current, code } = await fixture(t)
  assert.equal((await recovery.reset('Clave nueva', current)).ok, false)
  assert.equal((await recovery.verify(code, current)).ok, true)
  const { nextCode } = await recovery.reset('Clave nueva', current)
  assert.equal(nextCode.code === code, false)
  const saved = db.prepare('SELECT * FROM business').get()
  assert.equal(saved.recovery_hash.length, 64)
  assert.equal(saved.recovery_salt.length, 16)
  assert.equal(await matchesSecret('Clave nueva', saved.password_salt, saved.password_hash), true)
  assert.equal(await matchesSecret('Clave anterior', saved.password_salt, saved.password_hash), false)
  assert.equal(await matchesSecret(nextCode.code, saved.recovery_salt, saved.recovery_hash), true)
  assert.equal(recovery.acknowledge(nextCode.hash), true)
  assert.match((await recovery.verify(code, current)).message, /incorrecto/)
  assert.equal((await recovery.verify(nextCode.code, current)).ok, true)
})

test('limita intentos persistidos y descarta verificaciones vencidas o canceladas', async (t) => {
  const { db, current, code } = await fixture(t)
  let time = 100
  const now = () => time
  let recovery = createRecovery(db, now)
  const incorrect = code[0] === 'A' ? 'B' + code.slice(1) : 'A' + code.slice(1)
  // Un intento ya iniciado cuenta aunque se recargue la pantalla durante scrypt.
  assert.match((await recovery.verify(incorrect, () => false)).message, /incorrecto/)
  assert.equal(db.prepare('SELECT recovery_failures FROM business').get().recovery_failures, 1)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.match((await recovery.verify(incorrect, current)).message, /incorrecto/)
  }
  assert.match((await recovery.verify(incorrect, current)).message, /Demasiados/)
  recovery = createRecovery(db, now)
  assert.match((await recovery.verify(code, current)).message, /Demasiados/)
  time += 5 * 60 * 1000
  assert.match((await recovery.verify(code, () => false)).message, /Volvé a verificar/)
  assert.equal((await recovery.reset('Clave nueva', current)).ok, false)
  assert.equal((await recovery.verify(code, current)).ok, true)
  recovery.cancel()
  assert.equal((await recovery.reset('Clave nueva', current)).ok, false)
  assert.equal((await recovery.verify(code, current)).ok, true)
  time += 5 * 60 * 1000
  assert.equal((await recovery.reset('Clave nueva', current)).ok, false)
  assert.equal((await recovery.verify(code, current)).ok, true)
  assert.equal((await recovery.reset('Clave nueva', () => false)).ok, false)
  assert.equal((await recovery.verify(code, current)).ok, true)
})
