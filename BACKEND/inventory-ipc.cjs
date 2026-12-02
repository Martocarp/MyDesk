const { ipcMain } = require('electron')
const { createInventoryRepository } = require('./inventory-repository.cjs')
const { createInventoryService } = require('./inventory-service.cjs')

function registerInventoryIpc(database, assertInventoryAccess) {
  const inventory = createInventoryService(createInventoryRepository(database))
  const handlers = {
    'inventory:list': inventory.list,
    'inventory:save-category': inventory.saveCategory,
    'inventory:save-product': inventory.saveProduct,
    'inventory:save-measure': inventory.saveMeasure,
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
