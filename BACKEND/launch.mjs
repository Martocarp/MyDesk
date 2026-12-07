import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import i18n from './utils/i18n.cjs'

const { readLanguage, nativeText } = i18n

const frontendPackage = new URL('../FRONTEND/MyDesk/package.json', import.meta.url)
const frontendRoot = fileURLToPath(new URL('./', frontendPackage))
const workspaceRoot = fileURLToPath(new URL('../', import.meta.url))
const launchArgs = process.argv.slice(2)
const isDevelopment = launchArgs[0] === '--dev'
const electronArgs = isDevelopment ? launchArgs.slice(1) : launchArgs
const profileSwitch = electronArgs.find(argument => argument.startsWith('--user-data-dir='))
const profile = profileSwitch?.slice('--user-data-dir='.length)
if (profile) readLanguage(resolve(workspaceRoot, profile))
else if (process.env.APPDATA) readLanguage(join(process.env.APPDATA, isDevelopment ? 'MyDesk Dev' : 'MyDesk'))
let server
let desktop
let interrupted = false

function stopDesktop() {
  interrupted = true
  desktop?.kill()
}

try {
  const { default: electron } = await import('electron')
  const env = { ...process.env }
  // Some Electron-based IDEs export this flag for their Node subprocesses.
  delete env.ELECTRON_RUN_AS_NODE
  delete env.MYDESK_DEV_URL
  if (isDevelopment) {
    const frontendRequire = createRequire(frontendPackage)
    const vite = pathToFileURL(frontendRequire.resolve('vite'))
    const { createServer } = await import(vite.href)
    server = await createServer({
      root: frontendRoot,
      server: { host: '127.0.0.1', port: 5173, strictPort: true },
    })
    await server.listen()
    env.MYDESK_DEV_URL = server.resolvedUrls.local[0]
    console.log(nativeText('launch.opening_the_mydesk_window'))
  }

  desktop = spawn(electron, [...electronArgs, '.'], {
    cwd: workspaceRoot,
    env,
    stdio: 'inherit',
  })
  process.once('SIGINT', stopDesktop)
  process.once('SIGTERM', stopDesktop)

  const [code] = await once(desktop, 'exit')
  process.exitCode = interrupted ? 0 : (code ?? 1)
} catch (error) {
  console.error(nativeText('launch.could_not_start_mydesk'), error.message)
  process.exitCode = 1
} finally {
  process.removeListener('SIGINT', stopDesktop)
  process.removeListener('SIGTERM', stopDesktop)
  await server?.close()
}
