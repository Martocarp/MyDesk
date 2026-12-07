const { handleIpc } = require('../utils/i18n.cjs')
const { createInventoryRepository } = require('../repositories/inventory-repository.cjs')
const { createInventoryService } = require('../services/inventory-service.cjs')
const { createCombosService } = require('../services/combos-service.cjs')

function registerInventoryIpc(ipc, database, assertInventoryAccess) {
  const repository = createInventoryRepository(database)
  const inventory = createInventoryService(repository)
  const combos = createCombosService(database, repository)
  const handlers = {
    'inventory:list': inventory.list,
    'inventory:page': inventory.page,
    'inventory:options': inventory.options,
    'inventory:save-category': inventory.saveCategory,
    'inventory:save-product': inventory.saveProduct,
    'inventory:set-active': inventory.setActive,
    'inventory:preview-deletion': inventory.previewDeletion,
    'inventory:delete-product': inventory.deleteProduct,
    'inventory:delete-category': inventory.deleteCategory,
    'inventory:restock': inventory.restock,
    'inventory:history': inventory.history,
    'inventory:combos': combos.inventory,
    'inventory:preview-combo': combos.preview,
    'inventory:save-combo': combos.save,
    'inventory:set-combo-active': combos.setActive,
    'inventory:delete-combo': combos.delete,
  }

  for (const [channel, action] of Object.entries(handlers)) {
    handleIpc(ipc, channel, (event, input) => {
      assertInventoryAccess(event)
      return action(input)
    })
  }
}

module.exports = { registerInventoryIpc }
