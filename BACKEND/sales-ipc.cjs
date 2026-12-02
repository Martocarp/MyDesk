const { writeFile } = require('node:fs/promises')
const { BrowserWindow, dialog, ipcMain } = require('electron')
const { createCashRepository } = require('./cash-repository.cjs')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createSalesRepository } = require('./sales-repository.cjs')
const { createSalesService } = require('./sales-service.cjs')

function registerSalesIpc(database, assertAccess) {
  const sales = createSalesService(database, createSalesRepository(database),
    createCashRepository(database), createInventoryRepository(database))
  const handlers = {
    'sales:get-register': sales.getRegister,
    'sales:save-cart': sales.saveCart,
    'sales:checkout': sales.checkout,
    'sales:list': sales.listSales,
    'sales:pay-debt': sales.payDebt,
    'sales:cancel': sales.cancelSale,
  }
  for (const [channel, action] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event, input) => {
      assertAccess(event)
      return action(input)
    })
  }
  ipcMain.handle('sales:save-attachment', async (event, id) => {
    assertAccess(event)
    const result = sales.getAttachment(id)
    if (!result.ok) return result
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, { defaultPath: result.data.name })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    await writeFile(filePath, result.data.bytes, { flag: 'wx' })
    return { ok: true }
  })
}

module.exports = { registerSalesIpc }
