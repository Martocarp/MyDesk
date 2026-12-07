const { text, nativeText, handleIpc } = require('../utils/i18n.cjs')
const { writeFile } = require('node:fs/promises')
const { join } = require('node:path')
const { Worker } = require('node:worker_threads')
const { BrowserWindow, dialog } = require('electron')
const { localPeriod } = require('../utils/local-period.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')

function registerDashboardIpc(ipc, filename, assertAccess) {
  let worker
  let sequence = 0
  const pending = new Map()
  const failure = { ok: false, message: text('dashboard.could_not_load_the_period_try_again') }
  function startWorker() {
    const readWorker = new Worker(join(__dirname, '../services/dashboard-worker.cjs'), { workerData: filename })
    const stopped = () => {
      if (worker !== readWorker) return
      worker = null
      for (const resolve of pending.values()) resolve(failure)
      pending.clear()
    }
    readWorker.on('message', ({ id, result }) => {
      pending.get(id)?.(result)
      pending.delete(id)
    })
    readWorker.on('error', stopped)
    readWorker.on('exit', stopped)
    return readWorker
  }

  handleIpc(ipc, 'dashboard:get', async (event, input) => {
    assertAccess(event)
    const period = resultOf(() => localPeriod(input))
    if (!period.ok) return period
    if (pending.size >= 4) return { ok: false, message: text('dashboard.queries_are_in_progress_try_again') }
    const result = await new Promise(resolve => {
      const id = ++sequence
      try {
        worker ??= startWorker()
        pending.set(id, resolve)
        worker.postMessage({ id, input: { from: input.from, to: input.to, compact: input.compact === true } })
      } catch {
        pending.delete(id)
        resolve(failure)
      }
    })
    assertAccess(event)
    return result
  })
  handleIpc(ipc, 'dashboard:export-pdf', async (event) => {
    assertAccess(event)
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      title: nativeText('dashboard.export_pdf'), buttonLabel: nativeText('dashboard.export_pdf'),
      defaultPath: nativeText('dashboard.mydesk_dashboard_pdf'),
      filters: [{ name: nativeText('dashboard.pdf_document'), extensions: ['pdf'] }],
    })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    const pdf = await event.sender.printToPDF({ landscape: true, printBackground: true, pageSize: 'A4' })
    assertAccess(event)
    await writeFile(filePath, pdf, { flag: 'wx' })
    return { ok: true }
  })
  return () => worker?.terminate()
}

module.exports = { registerDashboardIpc }
