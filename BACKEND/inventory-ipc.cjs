const { ipcMain } = require('electron')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')

function registerInventoryIpc(database, assertInventoryAccess) {
  const inventory = createInventoryService(createInventoryRepository(database))
  const handlers = {
    'inventory:list': inventory.list,
    'inventory:options': inventory.options,
    'inventory:save-category': inventory.saveCategory,
    'inventory:save-product': inventory.saveProduct,
    'inventory:set-active': inventory.setActive,
    'inventory:preview-deletion': inventory.previewDeletion,
    'inventory:delete-product': inventory.deleteProduct,
    'inventory:delete-category': inventory.deleteCategory,
    'inventory:restock': inventory.restock,
    'inventory:history': inventory.history,
  }

  for (const [channel, action] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event, input) => {
      assertInventoryAccess(event)
      return action(input)
    })
  }
}

module.exports = { registerInventoryIpc }
