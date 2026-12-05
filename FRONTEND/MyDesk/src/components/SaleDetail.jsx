import { useEffect, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import ComboContents from './ComboContents.jsx'
import { methods, money, percent, quantity, saleStatus, statusNames, timestamp } from '../utils/commercial.js'
import { fileTypes, readSaleFiles } from '../services/sale-files.js'

const methodNames = Object.fromEntries(methods)

export default function SaleDetail({ id, cashOpen, businessName, onClose, onPayment, onChange }) {
  const [sale, setSale] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [action, setAction] = useState(null)
  const [preview, setPreview] = useState(null)
  const operationKey = useRef(null)

  useEffect(() => {
    let current = true
    window.mydesk.getSaleDetail({ id }).then(result => {
      if (!current) return
      if (result.ok) setSale(result.data)
      else setError(result.message)
    }).catch(() => { if (current) setError('No se pudo consultar la venta.') })
    return () => { current = false }
  }, [id])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const reason = fields.get('reason')?.trim()
    if (action === 'cancel' && !reason) { setError('Completá el motivo de anulación.'); return }
    setBusy(true)
    setError('')
    try {
      let result
      if (action === 'cancel') result = await window.mydesk.cancelSale({ saleId: id, reason })
      else {
        const documents = await readSaleFiles(fields.getAll('documents').filter(file => file.name))
        operationKey.current ??= crypto.randomUUID()
        result = await window.mydesk.addSaleDocuments({ saleId: id, operationKey: operationKey.current, documents })
      }
      if (!result.ok) { setError(result.message); return }
      setSale(action === 'cancel' ? result.data : { ...sale, documents: result.data })
      setAction(null)
      onChange()
    } catch (error) {
      setError(error.message.startsWith('Elegí') ? error.message : 'No se pudo completar la operación.')
    } finally { setBusy(false) }
  }

  async function documentAction(document, invoke, previewImage = false) {
    setBusy(true)
    setError('')
    try {
      const result = await invoke(document.id)
      if (!result.ok) { setError(result.message); return }
      if (previewImage) {
        const type = document.name.endsWith('.png') ? 'image/png' : 'image/jpeg'
        const reader = new FileReader()
        reader.onload = () => setPreview({ url: reader.result, name: document.name })
        reader.readAsDataURL(new Blob([result.data.bytes], { type }))
      }
    } catch { setError('No se pudo consultar el archivo. Si lo estás guardando, elegí un archivo nuevo.') }
    finally { setBusy(false) }
  }

  return (
    <Modal title={`Ticket #${id}`} busy={busy} onClose={onClose} warnOnChanges={Boolean(action)}
      subtitle={sale && <p className="inventory-meta"><strong>{businessName}</strong> · {timestamp(sale.createdAt)} · {statusNames[saleStatus(sale)]}</p>}>
      {requestClose => <>
        <div className="inventory-dialog-body sale-ticket">
          {error && <p role="alert" className="inventory-error">{error}</p>}
          {!sale && !error && <p role="status">Consultando la venta…</p>}
          {sale && <>
            <section><h3>Información general</h3><p>Cliente · {sale.debtor || 'Consumidor final'}</p>
              {sale.cancelReason && <p>Motivo de anulación · {sale.cancelReason}{sale.settlementPending && ' · Regularización pendiente'}</p>}
            </section>
            <section><h3>Productos</h3>
              <table className="transaction-table">
                <thead><tr><th>Producto</th><th>Cant.</th><th>Precio unitario</th><th>Subtotal</th></tr></thead>
                <tbody>{sale.lines.map(line => <tr key={line.itemId}>
                  <td>{line.name}{line.combo && <><small className="sale-accent"> · COMBO</small>
                    <ComboContents components={line.combo.components} /></>}
                    {line.variant && ` · ${line.variant}`}{line.brand && <> - <span className="product-brand">{line.brand}</span></>}</td>
                  <td>{quantity(line.quantity)}</td><td>{money(line.price)}</td><td>{money(line.subtotal)}</td>
                </tr>)}</tbody>
              </table>
            </section>
            <section><h3>Importes</h3>
              <dl className="commercial-grid commercial-totals">
                {[
                  ['Subtotal', sale.subtotal], ['Descuento', sale.discount], ['Recargo inicial', sale.surcharge],
                  ['Total de la venta', sale.total], [sale.canceledAt ? 'Cobrado históricamente' : 'Cobrado', sale.paid],
                  ...(sale.canceledAt ? [['Saldo al anular', sale.balanceAtCancellation], ['Saldo cobrable', sale.balance]]
                    : [['Pendiente', sale.balance]]),
                ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd className={label === 'Total de la venta' ? 'sale-accent' : ''}>{money(amount)}</dd></div>)}
              </dl>
              {sale.payments.length > 0 && <ul className="commercial-list">{sale.payments.map(payment => <li key={payment.id}>
                <strong>{payment.methodName ?? methodNames[payment.method]} · {money(payment.amount)}</strong>
                <small className="commercial-muted"> · {timestamp(payment.createdAt)}{payment.kind === 'debt_payment' && ' · Cobro posterior'}
                  {payment.rate > 0 && ` · Recargo ${percent(payment.rate)} (${money(payment.surcharge)})`}</small>
              </li>)}</ul>}
            </section>
            <section><h3>Documentación</h3>
              {!sale.documents.length && !sale.payments.some(payment => payment.attachmentName) && <p className="commercial-muted">Sin documentos adjuntos.</p>}
              <ul className="commercial-list">
                {sale.documents.map(doc => <li key={doc.id} className="sale-document">
                  <div><strong>{doc.name}</strong><small>{timestamp(doc.createdAt)}</small></div>
                  {doc.name.endsWith('.pdf')
                    ? <button type="button" className="inventory-quiet" disabled={busy} onClick={() => documentAction(doc, window.mydesk.openSalePdf)}>Guardar y abrir PDF</button>
                    : <button type="button" className="inventory-quiet" disabled={busy}
                      onClick={() => documentAction(doc, window.mydesk.previewSaleDocument, true)}>Ver imagen</button>}
                  <button type="button" className="inventory-quiet" disabled={busy} onClick={() => documentAction(doc, window.mydesk.saveSaleDocument)}>Guardar copia</button>
                </li>)}
                {sale.payments.filter(payment => payment.attachmentName).map(payment => <li key={`p${payment.id}`} className="sale-document">
                  <div><strong>{payment.attachmentName}</strong><small>{timestamp(payment.createdAt)} · Comprobante de pago</small></div>
                  {payment.attachmentName.endsWith('.pdf') && <button type="button" className="inventory-quiet" disabled={busy}
                    onClick={() => documentAction(payment, window.mydesk.openPaymentPdf)}>Guardar y abrir PDF</button>}
                  <button type="button" className="inventory-quiet" disabled={busy}
                    onClick={() => documentAction(payment, window.mydesk.savePaymentAttachment)}>Guardar copia</button>
                </li>)}
              </ul>
              {preview && <div><img className="sale-document-preview" src={preview.url} alt={preview.name} />
                <button type="button" className="inventory-quiet" onClick={() => setPreview(null)}>Cerrar imagen</button></div>}
              {!action && <button type="button" className="inventory-secondary" onClick={() => { operationKey.current = null; setAction('attach') }}>Agregar documentos</button>}
            </section>
            {sale.note && <section><h3>Observaciones</h3><p>{sale.note}</p></section>}
            {action && <form className="commercial-form sale-detail-action" onSubmit={submit}>
              {action === 'attach' ? <label className="inventory-field">PDF o imágenes<input name="documents" type="file" accept={fileTypes} multiple required disabled={busy} /></label>
                : <label className="inventory-field">Motivo de anulación<textarea name="reason" placeholder="Escribí el motivo de anulación" maxLength={250} required disabled={busy} /></label>}
              <div className="commercial-actions">
                <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setError(''); setAction(null) }}>Cancelar acción</button>
                <button type="submit" className={action === 'cancel' ? 'inventory-danger' : 'primary-button'} disabled={busy}>
                  {action === 'cancel' ? 'Confirmar anulación' : 'Guardar documentos'}
                </button>
              </div>
            </form>}
          </>}
        </div>
        <footer className="inventory-dialog-footer">
          {sale && !sale.canceledAt && !action && <>
            <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setError(''); setAction('cancel') }}>Anular venta</button>
            {sale.balance > 0 && <button type="button" className="primary-button" disabled={!cashOpen || busy} onClick={() => onPayment(sale)}>Cobrar deuda</button>}
          </>}
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>Cerrar</button>
        </footer>
      </>}
    </Modal>
  )
}
