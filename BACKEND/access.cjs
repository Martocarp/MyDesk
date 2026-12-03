const { clipboard, ipcMain, nativeImage, shell } = require('electron')
const { createPaymentMethods } = require('./payment-methods.cjs')
const { hashSecret, matchesSecret, issueRecoveryCode } = require('./access-hash.cjs')
const { createRecovery } = require('./access-recovery.cjs')

const recoveryEmail = 'martogithub@gmail.com'
const recoverySubject = 'RECUPERACION DE CONTRASEÑA MyDESK'
const recoveryBody = [
  'Hola, necesito asistencia para recuperar el acceso a MyDesk.', '',
  'Nombre del negocio:', 'Versión de MyDesk:', 'Descripción del problema:', '',
  'Olvidé mi contraseña y no tengo disponible el código de recuperación.', '',
  'Agradecería indicaciones para continuar.', '', 'Gracias.',
].join('\r\n')
const recoveryMailto = `mailto:${recoveryEmail}?subject=${encodeURIComponent(recoverySubject)}&body=${encodeURIComponent(recoveryBody)}`
const themes = new Set(['blue', 'red', 'green', 'violet'])
const logoLimit = 2 * 1024 * 1024
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const jpegSignature = Buffer.from([255, 216, 255])

const failure = (message, field) => ({ ok: false, message, field })
const cleanText = (value) => typeof value === 'string' && !value.includes('\0') ? value.trim() : ''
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

function registerAccessIpc(database, assertTrustedSender) {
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
  let failedAttempts = 0
  let retryAfter = 0
  let reveal = null

  function assertAuthenticated() {
    if (!authenticated) throw new Error('Ingresá a MyDesk para continuar.')
  }

  function handle(channel, action) {
    ipcMain.handle(channel, (event, ...args) => {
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
    const businessName = cleanText(name)
    const businessCategory = cleanText(category)
    if (!businessName || businessName.length > 100) return failure('Ingresá un nombre de hasta 100 caracteres.', 'name')
    if (!businessCategory || businessCategory.length > 100) return failure('Ingresá un rubro de hasta 100 caracteres.', 'category')
    if (!themes.has(theme)) return failure('Elegí un color principal válido.', 'theme')
    const logoPng = logo == null ? null : normalizeLogo(logo)
    if (logo != null && !logoPng) return failure('Elegí un PNG o JPG válido de hasta 2 MB y 4096 píxeles por lado.', 'logo')
    return { name: businessName, category: businessCategory, theme, logoPng, changeLogo: logo !== undefined }
  }

  async function runExclusive(action) {
    if (busy) return failure('Ya hay una solicitud en curso. Volvé a intentar.')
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
    if (exists.get()) return { ...failure('El comercio ya está configurado. Ingresá con tu contraseña.'), view: 'login' }
    const details = readProfileInput(input)
    if (details.ok === false) return details
    const { password, confirmation } = input
    if (!validPassword(password)) {
      return failure('Usá una contraseña de entre 8 y 128 caracteres.', 'password')
    }
    if (password !== confirmation) return failure('Las contraseñas no coinciden.', 'confirmation')
    const { salt, hash } = await hashSecret(password)
    const nextCode = await issueRecoveryCode()
    if (!current()) return failure('Volvé a abrir la configuración para continuar.')
    const { changes } = insert.run(details.name, details.category, details.theme, details.logoPng,
      salt, hash, nextCode.salt, nextCode.hash)
    if (!changes) return { ...failure('El comercio ya está configurado. Ingresá con tu contraseña.'), view: 'login' }
    return revealCode(nextCode, 'home')
  }

  async function signIn(password, saved = credentials.get()) {
    if (Date.now() < retryAfter) return failure('Demasiados intentos. Esperá unos segundos y volvé a intentar.')
    if (!saved) return { ...failure('Primero configurá el comercio.'), view: 'setup' }
    if (typeof password !== 'string' || !password.length || password.length > 128) {
      return failure('Ingresá la contraseña del comercio.', 'password')
    }

    if (!await matchesSecret(password, saved.password_salt, saved.password_hash)) {
      failedAttempts += 1
      if (failedAttempts === 5) {
        retryAfter = Date.now() + 15000
        failedAttempts = 0
      }
      return failure('Contraseña incorrecta.', 'password')
    }

    failedAttempts = 0
    retryAfter = 0
    return { ok: true }
  }

  async function login(password, current) {
    recovery.cancel()
    const saved = credentials.get()
    const result = await signIn(password, saved)
    if (!result.ok) return result
    if (!current()) return failure('Volvé a ingresar para continuar.')
    const enrollment = await recovery.enrollIfPending(saved.password_hash, current)
    if (!enrollment.ok) return enrollment
    if (!current()) return failure('Volvé a ingresar para continuar.')
    if (enrollment.nextCode) return revealCode(enrollment.nextCode, 'home')
    authenticated = true
    return result
  }

  function saveProfile(input) {
    const details = readProfileInput(input)
    if (details.ok === false) return details
    const preferredPayment = paymentMethods.find(input.preferredPayment)
    if (input.preferredPayment != null && !preferredPayment?.active) {
      return failure('Elegí un medio de pago válido.', 'preferredPayment')
    }
    updateProfile.run(details.name, details.category, details.theme, preferredPayment?.ledgerMethod ?? null,
      preferredPayment?.id ?? null, Number(details.changeLogo), details.logoPng)
    return { ok: true, business: readProfile() }
  }

  async function changePassword(input) {
    const { currentPassword, password, confirmation } = input ?? {}
    if (!validPassword(password)) return failure('Usá una contraseña de entre 8 y 128 caracteres.', 'password')
    if (password !== confirmation) return failure('Las contraseñas no coinciden.', 'confirmation')
    if (busy) return failure('Ya hay una solicitud en curso. Volvé a intentar.')
    busy = true
    const requestVersion = documentVersion
    try {
      const saved = credentials.get()
      const result = await signIn(currentPassword, saved)
      if (!result.ok) return { ...result, field: 'currentPassword' }
      const { salt, hash } = await hashSecret(password)
      if (requestVersion !== documentVersion) return failure('Volvé a ingresar para continuar.')
      const { changes } = updatePassword.run(salt, hash, saved.password_salt, saved.password_hash)
      if (!changes) return failure('La contraseña cambió. Volvé a ingresar para continuar.')
      return { ok: true }
    } finally {
      busy = false
    }
  }

  async function resetPassword(input, current) {
    const { password, confirmation } = input ?? {}
    if (!validPassword(password)) return failure('Usá una contraseña de entre 8 y 128 caracteres.', 'password')
    if (password !== confirmation) return failure('Las contraseñas no coinciden.', 'confirmation')
    const result = await recovery.reset(password, current)
    if (!result.ok) return result
    failedAttempts = 0
    retryAfter = 0
    return revealCode(result.nextCode, 'login')
  }

  handle('access:get-state', () => ({ view: authenticated ? 'home' : exists.get() ? 'login' : 'setup' }))
  handle('access:configure', (input) => runExclusive((current) => configure(input, current)))
  handle('access:sign-in', (password) => runExclusive((current) => login(password, current)))
  handle('access:verify-recovery', (code) => runExclusive((current) => {
    if (authenticated || reveal) return failure('Volvé a la pantalla de ingreso para recuperar el acceso.')
    return recovery.verify(code, current)
  }))
  handle('access:reset-password', (input) => runExclusive((current) => {
    if (authenticated || reveal) return failure('Volvé a la pantalla de ingreso para recuperar el acceso.')
    return resetPassword(input, current)
  }))
  handle('access:cancel-recovery', () => {
    if (busy) return failure('Ya hay una solicitud en curso. Volvé a intentar.')
    recovery.cancel()
    return { ok: true }
  })
  handle('access:acknowledge-recovery', () => {
    if (busy || !reveal || !recovery.acknowledge(reveal.hash)) {
      return failure('No se pudo confirmar el código. Cerrá y volvé a abrir MyDesk.')
    }
    authenticated = reveal.nextView === 'home'
    reveal = null
    return { ok: true }
  })
  handle('access:copy-recovery', () => {
    if (!reveal) return failure('El código ya no está disponible para copiar.')
    clipboard.writeText(reveal.code)
    return { ok: true }
  })
  handle('access:contact-recovery', async () => {
    try {
      await shell.openExternal(recoveryMailto)
      return { ok: true }
    } catch {
      return failure('No se pudo abrir el correo. Copiá la dirección y usá tu servicio de correo.')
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

  return { assertAuthenticated, revokeAccess }
}

module.exports = { registerAccessIpc }
