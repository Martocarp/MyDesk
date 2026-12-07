const { text } = require('../utils/i18n.cjs')
const { hashSecret, matchesSecret, issueRecoveryCode } = require('./access-hash.cjs')

const resetAttempts = 'recovery_failures = 0, recovery_retry_after = 0'
const failure = (message) => ({ ok: false, message })
const waitMessage = text('access_recovery.too_many_attempts_wait_a_few_minutes_before_trying_again')
const invalidGrant = text('access_recovery.verify_the_code_again_to_continue')
const duration = 5 * 60 * 1000

function createRecovery(database, now = Date.now) {
  const read = database.prepare(`
    SELECT recovery_hash, recovery_salt, recovery_pending, recovery_failures, recovery_retry_after
    FROM business WHERE id = 1
  `)
  const recordFailure = database.prepare(`
    UPDATE business SET
      recovery_retry_after = CASE WHEN recovery_failures >= 4 THEN ? ELSE 0 END,
      recovery_failures = CASE WHEN recovery_failures >= 4 THEN 0 ELSE recovery_failures + 1 END
    WHERE id = 1 AND recovery_hash = ?
    RETURNING recovery_retry_after
  `)
  const enroll = database.prepare(`
    UPDATE business SET recovery_salt = ?, recovery_hash = ?, recovery_pending = 1, ${resetAttempts}
    WHERE id = 1 AND password_hash = ? AND recovery_pending = 1
      AND recovery_hash IS ?
  `)
  const rotate = database.prepare(`
    UPDATE business SET password_salt = ?, password_hash = ?, recovery_salt = ?, recovery_hash = ?,
      recovery_pending = 1, ${resetAttempts}
    WHERE id = 1 AND recovery_hash = ? AND password_hash = ?
  `)
  const acknowledge = database.prepare(`
    UPDATE business SET recovery_pending = 0
    WHERE id = 1 AND recovery_hash = ? AND recovery_pending = 1
  `)
  const credentials = database.prepare('SELECT password_hash FROM business WHERE id = 1')
  let grant = null

  async function verify(code, current) {
    grant = null
    const saved = read.get()
    if (saved?.recovery_retry_after > now()) return failure(waitMessage)
    if (typeof code !== 'string' || code.length !== 8 || !/^[A-Za-z0-9]{8}$/.test(code)) {
      return failure(text('access_recovery.enter_the_8_alphanumeric_characters_of_the_code'))
    }
    if (!saved?.recovery_hash) return failure(text('access_recovery.the_code_is_incorrect_or_this_business_does_not_have_one_configured_yet'))
    const passwordHash = credentials.get().password_hash
    const valid = await matchesSecret(code, saved.recovery_salt, saved.recovery_hash)
    if (!valid) {
      const result = recordFailure.get(now() + duration, saved.recovery_hash)
      return failure(result?.recovery_retry_after ? waitMessage : text('access_recovery.incorrect_recovery_code'))
    }
    if (!current()) return failure(invalidGrant)
    grant = { code, passwordHash, hash: saved.recovery_hash, expires: now() + duration }
    return { ok: true }
  }

  async function reset(password, current) {
    const pending = grant
    if (!pending || pending.expires <= now()) {
      grant = null
      return failure(invalidGrant)
    }

    const nextPassword = await hashSecret(password)
    const nextCode = await issueRecoveryCode(pending.code)
    if (!current() || grant !== pending || pending.expires <= now()) {
      grant = null
      return failure(invalidGrant)
    }
    grant = null
    const { changes } = rotate.run(nextPassword.salt, nextPassword.hash, nextCode.salt, nextCode.hash, pending.hash, pending.passwordHash)
    return changes ? { ok: true, nextCode } : failure(invalidGrant)
  }

  async function enrollIfPending(passwordHash, current) {
    const saved = read.get()
    if (!saved?.recovery_pending) return { ok: true }
    const nextCode = await issueRecoveryCode()
    if (!current()) return failure(text('access.sign_in_again_to_continue'))
    const { changes } = enroll.run(nextCode.salt, nextCode.hash, passwordHash, saved.recovery_hash)
    return changes ? { ok: true, nextCode } : failure(text('access.sign_in_again_to_continue'))
  }

  return {
    verify, reset, enrollIfPending,
    cancel: () => { grant = null },
    acknowledge: (hash) => Boolean(acknowledge.run(hash).changes),
  }
}

module.exports = { createRecovery }
