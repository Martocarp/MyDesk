const { nativeText, text, handleIpc, language } = require('../utils/i18n.cjs')
const { writeFile } = require('node:fs/promises')
const { BrowserWindow, dialog } = require('electron')
const { createPurchasesRepository } = require('../repositories/purchases-repository.cjs')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createCombosRepository } = require('../repositories/combos-repository.cjs')
const { createPurchasesService } = require('../services/purchases-service.cjs')
const { purchaseDocument } = require('../utils/purchase-document.cjs')

function registerPurchasesIpc(ipc, database, assertAccess) {
  const service = createPurchasesService(database, createPurchasesRepository(database), createInventoryRepository(database),
    createCombosRepository(database), createCashRepository(database))
  const handlers = {
    'purchases:options': service.options, 'purchases:suppliers': service.suppliers, 'purchases:save-supplier': service.saveSupplier,
    'purchases:supplier-active': service.setSupplierActive, 'purchases:delete-supplier': service.deleteSupplier,
    'purchases:list': service.orders, 'purchases:detail': service.detail, 'purchases:save': service.saveOrder,
    'purchases:receive': service.receive, 'purchases:settle': service.settle, 'purchases:cancel': service.cancel,
  }
  for (const [channel, action] of Object.entries(handlers)) {
    handleIpc(ipc, channel, (event, input) => { assertAccess(event); return action(input) })
  }

  handleIpc(ipc, 'purchases:pdf', async (event, input) => {
    assertAccess(event)
    const result = service.document(input)
    if (!result.ok) return result
    const selectedLanguage = language()
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, {
      title: nativeText('purchase_pdf.purchase_order_v1', { v1: result.data.order.id }),
      buttonLabel: nativeText('purchasedetail.download_pdf'),
      defaultPath: nativeText('purchases.purchase_order_v1_pdf', { v1: result.data.order.id }), filters: [{ name: 'PDF', extensions: ['pdf'] }],
    })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    const page = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
    try {
      await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(purchaseDocument(result.data, selectedLanguage))}`)
      const pdf = await page.webContents.printToPDF({ pageSize: 'A4', printBackground: true })
      assertAccess(event)
      await writeFile(filePath, pdf, { flag: 'wx' })
      return { ok: true }
    } catch (error) {
      return { ok: false, message: error.code === 'EEXIST' ? text('purchases.a_file_with_that_name_already_exists') : text('purchases.could_not_save_the_purchase_order_as_pdf') }
    } finally { page.destroy() }
  })
}

module.exports = { registerPurchasesIpc }
