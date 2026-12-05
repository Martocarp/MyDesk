const { ipcMain } = require('electron')
const { createCashRepository } = require('../repositories/cash-repository.cjs')
const { createCashService } = require('../services/cash-service.cjs')

function registerCashIpc(database, assertAccess) {
  const cash = createCashService(database, createCashRepository(database))
  const handlers = {
    'cash:get': cash.getCash, 'cash:open': cash.openCash, 'cash:movement': cash.addMovement,
    'cash:initialize-capital': cash.initializeCapital,
    'cash:close': cash.closeCash, 'cash:session': cash.getSession, 'cash:history': cash.listSessions,
    'cash:day-movements': cash.getDayMovements,
    'cash:period': cash.getPeriod,
    'cash:transfer': cash.transfer, 'cash:transfers': cash.listTransfers,
  }
  for (const [channel, action] of Object.entries(handlers)) {
    ipcMain.handle(channel, (event, input) => {
      assertAccess(event)
      return action(input)
    })
  }
}

module.exports = { registerCashIpc }
