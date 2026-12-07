const { text, handleIpc, language, readLanguage, saveLanguage, localizedError, describe } = require('./utils/i18n.cjs')
const { mkdirSync } = require('node:fs')
const { randomUUID } = require('node:crypto')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron')
const { openDatabase } = require('./database/database.cjs')
const { registerAccessIpc } = require('./ipc/access.cjs')
const { registerInventoryIpc } = require('./ipc/inventory-ipc.cjs')
const { registerCashIpc } = require('./ipc/cash-ipc.cjs')
const { registerSalesIpc } = require('./ipc/sales-ipc.cjs')
const { createPaymentMethods } = require('./services/payment-methods.cjs')
const { registerDashboardIpc } = require('./ipc/dashboard-ipc.cjs')
const { registerBackupsIpc } = require('./ipc/backups-ipc.cjs')
const { registerPurchasesIpc } = require('./ipc/purchases-ipc.cjs')
const { applyRestore } = require('./services/backups.cjs')
const { createBusinessReset } = require('./services/business-reset.cjs')
const { createBusinessIpcScope } = require('./ipc/business-ipc-scope.cjs')
const { ValidationError } = require('./validators/validation.cjs')

const appUrl = 'mydesk://app/'
const frontendDist = path.join(__dirname, '..', 'FRONTEND', 'MyDesk', 'dist')
const contentSecurityPolicy = [
  "default-src 'self'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

app.setName('MyDesk')
let profileError
if (!app.isPackaged && process.env.MYDESK_DEV_URL && !app.commandLine.hasSwitch('user-data-dir')) {
  try {
    const devProfile = path.join(app.getPath('appData'), 'MyDesk Dev')
    mkdirSync(devProfile, { recursive: true })
    app.setPath('userData', devProfile)
  } catch (error) {
    profileError = error
  }
}
protocol.registerSchemesAsPrivileged([
  { scheme: 'mydesk', privileges: { standard: true, secure: true } },
])

if (!app.requestSingleInstanceLock()) {
  app.quit()
  return
}

let mainWindow
let exiting = false

app.on('second-instance', () => {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.focus()
})

function getRendererUrl() {
  if (app.isPackaged || !process.env.MYDESK_DEV_URL) return appUrl

  const url = new URL(process.env.MYDESK_DEV_URL)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/' || url.username || url.password || url.search || url.hash) {
    throw new Error(text('main.the_development_url_must_point_to_the_local_vite_server'))
  }
  return url.href
}

function serveFrontend() {
  protocol.handle('mydesk', async (request) => {
    const url = new URL(request.url)
    const isIndex = url.pathname === '/'
    const isAsset = /^\/assets\/[a-z0-9_-][a-z0-9._-]*$/i.test(url.pathname)
    if (request.method !== 'GET' || url.host !== 'app' || !(isIndex || isAsset)) {
      return new Response(null, { status: 404 })
    }

    const relativePath = isIndex ? 'index.html' : url.pathname.slice(1)
    const fileUrl = pathToFileURL(path.join(frontendDist, relativePath))
    const response = await net.fetch(fileUrl.href)
    if (!isIndex) return response

    const headers = new Headers(response.headers)
    headers.set('Content-Security-Policy', contentSecurityPolicy)
    return new Response(response.body, { status: response.status, headers })
  })
}

function showStartupError(message, error) {
  if (exiting) return
  exiting = true
  console.error(message, error)
  dialog.showErrorBox('MyDesk', localizedError(message))
  app.exit(1)
}

async function openMainWindow(rendererUrl, revokeAccess) {
  const window = new BrowserWindow({
    title: 'MyDesk',
    width: 1200,
    height: 780,
    minWidth: 660,
    minHeight: 520,
    backgroundColor: '#f5f7fc',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  mainWindow = window
  window.removeMenu()
  window.once('closed', () => {
    revokeAccess()
    mainWindow = null
  })

  const contents = window.webContents
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
  contents.on('will-frame-navigate', (event) => event.preventDefault())
  contents.on('will-redirect', (event) => event.preventDefault())
  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) revokeAccess()
  })
  contents.on('did-navigate', revokeAccess)
  contents.on('preload-error', (_event, _preload, error) => {
    showStartupError(text('main.could_not_initialize_mydesk_s_internal_connection'), error)
  })
  contents.on('render-process-gone', (_event, details) => {
    showStartupError(text('main.the_mydesk_interface_closed_unexpectedly_reopen_the_application'), details)
  })

  await window.loadURL(rendererUrl)
  if (!window.isDestroyed()) window.show()
}

app.whenReady().then(async () => {
  if (profileError) throw profileError
  const profile = app.getPath('userData')
  readLanguage(profile)
  const rendererUrl = getRendererUrl()
  if (rendererUrl === appUrl) serveFrontend()

  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  function assertTrustedSender(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents ||
        event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== rendererUrl) {
      throw new Error(text('main.unauthorized_ipc_origin'))
    }
  }

  mkdirSync(profile, { recursive: true })
  const reset = createBusinessReset(profile)
  const { filename } = reset
  if (!reset.pendingReset()) describe(() => {
    try {
      applyRestore(filename)
    } catch (error) {
      console.error(text('main.could_not_restore_the_mydesk_backup'), error)
      const reason = error instanceof ValidationError ? localizedError(error.message) + ' ' : ''
      dialog.showErrorBox('MyDesk', reason + localizedError(text('main.could_not_apply_the_backup_mydesk_will_open_with_the_previous_data')))
    }
  })
  function startBusiness(database) {
    const ipc = createBusinessIpcScope(ipcMain)
    const access = registerAccessIpc(ipc, database, assertTrustedSender)
    function assertAccess(event) {
      assertTrustedSender(event)
      access.assertAuthenticated()
    }
    registerInventoryIpc(ipc, database, assertAccess)
    registerCashIpc(ipc, database, assertAccess)
    registerSalesIpc(ipc, database, assertAccess, access.accessVersion)
    registerPurchasesIpc(ipc, database, assertAccess)
    const paymentMethods = createPaymentMethods(database)
    for (const [action, handler] of Object.entries({ list: paymentMethods.list, save: paymentMethods.save, status: paymentMethods.setStatus })) {
      handleIpc(ipc, `payment-methods:${action}`, (event, input) => {
        assertAccess(event)
        return handler(input)
      })
    }
    const stopDashboard = registerDashboardIpc(ipc, filename, assertAccess)
    const stopBackups = registerBackupsIpc(ipc, database, assertAccess, profile, path.join(__dirname, '..'))
    return { access, ipc, database, stopDashboard, stopBackups }
  }
  let business
  if (reset.pendingReset()) {
    try { business = startBusiness(reset.finish()) }
    catch (error) { showStartupError(text('reset.restart_required'), error); return }
  } else business = startBusiness(openDatabase(filename))
  let confirmation
  let resetting = false
  const failure = (key, extra) => ({ ok: false, message: text(key), ...extra })
  app.once('will-quit', () => {
    business?.stopBackups()
    void business?.stopDashboard()
    business?.database.close()
  })

  function assertResetAccess(event) {
    assertTrustedSender(event)
    if (resetting) return false
    business.access.assertAuthenticated()
    return true
  }
  handleIpc(ipcMain, 'business:prepare-reset', (event, acknowledged) => {
    if (!assertResetAccess(event)) return failure('reset.processing')
    if (acknowledged !== true) return failure('reset.required')
    confirmation = { token: randomUUID(), version: business.access.accessVersion() }
    return { ok: true, token: confirmation.token }
  })
  handleIpc(ipcMain, 'business:cancel-reset', (event, token) => {
    if (!assertResetAccess(event)) return failure('reset.processing')
    if (confirmation?.token === token) confirmation = undefined
    return { ok: true }
  })
  handleIpc(ipcMain, 'business:reset', async (event, input) => {
    if (!assertResetAccess(event)) return failure('reset.processing')
    const proof = confirmation
    const accepted = () => proof && confirmation === proof && proof.token === input?.token &&
      proof.version === business.access.accessVersion() && input.word === (language() === 'en' ? 'DELETE' : 'ELIMINAR')
    if (!accepted()) return failure('reset.required')
    const verified = await business.access.reauthenticate(input.password)
    if (!verified.ok) return verified
    if (resetting || !accepted() || mainWindow?.isDestroyed()) return failure('reset.required')
    try {
      reset.begin()
    } catch {
      return failure('reset.start_failed')
    }

    resetting = true
    confirmation = undefined
    const previous = business
    try {
      previous.stopBackups()
      await previous.ipc.stop()
      await previous.stopDashboard()
      previous.access.revokeAccess()
      previous.database.close()
      business = null
      business = startBusiness(reset.finish())
      resetting = false
      return { ok: true }
    } catch {
      return failure('reset.restart_required', { restart: true })
    }
  })

  handleIpc(ipcMain, 'app:get-info', (event) => {
    assertTrustedSender(event)
    return { version: app.getVersion() }
  })
  handleIpc(ipcMain, 'app:get-language', (event) => {
    assertTrustedSender(event)
    return language()
  })
  handleIpc(ipcMain, 'app:set-language', (event, value) => {
    assertTrustedSender(event)
    return saveLanguage(value)
  })

  try {
    await openMainWindow(rendererUrl, () => business?.access.revokeAccess())
  } catch (error) {
    const message = rendererUrl === appUrl
      ? text('main.could_not_load_the_mydesk_interface_run_npm_run_build_from_the_project_and_')
      : text('main.could_not_load_the_interface_from_vite_check_the_terminal_and_run_npm_run_d')
    showStartupError(message, error)
  }
}).catch((error) => {
  showStartupError(text('main.could_not_start_mydesk_check_the_terminal_for_details'), error)
})

app.on('window-all-closed', () => app.quit())
