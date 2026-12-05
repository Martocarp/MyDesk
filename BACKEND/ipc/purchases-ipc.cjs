const { writeFile } = require('node:fs/promises')
const { BrowserWindow, dialog, ipcMain } = require('electron')
const { createPurchasesRepository } = require('../repositories/purchases-repository.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createCombosRepository } = require('../repositories/combos-repository.cjs')
const { createPurchasesService } = require('../services/purchases-service.cjs')
const { purchaseDocument } = require('../utils/purchase-document.cjs')

function registerPurchasesIpc(database, assertAccess) {
  const service = createPurchasesService(database, createPurchasesRepository(database), createInventoryRepository(database),
    createCombosRepository(database), createCashRepository(database))
  const handlers = {
    'purchases:options': service.options, 'purchases:suppliers': service.suppliers, 'purchases:save-supplier': service.saveSupplier,
    'purchases:supplier-active': service.setSupplierActive, 'purchases:delete-supplier': service.deleteSupplier,
    'purchases:list': service.orders, 'purchases:detail': service.detail, 'purchases:save': service.saveOrder,
    'purchases:receive': service.receive, 'purchases:settle': service.settle, 'purchases:cancel': service.cancel,
  }
  for (const [channel, action] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event, input) => { assertAccess(event); return action(input) })
  }

  ipcMain.handle('purchases:pdf', async (event, input) => {
    assertAccess(event)
    const result = service.document(input)
    if (!result.ok) return result
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      defaultPath: `Orden de compra ${result.data.order.id}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
    try {
      await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(purchaseDocument(result.data))}`)
      const pdf = await page.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      assertAccess(event)
      await writeFile(filePath, pdf, { flag: 'wx' })
      return { ok: true }
    } catch (error) {
      return { ok: false, message: error.code === 'EEXIST' ? 'Ya existe un archivo con ese nombre.' : 'No se pudo guardar la orden en PDF.' }
    } finally { page.destroy() }
  })
}

module.exports = { registerPurchasesIpc }
