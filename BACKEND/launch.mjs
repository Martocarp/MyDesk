import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const frontendPackage = new URL('../FRONTEND/MyDesk/package.json', import.meta.url)
const frontendRoot = fileURLToPath(new URL('./', frontendPackage))
const workspaceRoot = fileURLToPath(new URL('../', import.meta.url))
const launchArgs = process.argv.slice(2)
const isDevelopment = launchArgs[0] === '--dev'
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
    console.log('Abriendo la ventana de MyDesk…')
  }

  const electronArgs = isDevelopment ? launchArgs.slice(1) : launchArgs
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
  console.error('No se pudo iniciar MyDesk.', error.message)
  process.exitCode = 1
} finally {
  process.removeListener('SIGINT', stopDesktop)
  process.removeListener('SIGTERM', stopDesktop)
  await server?.close()
}
