const { isLanguage, locale, translate } = require('../../MyDesk-i18n/catalog.mjs')
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
function purchaseDocument({ business, order, lines }, language = 'es') {
  const selected = isLanguage(language) ? language : 'es'
  const label = (key, params) => escapeHtml(translate(selected, key, params))
  const date = new Intl.DateTimeFormat(locale(selected), { dateStyle: 'long' })
  const title = label('purchase_pdf.purchase_order_v1', { v1: order.id })
  const supplier = order.supplier
  const contact = [supplier.taxId && translate(selected, 'purchase_document.cuit_v1', { v1: supplier.taxId }), supplier.phone, supplier.email].filter(Boolean).map(escapeHtml).join(' · ')
  return `<!doctype html><html lang="${selected}"><meta charset="utf-8"><title>${title}</title>
    <style>body{font:13px system-ui,sans-serif;color:#17243c;margin:30px}h1{font-size:25px}h2{font-size:16px;margin-bottom:4px}
      table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border-bottom:1px solid #ccd5e6;padding:8px;text-align:left}
      th{background:#edf2ff}tr{break-inside:avoid}p{margin:4px 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}</style>
    <h1>${title}</h1><p>${date.format(new Date(order.createdAt.replace(' ', 'T') + 'Z'))}</p>
    <h2>${label('purchase_pdf.business')}</h2><p>${escapeHtml(business.name)} · ${escapeHtml(business.category)}</p>
    <h2>${label('purchase_pdf.supplier')}</h2><p>${escapeHtml(supplier.name)}${contact ? `\n${contact}` : ''}</p>
    <table><thead><tr><th>${label('purchase_pdf.product')}</th><th>${label('purchase_pdf.brand')}</th><th>${label('purchase_pdf.sku')}</th><th>${label('purchase_pdf.quantity_ordered')}</th></tr></thead><tbody>
      ${lines.map(row => `<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.brand)}</td><td>${escapeHtml(row.sku)}</td>
        <td>${quantity.format(row.quantity / 1000)}</td></tr>`).join('')}</tbody></table>
    ${order.note ? `<h2>${label('purchase_pdf.notes')}</h2><p>${escapeHtml(order.note)}</p>` : ''}</html>`
}

module.exports = { purchaseDocument }
