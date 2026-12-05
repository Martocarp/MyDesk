const { writeFile } = require('node:fs/promises')
const { extname } = require('node:path')
const { BrowserWindow, dialog, ipcMain, nativeImage, shell } = require('electron')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')

function registerSalesIpc(database, assertAccess, accessVersion) {
  const sales = createSalesService(database, createSalesRepository(database),
    createCashRepository(database), createInventoryRepository(database), bytes => !nativeImage.createFromBuffer(bytes).isEmpty())
  const handlers = {
    'sales:get-register': sales.getRegister,
    'sales:catalog-page': sales.catalogPage,
    'sales:save-cart': sales.saveCart,
    'sales:checkout': sales.checkout,
    'sales:list': sales.listSales,
    'sales:history': sales.history,
    'sales:detail': sales.getSale,
    'sales:add-documents': sales.addDocuments,
    'sales:preview-document': sales.getDocument,
    'sales:pay-debt': sales.payDebt,
    'sales:cancel': sales.cancelSale,
  }
  for (const [channel, action] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event, input) => {
      assertAccess(event)
      const version = accessVersion()
      return action(input, () => {
        assertAccess(event)
        if (version !== accessVersion()) throw new Error('La sesión cambió. Volvé a iniciar la operación.')
      })
    })
  }
  async function saveFile(event, id, lookup, openPdf = false) {
    assertAccess(event)
    const result = lookup(id)
    if (!result.ok) return result
    if (openPdf && !result.data.name.endsWith('.pdf')) return { ok: false, message: 'Este documento no es un PDF.' }
    const owner = BrowserWindow.fromWebContents(event.sender)
    const { canceled, filePath } = await dialog.showSaveDialog(owner, { defaultPath: result.data.name })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    if (openPdf && extname(filePath).toLowerCase() !== '.pdf') return { ok: false, message: 'Guardá la copia con extensión .pdf para abrirla.' }
    try {
      await writeFile(filePath, result.data.bytes, { flag: 'wx' })
    } catch (error) {
      return { ok: false, message: error.code === 'EEXIST'
        ? 'Ya existe un archivo con ese nombre. Elegí otro nombre para guardar la copia.'
        : 'No se pudo guardar la copia. Elegí otra carpeta y volvé a intentar.' }
    }
    if (openPdf) {
      assertAccess(event)
      if (await shell.openPath(filePath)) return { ok: false, message: 'Se guardó el PDF, pero Windows no pudo abrirlo.' }
    }
    return { ok: true }
  }
  ipcMain.handle('sales:save-attachment', (event, id) => saveFile(event, id, sales.getAttachment))
  ipcMain.handle('sales:save-document', (event, id) => saveFile(event, id, sales.getDocument))
  ipcMain.handle('sales:open-document-pdf', (event, id) => saveFile(event, id, sales.getDocument, true))
  ipcMain.handle('sales:open-payment-pdf', (event, id) => saveFile(event, id, sales.getAttachment, true))
}

module.exports = { registerSalesIpc }
