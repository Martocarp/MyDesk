const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 })
const date = new Intl.DateTimeFormat('es-AR', { dateStyle: 'long' })

function purchaseDocument({ business, order, lines }) {
  const supplier = order.supplier
  const contact = [supplier.taxId && `CUIT ${supplier.taxId}`, supplier.phone, supplier.email].filter(Boolean).map(escapeHtml).join(' · ')
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Orden de compra #${order.id}</title>
    <style>body{font:13px system-ui,sans-serif;color:#17243c;margin:30px}h1{font-size:25px}h2{font-size:16px;margin-bottom:4px}
      table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border-bottom:1px solid #ccd5e6;padding:8px;text-align:left}
      th{background:#edf2ff}tr{break-inside:avoid}p{margin:4px 0 12px;white-space:pre-wrap;overflow-wrap:anywhere}</style>
    <h1>Orden de compra #${order.id}</h1><p>${date.format(new Date(order.createdAt.replace(' ', 'T') + 'Z'))}</p>
    <h2>Comercio</h2><p>${escapeHtml(business.name)} · ${escapeHtml(business.category)}</p>
    <h2>Proveedor</h2><p>${escapeHtml(supplier.name)}${contact ? `\n${contact}` : ''}</p>
    <table><thead><tr><th>Producto</th><th>Marca</th><th>SKU</th><th>Cantidad solicitada</th></tr></thead><tbody>
      ${lines.map(row => `<tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.brand)}</td><td>${escapeHtml(row.sku)}</td>
        <td>${quantity.format(row.quantity / 1000)}</td></tr>`).join('')}</tbody></table>
    ${order.note ? `<h2>Observaciones</h2><p>${escapeHtml(order.note)}</p>` : ''}</html>`
}

module.exports = { purchaseDocument }
