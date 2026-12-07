const { text } = require('../utils/i18n.cjs')
const { Worker } = require('node:worker_threads')
const { join } = require('node:path')

let active = 0

async function validatePdfs(files) {
  if (active >= 2) return text('pdf.documents_are_being_verified_try_again_in_a_few_seconds')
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
      const unavailable = text('pdf.could_not_verify_the_pdf_try_again')
      worker.once('error', () => resolve(unavailable))
      worker.once('exit', () => resolve(unavailable))
      worker.once('message', status => {
        if (status === 0) resolve(null)
        else if (status === 2 || status === 3) resolve(text('pdf.the_pdf_is_damaged_incomplete_password_protected_or_exceeds_structural_limi'))
        else resolve(unavailable)
      })
      timer = setTimeout(() => resolve(text('pdf.the_pdf_exceeds_the_verification_time_limit')), 10000)
    })
  } catch {
    return text('pdf.could_not_verify_the_pdf_try_again')
  } finally {
    clearTimeout(timer)
    if (worker) await worker.terminate().catch(() => {})
    active--
  }
}

module.exports = { validatePdfs }
