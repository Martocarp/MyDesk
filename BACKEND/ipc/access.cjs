const { nativeText, text, handleIpc } = require('../utils/i18n.cjs')
const { clipboard, nativeImage, shell } = require('electron')
const { createPaymentMethods } = require('../services/payment-methods.cjs')
const { hashSecret, matchesSecret, issueRecoveryCode } = require('../security/access-hash.cjs')
const { createRecovery } = require('../security/access-recovery.cjs')
const { readText, ValidationError } = require('../validators/validation.cjs')

const recoveryEmail = 'martogithub@gmail.com'
const recoverySubject = 'RECUPERACION DE CONTRASEÑA MyDESK'
const recoveryBody = () => [
  nativeText('access.hello_i_need_help_recovering_access_to_mydesk'), '',
  nativeText('access.business_name'), nativeText('access.mydesk_version'), nativeText('access.problem_description'), '',
  nativeText('access.i_forgot_my_password_and_do_not_have_my_recovery_code'), '',
  nativeText('access.i_would_appreciate_instructions_on_how_to_proceed'), '', nativeText('access.thank_you'),
].join('\r\n')
const recoveryMailto = () => `mailto:${recoveryEmail}?subject=${encodeURIComponent(recoverySubject)}&body=${encodeURIComponent(recoveryBody())}`
const themes = new Set(['blue', 'red', 'green', 'violet'])
const logoLimit = 2 * 1024 * 1024
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const jpegSignature = Buffer.from([255, 216, 255])

const failure = (message, field) => ({ ok: false, message, field })
const validPassword = (value) => typeof value === 'string' && value.trim() && value.length >= 8 && value.length <= 128

function normalizeLogo(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > logoLimit) return null
  const buffer = Buffer.from(bytes)
  if (!buffer.subarray(0, 8).equals(pngSignature) &&
      !buffer.subarray(0, 3).equals(jpegSignature)) return null

  const image = nativeImage.createFromBuffer(buffer)
  if (image.isEmpty()) return null
  const { width, height } = image.getSize()
  const largestSide = Math.max(width, height)
  if (largestSide > 4096) return null
  if (largestSide <= 512) return image.toPNG()

  return image.resize(width >= height ? { width: 512 } : { height: 512 }).toPNG()
}

const { createLoginAttempts } = require('../security/login-attempts.cjs')

function registerAccessIpc(ipc, database, assertTrustedSender) {
  const recovery = createRecovery(database)
  const paymentMethods = createPaymentMethods(database)
  const exists = database.prepare('SELECT 1 FROM business WHERE id = 1')
  const credentials = database.prepare('SELECT password_salt, password_hash FROM business WHERE id = 1')
  const profile = database.prepare(`
    SELECT name, category, theme, logo_png, COALESCE(preferred_payment_id, preferred_payment) AS preferredPayment FROM business WHERE id = 1
  `)
  const insert = database.prepare(`
    INSERT INTO business (id, name, category, theme, logo_png, password_salt, password_hash, recovery_salt, recovery_hash)
    VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
  `)
  const updateProfile = database.prepare(`
    UPDATE business SET name = ?, category = ?, theme = ?, preferred_payment = COALESCE(?, preferred_payment),
      preferred_payment_id = COALESCE(?, preferred_payment_id),
      logo_png = CASE WHEN ? THEN ? ELSE logo_png END WHERE id = 1
  `)
  const updatePassword = database.prepare(`
    UPDATE business SET password_salt = ?, password_hash = ?
    WHERE id = 1 AND password_salt = ? AND password_hash = ?
  `)
  let authenticated = false
  let documentVersion = 0
  let busy = false
  const loginAttempts = createLoginAttempts(database)
  let reveal = null

  function assertAuthenticated() {
    if (!authenticated) throw new Error(text('access.sign_in_to_mydesk_to_continue'))
  }

  function handle(channel, action) {
    handleIpc(ipc, channel, (event, ...args) => {
      assertTrustedSender(event)
      return action(...args)
    })
  }

  function handleProtected(channel, action) {
    handle(channel, (...args) => {
      assertAuthenticated()
      return action(...args)
    })
  }

  function readProfile() {
    const { logo_png: logo, ...details } = profile.get()
    if (!paymentMethods.find(details.preferredPayment)?.active) details.preferredPayment = 'cash'
    return { ...details, currency: 'ARS', logo: logo ? `data:image/png;base64,${Buffer.from(logo).toString('base64')}` : null }
  }

  function readProfileInput(input) {
    const { name, category, theme, logo } = input ?? {}
    let businessName, businessCategory
    try {
      businessName = readText(name, 'name', text('access.the_business_name'), 100)
      businessCategory = readText(category, 'category', text('access.the_business_type'), 100)
    } catch (error) {
      if (error instanceof ValidationError) return failure(error.message, error.field)
      throw error
    }
    if (!themes.has(theme)) return failure(text('access.choose_a_valid_primary_color'), 'theme')
    const logoPng = logo == null ? null : normalizeLogo(logo)
    if (logo != null && !logoPng) return failure(text('access.choose_a_valid_png_or_jpg_up_to_2_mb_and_4096_pixels_per_side'), 'logo')
    return { name: businessName, category: businessCategory, theme, logoPng, changeLogo: logo !== undefined }
  }

  async function runExclusive(action) {
    if (busy) return failure(text('access.a_request_is_already_in_progress_try_again'))
    busy = true
    const requestVersion = documentVersion

    try {
      return await action(() => requestVersion === documentVersion)
    } finally {
      busy = false
    }
  }

  function revealCode(nextCode, nextView) {
    reveal = { code: nextCode.code, hash: nextCode.hash, nextView }
    return { ok: true, recoveryCode: nextCode.code }
  }

  async function configure(input, current) {
    if (exists.get()) return { ...failure(text('access.the_business_is_already_configured_sign_in_with_your_password')), view: 'login' }
    const details = readProfileInput(input)
    if (details.ok === false) return details
    const { password, confirmation } = input
    if (!validPassword(password)) {
      return failure(text('access.use_a_password_between_8_and_128_characters'), 'password')
    }
    if (password !== confirmation) return failure(text('access.passwords_do_not_match'), 'confirmation')
    const { salt, hash } = await hashSecret(password)
    const nextCode = await issueRecoveryCode()
    if (!current()) return failure(text('access.reopen_settings_to_continue'))
    const { changes } = insert.run(details.name, details.category, details.theme, details.logoPng,
      salt, hash, nextCode.salt, nextCode.hash)
    if (!changes) return { ...failure(text('access.the_business_is_already_configured_sign_in_with_your_password')), view: 'login' }
    return revealCode(nextCode, 'home')
  }

  async function signIn(password, saved = credentials.get()) {
    if (loginAttempts.blocked()) return failure(text('access.too_many_attempts_wait_a_few_seconds_and_try_again'))
    if (!saved) return { ...failure(text('access.set_up_the_business_first')), view: 'setup' }
    if (typeof password !== 'string' || !password.length || password.length > 128) {
      return failure(text('access.enter_the_business_password'), 'password')
    }

    if (!await matchesSecret(password, saved.password_salt, saved.password_hash)) {
      loginAttempts.fail()
      return failure(text('access.incorrect_password'), 'password')
    }

    loginAttempts.clear()
    return { ok: true }
  }

  async function login(password, current) {
    recovery.cancel()
    const saved = credentials.get()
    const result = await signIn(password, saved)
    if (!result.ok) return result
    if (!current()) return failure(text('access.sign_in_again_to_continue'))
    const enrollment = await recovery.enrollIfPending(saved.password_hash, current)
    if (!enrollment.ok) return enrollment
    if (!current()) return failure(text('access.sign_in_again_to_continue'))
    if (enrollment.nextCode) return revealCode(enrollment.nextCode, 'home')
    authenticated = true
    return result
  }

  function saveProfile(input) {
    const details = readProfileInput(input)
    if (details.ok === false) return details
    const preferredPayment = paymentMethods.find(input.preferredPayment)
    if (input.preferredPayment != null && !preferredPayment?.active) {
      return failure(text('access.choose_a_valid_payment_method'), 'preferredPayment')
    }
    updateProfile.run(details.name, details.category, details.theme, preferredPayment?.ledgerMethod ?? null,
      preferredPayment?.id ?? null, Number(details.changeLogo), details.logoPng)
    return { ok: true, business: readProfile() }
  }

  async function changePassword(input) {
    const { currentPassword, password, confirmation } = input ?? {}
    if (!validPassword(password)) return failure(text('access.use_a_password_between_8_and_128_characters'), 'password')
    if (password !== confirmation) return failure(text('access.passwords_do_not_match'), 'confirmation')
    if (busy) return failure(text('access.a_request_is_already_in_progress_try_again'))
    busy = true
    const requestVersion = documentVersion
    try {
      const saved = credentials.get()
      const result = await signIn(currentPassword, saved)
      if (!result.ok) return { ...result, field: 'currentPassword' }
      const { salt, hash } = await hashSecret(password)
      if (requestVersion !== documentVersion) return failure(text('access.sign_in_again_to_continue'))
      const { changes } = updatePassword.run(salt, hash, saved.password_salt, saved.password_hash)
      if (!changes) return failure(text('access.the_password_has_changed_sign_in_again_to_continue'))
      return { ok: true }
    } finally {
      busy = false
    }
  }

  async function resetPassword(input, current) {
    const { password, confirmation } = input ?? {}
    if (!validPassword(password)) return failure(text('access.use_a_password_between_8_and_128_characters'), 'password')
    if (password !== confirmation) return failure(text('access.passwords_do_not_match'), 'confirmation')
    const result = await recovery.reset(password, current)
    if (!result.ok) return result
    loginAttempts.clear()
    return revealCode(result.nextCode, 'login')
  }

  handle('access:get-state', () => ({ view: authenticated ? 'home' : exists.get() ? 'login' : 'setup' }))
  handle('access:configure', (input) => runExclusive((current) => configure(input, current)))
  handle('access:sign-in', (password) => runExclusive((current) => login(password, current)))
  handle('access:verify-recovery', (code) => runExclusive((current) => {
    if (authenticated || reveal) return failure(text('access.return_to_the_sign_in_screen_to_recover_access'))
    return recovery.verify(code, current)
  }))
  handle('access:reset-password', (input) => runExclusive((current) => {
    if (authenticated || reveal) return failure(text('access.return_to_the_sign_in_screen_to_recover_access'))
    return resetPassword(input, current)
  }))
  handle('access:cancel-recovery', () => {
    if (busy) return failure(text('access.a_request_is_already_in_progress_try_again'))
    recovery.cancel()
    return { ok: true }
  })
  handle('access:acknowledge-recovery', () => {
    if (busy || !reveal || !recovery.acknowledge(reveal.hash)) {
      return failure(text('access.could_not_confirm_the_code_close_and_reopen_mydesk'))
    }
    authenticated = reveal.nextView === 'home'
    reveal = null
    return { ok: true }
  })
  handle('access:copy-recovery', () => {
    if (!reveal) return failure(text('access.the_code_is_no_longer_available_to_copy'))
    clipboard.writeText(reveal.code)
    return { ok: true }
  })
  handle('access:contact-recovery', async () => {
    try {
      await shell.openExternal(recoveryMailto())
      return { ok: true }
    } catch {
      return failure(text('access.could_not_open_email_copy_the_address_and_use_your_email_service'))
    }
  })
  handle('access:copy-support-email', () => {
    clipboard.writeText(recoveryEmail)
    return { ok: true }
  })
  handleProtected('business:get-profile', readProfile)
  handleProtected('business:save-profile', saveProfile)
  handleProtected('access:change-password', changePassword)
  handleProtected('access:sign-out', () => {
    revokeAccess()
    return { ok: true }
  })

  function revokeAccess() {
    authenticated = false
    reveal = null
    recovery.cancel()
    documentVersion += 1
  }

  const reauthenticate = password => {
    assertAuthenticated()
    return runExclusive(async current => {
      const result = await signIn(password)
      return current() ? result : failure(text('access.sign_in_again_to_continue'))
    })
  }
  return { assertAuthenticated, revokeAccess, reauthenticate, accessVersion: () => documentVersion }
}

module.exports = { registerAccessIpc }
