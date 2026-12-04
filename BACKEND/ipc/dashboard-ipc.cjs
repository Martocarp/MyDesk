const { writeFile } = require('node:fs/promises')
const { BrowserWindow, dialog, ipcMain } = require('electron')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('../services/dashboard-service.cjs')

function registerDashboardIpc(database, assertAccess) {
  const getDashboard = createDashboardService(database, createDashboardRepository(database))
  ipcMain.handle('dashboard:get', (event, input) => {
    assertAccess(event)
    return getDashboard(input)
  })
  ipcMain.handle('dashboard:export-pdf', async (event) => {
    assertAccess(event)
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      defaultPath: 'MyDesk Dashboard.pdf',
      filters: [{ name: 'Documento PDF', extensions: ['pdf'] }],
    })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    const pdf = await event.sender.printToPDF({ landscape: true, printBackground: true, pageSize: 'A4' })
    assertAccess(event)
    await writeFile(filePath, pdf, { flag: 'wx' })
    return { ok: true }
  })
}

module.exports = { registerDashboardIpc }
