const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto')
const { promisify } = require('node:util')
const { ipcMain, nativeImage } = require('electron')

const deriveKey = promisify(scrypt)
const scryptOptions = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }
const themes = new Set(['blue', 'red', 'green', 'violet'])
const logoLimit = 2 * 1024 * 1024
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const jpegSignature = Buffer.from([255, 216, 255])

const failure = (message, field) => ({ ok: false, message, field })
const cleanText = (value) => typeof value === 'string' && !value.includes('\0') ? value.trim() : ''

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
  const exists = database.prepare('SELECT 1 FROM business WHERE id = 1')
  const credentials = database.prepare('SELECT password_salt, password_hash FROM business WHERE id = 1')
  const profile = database.prepare('SELECT name, category, theme, logo_png FROM business WHERE id = 1')
  const insert = database.prepare(`
    INSERT INTO business (id, name, category, theme, logo_png, password_salt, password_hash)
    VALUES (1, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
  `)
  let authenticated = false
  let documentVersion = 0
  let busy = false
  let failedAttempts = 0
  let retryAfter = 0

  function handle(channel, action) {
    ipcMain.handle(channel, (event, ...args) => {
      assertTrustedSender(event)
      return action(...args)
    })
  }

  async function authenticate(action, payload) {
    if (busy) return failure('Ya hay una solicitud en curso. Volvé a intentar.')
    busy = true
    const requestVersion = documentVersion

    try {
      const result = await action(payload)
      if (!result.ok) return result
      if (requestVersion !== documentVersion) return failure('Volvé a ingresar para continuar.')
      authenticated = true
      return result
    } finally {
      busy = false
    }
  }

  async function configure(input) {
    if (exists.get()) return { ...failure('El comercio ya está configurado. Ingresá con tu contraseña.'), view: 'login' }
    const { name, category, password, confirmation, theme, logo } = input ?? {}
    const businessName = cleanText(name)
    const businessCategory = cleanText(category)
    if (!businessName || businessName.length > 100) return failure('Ingresá un nombre de hasta 100 caracteres.', 'name')
    if (!businessCategory || businessCategory.length > 100) return failure('Ingresá un rubro de hasta 100 caracteres.', 'category')
    if (typeof password !== 'string' || !password.trim() || password.length < 8 || password.length > 128) {
      return failure('Usá una contraseña de entre 8 y 128 caracteres.', 'password')
    }
    if (password !== confirmation) return failure('Las contraseñas no coinciden.', 'confirmation')
    if (!themes.has(theme)) return failure('Elegí un color principal válido.', 'theme')

    const logoPng = logo == null ? null : normalizeLogo(logo)
    if (logo != null && !logoPng) return failure('Elegí un PNG o JPG válido de hasta 2 MB y 4096 píxeles por lado.', 'logo')

    const salt = randomBytes(16)
    const hash = await deriveKey(password, salt, 64, scryptOptions)
    const { changes } = insert.run(businessName, businessCategory, theme, logoPng, salt, hash)
    if (!changes) return { ...failure('El comercio ya está configurado. Ingresá con tu contraseña.'), view: 'login' }
    return { ok: true }
  }

  async function signIn(password) {
    if (Date.now() < retryAfter) return failure('Demasiados intentos. Esperá unos segundos y volvé a intentar.')
    const saved = credentials.get()
    if (!saved) return { ...failure('Primero configurá el comercio.'), view: 'setup' }
    if (typeof password !== 'string' || !password.length || password.length > 128) {
      return failure('Ingresá la contraseña del comercio.', 'password')
    }

    const hash = await deriveKey(password, saved.password_salt, 64, scryptOptions)
    if (!timingSafeEqual(hash, saved.password_hash)) {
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

  handle('access:get-state', () => ({ view: authenticated ? 'home' : exists.get() ? 'login' : 'setup' }))
  handle('access:configure', (input) => authenticate(configure, input))
  handle('access:sign-in', (password) => authenticate(signIn, password))
  handle('business:get-profile', () => {
    if (!authenticated) throw new Error('Ingresá a MyDesk para continuar.')
    const { name, category, theme, logo_png: logo } = profile.get()
    return { name, category, theme, logo: logo ? `data:image/png;base64,${Buffer.from(logo).toString('base64')}` : null }
  })

  return () => {
    authenticated = false
    documentVersion += 1
  }
}

module.exports = { registerAccessIpc }
