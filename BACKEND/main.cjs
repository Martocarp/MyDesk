const { mkdirSync } = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, dialog, ipcMain, net, protocol, session } = require('electron')
const { openDatabase } = require('./database.cjs')
const { registerAccessIpc } = require('./access.cjs')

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

let mainWindow
let exiting = false

function getRendererUrl() {
  if (app.isPackaged || !process.env.MYDESK_DEV_URL) return appUrl

  const url = new URL(process.env.MYDESK_DEV_URL)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/' || url.username || url.password || url.search || url.hash) {
    throw new Error('La URL de desarrollo debe apuntar al servidor Vite local.')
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
  dialog.showErrorBox('MyDesk', message)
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
    showStartupError('No se pudo inicializar la conexión interna de MyDesk.', error)
  })
  contents.on('render-process-gone', (_event, details) => {
    showStartupError('La interfaz de MyDesk se cerró inesperadamente. Volvé a abrir la aplicación.', details)
  })

  await window.loadURL(rendererUrl)
  if (!window.isDestroyed()) window.show()
}

app.whenReady().then(async () => {
  if (profileError) throw profileError
  const rendererUrl = getRendererUrl()
  if (rendererUrl === appUrl) serveFrontend()

  session.defaultSession.setPermissionCheckHandler(() => false)
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))

  function assertTrustedSender(event) {
    if (!mainWindow || event.sender !== mainWindow.webContents ||
        event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== rendererUrl) {
      throw new Error('Origen IPC no autorizado.')
    }
  }

  const database = openDatabase(path.join(app.getPath('userData'), 'mydesk.sqlite'))
  app.once('will-quit', () => database.close())
  const revokeAccess = registerAccessIpc(database, assertTrustedSender)

  ipcMain.handle('app:get-info', (event) => {
    assertTrustedSender(event)
    return { version: app.getVersion() }
  })

  try {
    await openMainWindow(rendererUrl, revokeAccess)
  } catch (error) {
    const message = rendererUrl === appUrl
      ? 'No se pudo cargar la interfaz de MyDesk. Desde el proyecto, ejecutá npm run build y volvé a abrirla.'
      : 'No se pudo cargar la interfaz desde Vite. Revisá la terminal y volvé a ejecutar npm run dev.'
    showStartupError(message, error)
  }
}).catch((error) => {
  showStartupError('No se pudo iniciar MyDesk. Revisá la terminal para ver el detalle.', error)
})

app.on('window-all-closed', () => app.quit())
