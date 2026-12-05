const { Worker } = require('node:worker_threads')
const { join } = require('node:path')

let active = 0

async function validatePdfs(files) {
  if (active >= 2) return 'Hay documentos verificándose. Volvé a intentar en unos segundos.'
  active++
  let worker
  let timer
  try {
    worker = new Worker(join(__dirname, 'pdf-worker.cjs'), {
      workerData: files,
      stdout: true,
      stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 },
    })
    worker.stdout.resume()
    worker.stderr.resume()
    return await new Promise(resolve => {
      const unavailable = 'No se pudo verificar el PDF. Volvé a intentar.'
      worker.once('error', () => resolve(unavailable))
      worker.once('exit', () => resolve(unavailable))
      worker.once('message', status => {
        if (status === 0) resolve(null)
        else if (status === 2 || status === 3) resolve('El PDF está dañado, incompleto, requiere contraseña o excede los límites de estructura.')
        else resolve(unavailable)
      })
      timer = setTimeout(() => resolve('El PDF supera el tiempo máximo de verificación.'), 10000)
    })
  } catch {
    return 'No se pudo verificar el PDF. Volvé a intentar.'
  } finally {
    clearTimeout(timer)
    if (worker) await worker.terminate().catch(() => {})
    active--
  }
}

module.exports = { validatePdfs }
