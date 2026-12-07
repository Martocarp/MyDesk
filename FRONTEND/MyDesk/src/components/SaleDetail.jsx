import { paymentLabel } from '../i18n/labels.js'
import { message, t, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useRef, useState } from 'react'
import Modal from './Modal.jsx'
import ComboContents from './ComboContents.jsx'
import { money, percent, quantity, saleStatus, statusNames, timestamp } from '../utils/commercial.js'
import { fileTypes, readSaleFiles } from '../services/sale-files.js'


export default function SaleDetail({ id, cashOpen, businessName, onClose, onPayment, onChange }) {
  useLanguage()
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
      else setError(responseMessage(result))
    }).catch(() => { if (current) setError(message('saledetail.could_not_load_the_sale')) })
    return () => { current = false }
  }, [id])

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const reason = fields.get('reason')?.trim()
    if (action === 'cancel' && !reason) { setError(message('saledetail.enter_the_cancellation_reason')); return }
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
      if (!result.ok) { setError(responseMessage(result)); return }
      setSale(action === 'cancel' ? result.data : { ...sale, documents: result.data })
      setAction(null)
      onChange()
    } catch (error) {
      setError(error.messageI18n ?? message('backupsettings.could_not_complete_the_operation'))
    } finally { setBusy(false) }
  }

  async function documentAction(document, invoke, previewImage = false) {
    setBusy(true)
    setError('')
    try {
      const result = await invoke(document.id)
      if (!result.ok) { setError(responseMessage(result)); return }
      if (previewImage) {
        const type = document.name.endsWith('.png') ? 'image/png' : 'image/jpeg'
        const reader = new FileReader()
        reader.onload = () => setPreview({ url: reader.result, name: document.name })
        reader.readAsDataURL(new Blob([result.data.bytes], { type }))
      }
    } catch { setError(message('saledetail.could_not_access_the_file_if_you_are_saving_it_choose_a_new_file')) }
    finally { setBusy(false) }
  }

  return (
    <Modal title={t('saledetail.receipt_v1', { v1: id })} busy={busy} onClose={onClose} warnOnChanges={Boolean(action)}
      subtitle={sale && <p className="inventory-meta"><strong>{businessName}</strong> · {timestamp(sale.createdAt)} · {statusNames()[saleStatus(sale)]}</p>}>
      {requestClose => <>
        <div className="inventory-dialog-body sale-ticket">
          {error && <p role="alert" className="inventory-error">{display(error)}</p>}
          {!sale && !error && <p role="status">{t('saledetail.loading_sale')}</p>}
          {sale && <>
            <section><h3>{t('saledetail.general_information')}</h3><p>{t('saledetail.customer') + ' '}{sale.debtor || t('saledetail.walk_in_customer')}</p>
              {sale.cancelReason && <p>{t('saledetail.cancellation_reason') + ' '}{sale.cancelReason}{sale.settlementPending && t('saledetail.settlement_pending')}</p>}
            </section>
            <section><h3>{t('common.products')}</h3>
              <table className="transaction-table">
                <thead><tr><th>{t('common.product')}</th><th>{t('saledetail.qty')}</th><th>{t('saledetail.unit_price')}</th><th>{t('saledetail.subtotal')}</th></tr></thead>
                <tbody>{sale.lines.map(line => <tr key={line.itemId}>
                  <td>{line.name}{line.combo && <><small className="sale-accent">{' ' + t('saledetail.bundle')}</small>
                    <ComboContents components={line.combo.components} /></>}
                    {line.variant && ` · ${line.variant}`}{line.brand && <> - <span className="product-brand">{line.brand}</span></>}</td>
                  <td>{quantity(line.quantity)}</td><td>{money(line.price)}</td><td>{money(line.subtotal)}</td>
                </tr>)}</tbody>
              </table>
            </section>
            <section><h3>{t('saledetail.amounts')}</h3>
              <dl className="commercial-grid commercial-totals">
                {[
                  [t('saledetail.subtotal'), sale.subtotal], [t('common.discount'), sale.discount], [t('saledetail.initial_surcharge'), sale.surcharge],
                  [t('saledetail.sale_total'), sale.total], [sale.canceledAt ? t('saledetail.historically_collected') : t('saledetail.collected'), sale.paid],
                  ...(sale.canceledAt ? [[t('saledetail.balance_at_cancellation'), sale.balanceAtCancellation], [t('saledetail.collectible_balance'), sale.balance]]
                    : [[t('common.pending'), sale.balance]]),
                ].map(([label, amount]) => <div key={label}><dt>{label}</dt><dd className={label === t('saledetail.sale_total') ? 'sale-accent' : ''}>{money(amount)}</dd></div>)}
              </dl>
              {sale.payments.length > 0 && <ul className="commercial-list">{sale.payments.map(payment => <li key={payment.id}>
                <strong>{paymentLabel(payment)} · {money(payment.amount)}</strong>
                <small className="commercial-muted"> · {timestamp(payment.createdAt)}{payment.kind === 'debt_payment' && t('saledetail.subsequent_payment')}
                  {payment.rate > 0 && t('saledetail.surcharge_v1_v2', { v1: percent(payment.rate), v2: money(payment.surcharge) })}</small>
              </li>)}</ul>}
            </section>
            <section><h3>{t('saledetail.documents')}</h3>
              {!sale.documents.length && !sale.payments.some(payment => payment.attachmentName) && <p className="commercial-muted">{t('saledetail.no_attached_documents')}</p>}
              <ul className="commercial-list">
                {sale.documents.map(doc => <li key={doc.id} className="sale-document">
                  <div><strong>{doc.name}</strong><small>{timestamp(doc.createdAt)}</small></div>
                  {doc.name.endsWith('.pdf')
                    ? <button type="button" className="inventory-quiet" disabled={busy} onClick={() => documentAction(doc, window.mydesk.openSalePdf)}>{t('saledetail.save_and_open_pdf')}</button>
                    : <button type="button" className="inventory-quiet" disabled={busy}
                      onClick={() => documentAction(doc, window.mydesk.previewSaleDocument, true)}>{t('saledetail.view_image')}</button>}
                  <button type="button" className="inventory-quiet" disabled={busy} onClick={() => documentAction(doc, window.mydesk.saveSaleDocument)}>{t('saledetail.save_copy')}</button>
                </li>)}
                {sale.payments.filter(payment => payment.attachmentName).map(payment => <li key={`p${payment.id}`} className="sale-document">
                  <div><strong>{payment.attachmentName}</strong><small>{timestamp(payment.createdAt)}{' ' + t('saledetail.payment_receipt')}</small></div>
                  {payment.attachmentName.endsWith('.pdf') && <button type="button" className="inventory-quiet" disabled={busy}
                    onClick={() => documentAction(payment, window.mydesk.openPaymentPdf)}>{t('saledetail.save_and_open_pdf')}</button>}
                  <button type="button" className="inventory-quiet" disabled={busy}
                    onClick={() => documentAction(payment, window.mydesk.savePaymentAttachment)}>{t('saledetail.save_copy')}</button>
                </li>)}
              </ul>
              {preview && <div><img className="sale-document-preview" src={preview.url} alt={preview.name} />
                <button type="button" className="inventory-quiet" onClick={() => setPreview(null)}>{t('saledetail.close_image')}</button></div>}
              {!action && <button type="button" className="inventory-secondary" onClick={() => { operationKey.current = null; setAction('attach') }}>{t('saledetail.add_documents')}</button>}
            </section>
            {sale.note && <section><h3>{t('common.notes')}</h3><p>{sale.note}</p></section>}
            {action && <form className="commercial-form sale-detail-action" onSubmit={submit}>
              {action === 'attach' ? <label className="inventory-field">{t('saledetail.pdf_or_images')}<input name="documents" type="file" accept={fileTypes} multiple required disabled={busy} /></label>
                : <label className="inventory-field">{t('saledetail.cancellation_reason_2')}<textarea name="reason" placeholder={t('saledetail.enter_the_cancellation_reason_2')} maxLength={250} required disabled={busy} /></label>}
              <div className="commercial-actions">
                <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setError(''); setAction(null) }}>{t('saledetail.cancel_action')}</button>
                <button type="submit" className={action === 'cancel' ? 'inventory-danger' : 'primary-button'} disabled={busy}>
                  {action === 'cancel' ? t('saledetail.confirm_cancellation') : t('saledetail.save_documents')}
                </button>
              </div>
            </form>}
          </>}
        </div>
        <footer className="inventory-dialog-footer">
          {sale && !sale.canceledAt && !action && <>
            <button type="button" className="inventory-secondary" disabled={busy} onClick={() => { setError(''); setAction('cancel') }}>{t('saledetail.cancel_sale')}</button>
            {sale.balance > 0 && <button type="button" className="primary-button" disabled={!cashOpen || busy} onClick={() => onPayment(sale)}>{t('saledetail.collect_debt')}</button>}
          </>}
          <button type="button" className="inventory-secondary" disabled={busy} onClick={requestClose}>{t('common.close')}</button>
        </footer>
      </>}
    </Modal>
  )
}
