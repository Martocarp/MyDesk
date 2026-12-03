const { transaction } = require('./database.cjs')
const { validate } = require('./validation.cjs')
const { resultOf } = require('./commercial-errors.cjs')
const { roundRatio } = require('./commercial-values.cjs')

function dateFromInput(value) {
  validate(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), 'Ingresá fechas válidas.')
  const date = new Date(value + 'T00:00:00')
  const localParts = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  validate(localParts.join('-') === value.split('-').map(Number).join('-'), 'Ingresá fechas válidas.')
  return date
}

const utcSql = (date) => date.toISOString().slice(0, 19).replace('T', ' ')
const top = (list, field) => [...list].sort((a, b) => b[field] - a[field] || a.name.localeCompare(b.name, 'es')).slice(0, 8)
const add = (map, key, value) => map.set(key, (map.get(key) ?? 0) + value)

function createDashboardService(database, repository) {
  return function getDashboard(input) {
    return resultOf(() => transaction(database, () => {
      const first = dateFromInput(input?.from)
      const last = dateFromInput(input?.to)
      validate(first <= last, 'La fecha inicial debe ser anterior o igual a la fecha final.')
      last.setDate(last.getDate() + 1)
      const start = utcSql(first)
      const end = utcSql(last)
      const days = (Date.parse(input.to) - Date.parse(input.from)) / 86400000 + 1
      const sales = repository.sales(start, end)
      const lines = repository.lines(start, end)
      const payments = repository.payments(start, end)
      const products = repository.products()
      const alerts = repository.alerts()
      const debts = repository.debts()
      const byDay = new Map()
      const byProduct = new Map()
      const byCategory = new Map()
      const byMethod = new Map()

      const saleLines = new Map(sales.map(sale => [sale.id, []]))
      for (const line of lines) saleLines.get(line.saleId).push(line)
      for (const sale of sales) {
        add(byDay, sale.day, sale.total)
        const rows = saleLines.get(sale.id)
        const divisor = sale.subtotal || rows.reduce((sum, line) => sum + line.quantity, 0)
        let running = 0
        let allocated = 0
        for (const line of rows) {
          running += sale.subtotal ? line.subtotal : line.quantity
          const prorated = roundRatio(BigInt(sale.total) * BigInt(running), divisor)
          const revenue = prorated - allocated
          allocated = prorated
          add(byCategory, line.category, revenue)
          const product = byProduct.get(line.productId) ?? { name: line.name, quantity: 0, profit: 0 }
          product.quantity += line.quantity
          product.profit += revenue - line.cost
          byProduct.set(line.productId, product)
        }
      }
      for (const payment of payments) {
        add(byMethod, JSON.stringify([payment.method, payment.methodName]), payment.amount)
      }
      const total = sales.reduce((sum, sale) => sum + sale.total, 0)
      const cost = lines.reduce((sum, line) => sum + line.cost, 0)
      const byProductRows = [...byProduct.values()]
      const low = alerts.filter(item => item.low)
      const lowRotation = sales.length && days >= 7
        ? products.filter(product => !byProduct.has(product.id)).slice(0, 8) : []
      return {
        summary: {
          sales: total, saleCount: sales.length, units: lines.reduce((sum, line) => sum + line.quantity, 0),
          received: payments.reduce((sum, row) => sum + row.amount, 0), gross: total - cost, cost,
          pendingDebt: debts.filter(row => row.createdAt >= start && row.createdAt < end).reduce((sum, row) => sum + row.balance, 0),
          debtPayments: payments.filter(row => row.kind === 'debt_payment').reduce((sum, row) => sum + row.amount, 0),
          lowCount: low.length, activeProducts: products.length,
        },
        salesByDay: [...byDay].map(([day, amount]) => ({ day, amount })).sort((a, b) => a.day.localeCompare(b.day)),
        income: repository.income(start, end),
        categories: top([...byCategory].map(([name, amount]) => ({ name, amount })), 'amount'),
        bestSelling: top(byProductRows, 'quantity'),
        mostProfitable: top(byProductRows, 'profit'),
        methods: [...byMethod].map(([key, amount]) => {
          const [method, methodName] = JSON.parse(key)
          return { method, methodName, amount }
        }),
        alerts: { low, stale: alerts.filter(item => item.stale), lowRotation, debts },
      }
    }, false))
  }
}

module.exports = { createDashboardService }
