const { transaction } = require('../database/database.cjs')
const { localPeriod } = require('../utils/local-period.cjs')
const { resultOf } = require('../utils/commercial-errors.cjs')
const { roundRatio } = require('../utils/commercial-values.cjs')
const { compact, sum } = require('../utils/exact-integers.cjs')

const top = (list, field) => [...list].sort((a, b) => a[field] < b[field] ? 1 : a[field] > b[field] ? -1 : a.name.localeCompare(b.name, 'es')).slice(0, 8)
const add = (map, key, value) => map.set(key, (map.get(key) ?? 0n) + BigInt(value))

function createDashboardService(database, repository) {
  return function getDashboard(input) {
    return resultOf(() => transaction(database, () => {
      const { start, end } = localPeriod(input)
      const days = (Date.parse(input.to) - Date.parse(input.from)) / 86400000 + 1
      const sales = repository.sales(start, end)
      const lines = repository.lines(start, end)
      const payments = repository.payments(start, end)
      const products = repository.products()
      const alerts = repository.alerts()
      const preview = input.compact === true ? repository.debtsPreview(start, end) : null
      const debts = preview?.rows ?? repository.debts()
      const byDay = new Map()
      const byProduct = new Map()
      const byCategory = new Map()
      const bundleCategories = new Map()
      const byMethod = new Map()
      const methodIds = new Map()

      let offset = 0
      for (const sale of sales) {
        add(byDay, sale.day, sale.total)
        let endOfSale = offset
        while (lines[endOfSale]?.saleId === sale.id) endOfSale++
        let divisor = sale.subtotal
        if (!divisor) {
          for (let i = offset; i < endOfSale; i++) divisor += lines[i].quantity
        }
        let running = 0
        let allocated = 0
        for (; offset < endOfSale; offset++) {
          const line = lines[offset]
          running += sale.subtotal ? line.subtotal : line.quantity
          const prorated = running === divisor ? sale.total : roundRatio(BigInt(sale.total) * BigInt(running), divisor)
          const revenue = prorated - allocated
          allocated = prorated
          add(byCategory, line.category, revenue)
          bundleCategories.set(line.category, (bundleCategories.get(line.category) ?? true) && Boolean(line.bundle))
          const product = byProduct.get(line.productId) ?? { name: line.name, quantity: 0n, profit: 0n }
          product.quantity += BigInt(line.quantity)
          product.profit += BigInt(revenue - line.cost)
          byProduct.set(line.productId, product)
        }
      }
      for (const payment of payments) {
        const key = JSON.stringify([payment.method, payment.methodName])
        add(byMethod, key, payment.amount)
        if (payment.methodId) methodIds.set(key, payment.methodId)
      }
      const total = sum(sales, 'total')
      const cost = sum(lines, 'cost')
      const byProductRows = [...byProduct.values()]
      const productAmounts = row => ({ ...row, quantity: compact(row.quantity), profit: compact(row.profit) })
      const low = alerts.filter(item => item.low)
      const stale = alerts.filter(item => item.stale)
      const lowRotation = sales.length && days >= 7
        ? products.filter(product => !byProduct.has(product.id)).slice(0, 8) : []
      return {
        summary: {
          sales: compact(total), saleCount: sales.length, units: compact(sum(lines, 'quantity')),
          received: compact(sum(payments, 'amount')), gross: compact(total - cost), cost: compact(cost),
          pendingDebt: preview?.periodBalance ?? compact(sum(debts.filter(row => row.createdAt >= start && row.createdAt < end), 'balance')),
          debtPayments: compact(sum(payments.filter(row => row.kind === 'debt_payment'), 'amount')),
          lowCount: low.length, activeProducts: products.length,
        },
        salesByDay: [...byDay].map(([day, amount]) => ({ day, amount: compact(amount) })).sort((a, b) => a.day.localeCompare(b.day)),
        income: repository.income(start, end),
        categories: top([...byCategory].map(([name, amount]) => ({ name, amount })), 'amount')
          .map(row => ({ ...row, amount: compact(row.amount), bundle: bundleCategories.get(row.name) })),
        bestSelling: top(byProductRows, 'quantity').map(productAmounts),
        mostProfitable: top(byProductRows, 'profit').map(productAmounts),
        methods: [...byMethod].map(([key, amount]) => {
          const [method, methodName] = JSON.parse(key)
          return { method, methodName, methodId: methodIds.get(key), amount: compact(amount) }
        }),
        alerts: preview ? { low: low.slice(0, 12), stale: stale.slice(0, 12), lowRotation, debts,
          counts: { low: low.length, stale: stale.length, lowRotation: lowRotation.length, debts: preview.count } }
          : { low, stale, lowRotation, debts },
      }
    }, false))
  }
}

module.exports = { createDashboardService }
