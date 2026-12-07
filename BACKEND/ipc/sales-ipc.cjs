const { nativeText, text, handleIpc } = require('../utils/i18n.cjs')
const { writeFile } = require('node:fs/promises')
const { extname } = require('node:path')
const { BrowserWindow, dialog, nativeImage, shell } = require('electron')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createSalesRepository } = require('../repositories/sales-repository.cjs')
const { createSalesService } = require('../services/sales-service.cjs')

function registerSalesIpc(ipc, database, assertAccess, accessVersion) {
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
    handleIpc(ipc, channel, (event, input) => {
      assertAccess(event)
      const version = accessVersion()
      return action(input, () => {
        assertAccess(event)
        if (version !== accessVersion()) throw new Error(text('sales.the_session_changed_restart_the_operation'))
      })
    })
  }
  async function saveFile(event, id, lookup, openPdf = false) {
    assertAccess(event)
    const result = lookup(id)
    if (!result.ok) return result
    if (openPdf && !result.data.name.endsWith('.pdf')) return { ok: false, message: text('sales.this_document_is_not_a_pdf') }
    const owner = BrowserWindow.fromWebContents(event.sender)
    const title = nativeText(openPdf ? 'saledetail.save_and_open_pdf' : 'saledetail.save_copy')
    const { canceled, filePath } = await dialog.showSaveDialog(owner, { title, buttonLabel: title, defaultPath: result.data.name })
    if (canceled || !filePath) return { ok: true, canceled: true }
    assertAccess(event)
    if (openPdf && extname(filePath).toLowerCase() !== '.pdf') return { ok: false, message: text('sales.save_the_copy_with_a_pdf_extension_to_open_it') }
    try {
      await writeFile(filePath, result.data.bytes, { flag: 'wx' })
    } catch (error) {
      return { ok: false, message: error.code === 'EEXIST'
        ? text('sales.a_file_with_that_name_already_exists_choose_another_name_for_the_copy')
        : text('sales.could_not_save_the_copy_choose_another_folder_and_try_again') }
    }
    if (openPdf) {
      assertAccess(event)
      if (await shell.openPath(filePath)) return { ok: false, message: text('sales.the_pdf_was_saved_but_windows_could_not_open_it') }
    }
    return { ok: true }
  }
  handleIpc(ipc, 'sales:save-attachment', (event, id) => saveFile(event, id, sales.getAttachment))
  handleIpc(ipc, 'sales:save-document', (event, id) => saveFile(event, id, sales.getDocument))
  handleIpc(ipc, 'sales:open-document-pdf', (event, id) => saveFile(event, id, sales.getDocument, true))
  handleIpc(ipc, 'sales:open-payment-pdf', (event, id) => saveFile(event, id, sales.getAttachment, true))
}

module.exports = { registerSalesIpc }
