const { text } = require('../utils/i18n.cjs')
const { parentPort, workerData } = require('node:worker_threads')
const { DatabaseSync } = require('node:sqlite')
const { createDashboardRepository } = require('../repositories/dashboard-repository.cjs')
const { createDashboardService } = require('./dashboard-service.cjs')

const database = new DatabaseSync(workerData, { readOnly: true, timeout: 3000 })
database.exec('PRAGMA trusted_schema = OFF')
const getDashboard = createDashboardService(database, createDashboardRepository(database))

parentPort.on('message', ({ id, input }) => {
  try {
    parentPort.postMessage({ id, result: getDashboard(input) })
  } catch {
    parentPort.postMessage({ id, result: { ok: false, message: text('dashboard.could_not_load_the_period_try_again') } })
  }
})
