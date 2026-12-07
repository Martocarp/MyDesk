const { AsyncLocalStorage } = require('node:async_hooks')
const { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { isLanguage, message, translate, resolveMessage } = require('../../MyDesk-i18n/catalog.mjs')
const spanish = require('../../MyDesk-i18n/es.json')

const requests = new AsyncLocalStorage()
const staticMessages = new Map(Object.entries(spanish).filter(([, value]) => !value.includes('{{'))
  .map(([key, value]) => [value, message(key)]))
let active = 'es'
let directory

function readLanguage(profile) {
  directory = profile
  active = 'es'
  try {
    const value = JSON.parse(readFileSync(join(profile, 'language.json'), 'utf8'))
    if (isLanguage(value)) active = value
  } catch {
    active = 'es'
  }
}

const language = () => active
const nativeText = (key, params) => translate(active, key, params)
const describe = action => requests.run(new Map(), action)

function saveLanguage(value) {
  if (!isLanguage(value)) return { ok: false }
  if (value === active) return { ok: true }
  const file = join(directory, 'language.json')
  const temporary = file + '.tmp'
  try {
    mkdirSync(directory, { recursive: true })
    writeFileSync(temporary, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, file)
    active = value
    return { ok: true }
  } catch {
    return { ok: false }
  } finally {
    try { rmSync(temporary, { force: true }) } catch { /* The existing preference remains usable. */ }
  }
}

function text(key, params) {
  const rendered = translate('es', key, params)
  const scoped = requests.getStore()
  if (scoped) {
    const nested = key.startsWith('validation.') || key.startsWith('backup_reconciliation.') ||
      ['sales.the_name_of_the_v1', 'sales.each_v1_must_be_no_larger_than_5_mb',
        'sales.warning_pair', 'sales.warning_triple'].includes(key)
    const values = nested && params ? Object.fromEntries(Object.entries(params)
      .map(([name, value]) => [name, scoped.get(value) ?? staticMessages.get(value) ?? value])) : params
    scoped.set(rendered, message(key, values))
  }
  return rendered
}

function describeResult(value, scoped) {
  if (Array.isArray(value)) return value.map(item => describeResult(item, scoped))
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value
  let result = value
  const add = (field, detail) => {
    if (result === value) result = { ...value }
    result[field] = detail
  }
  const fields = ['message', 'warning', 'stockWarning', 'autoError']
  if (value.isCombo || Array.isArray(value.components)) fields.push('reason')
  for (const field of fields) {
    const detail = scoped.get(value[field]) ?? staticMessages.get(value[field])
    if (detail && !value[field + 'I18n']) add(field + 'I18n', detail)
  }
  for (const field of ['data', 'item', 'items', 'rows', 'catalog', 'combos', 'totals', 'lines']) {
    if (value[field] && typeof value[field] === 'object') {
      const next = describeResult(value[field], scoped)
      if (next !== value[field]) add(field, next)
    }
  }
  return result
}

function localizedError(value) {
  const detail = requests.getStore()?.get(value) ?? staticMessages.get(value)
  return detail ? resolveMessage(active, detail) : value
}

function handleIpc(ipc, channel, action) {
  ipc.handle(channel, (event, ...args) => requests.run(new Map(), async () => {
    const scoped = requests.getStore()
    try {
      return describeResult(await action(event, ...args), scoped)
    } catch (error) {
      const translated = localizedError(error.message)
      if (translated !== error.message) throw new Error(translated)
      throw error
    }
  }))
}

module.exports = { language, readLanguage, saveLanguage, text, nativeText, localizedError, handleIpc, describe }
