const test = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const es = require('../../MyDesk-i18n/es.json')
const en = require('../../MyDesk-i18n/en.json')
const { message, resolveMessage, translate } = require('../../MyDesk-i18n/catalog.mjs')
const { handleIpc, language, readLanguage, saveLanguage, text } = require('../utils/i18n.cjs')
const { purchaseDocument } = require('../utils/purchase-document.cjs')

test('los catálogos planos tienen las mismas claves, variables y traducciones completas', () => {
  const placeholders = value => [...new Set(value.match(/{{\w+}}/g))].sort()
  const original = require('../../MyDesk-i18n/translation-map.json')
  assert.deepEqual(Object.keys(es).sort(), Object.keys(en).sort())
  for (const key of Object.keys(original.entries)) assert.ok(Object.hasOwn(es, key), key)
  for (const [key, value] of Object.entries(es)) {
    assert.ok(value.trim() && en[key].trim(), key)
    assert.deepEqual(placeholders(value), placeholders(en[key]), key)
  }
  assert.equal(translate('en', 'inventory.edit_product_named', { name: 'Caja {{v1}}' }), 'Edit product Caja {{v1}}')
})

test('IPC conserva los textos del contrato y expone mensajes parametrizados sin cambiar datos', async () => {
  let invoke
  const ipc = { handle: (_channel, handler) => { invoke = handler } }
  handleIpc(ipc, 'test', async (_event, id) => {
    await Promise.resolve()
    const notice = text('history.sale_v1_recorded', { v1: id })
    return { ok: true, message: notice, data: { name: notice, reason: notice } }
  })
  const result = await invoke({}, 19)
  assert.equal(result.message, 'Venta #19 registrada.')
  assert.deepEqual(result.messageI18n, message('history.sale_v1_recorded', { v1: 19 }))
  assert.equal(resolveMessage('en', result.messageI18n), 'Sale #19 recorded.')
  assert.deepEqual(result.data, { name: result.message, reason: result.message })
})

test('la preferencia de idioma admite solo ES y EN y persiste en un perfil aislado', t => {
  const profile = mkdtempSync(join(tmpdir(), 'mydesk-i18n-'))
  t.after(() => {
    rmSync(profile, { recursive: true, force: true })
    readLanguage(profile)
  })
  readLanguage(profile)
  assert.equal(language(), 'es')
  assert.deepEqual(saveLanguage('en'), { ok: true })
  assert.deepEqual(saveLanguage('fr'), { ok: false })
  readLanguage(profile)
  assert.equal(language(), 'en')
  assert.deepEqual(saveLanguage('es'), { ok: true })
  readLanguage(profile)
  assert.equal(language(), 'es')
})

test('los pedidos en PDF cambian sus etiquetas y escapan los nombres sin traducirlos', () => {
  const payload = {
    business: { name: 'Ventas <QA>', category: 'Caja' },
    order: { id: 19, supplier: { name: 'Inventario & Caja' }, createdAt: '2026-12-07 12:00:00' },
    lines: [{ name: 'Historial', sku: 'CAJA', quantity: 1500 }],
  }
  assert.match(purchaseDocument(payload), /<html lang="es">[\s\S]*Orden de compra #19/)
  const document = purchaseDocument(payload, 'en')
  assert.match(document, /<html lang="en">[\s\S]*Purchase order #19/)
  assert.match(document, /Ventas &lt;QA&gt; · Caja/)
  assert.match(document, /Inventario &amp; Caja/)
  assert.match(document, /<td>Historial<\/td>[\s\S]*<td>1,5<\/td>/)
})
