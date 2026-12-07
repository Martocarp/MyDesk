import { t, useLanguage } from '../i18n/language.js'
import { useEffect, useId, useRef, useState } from 'react'
import LanguageSelector from './LanguageSelector.jsx'
import '../styles/Modal.css'

export default function Modal({ title, subtitle, compact, busy, warnOnChanges, onClose, children }) {
  useLanguage()
  const ref = useRef(null)
  const warningButton = useRef(null)
  const [previousFocus, setPreviousFocus] = useState(null)
  const [changed, setChanged] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [closing, setClosing] = useState(false)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (confirming) warningButton.current?.focus()
  }, [confirming])

  useEffect(() => {
    if (!closing) return
    const timer = setTimeout(onClose, 150)
    return () => clearTimeout(timer)
  }, [closing, onClose])

  function resume() {
    setConfirming(false)
    requestAnimationFrame(() => previousFocus?.focus())
  }

  function requestClose() {
    if (busy || closing) return
    if (confirming) resume()
    else if (warnOnChanges && changed) {
      setPreviousFocus(document.activeElement)
      setConfirming(true)
    } else if (document.hidden || !document.hasFocus() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) onClose()
    else setClosing(true)
  }

  function markChanged() {
    setChanged(true)
  }

  return (
    <dialog ref={ref} className={`inventory-dialog app-modal${compact ? ' inventory-confirm' : ''}`} aria-labelledby={titleId} data-closing={closing || undefined}
      onCancel={event => { event.preventDefault(); requestClose() }} onInputCapture={markChanged} onChangeCapture={markChanged}>
      <header className="inventory-dialog-header app-modal-header">
        <div><h2 id={titleId}>{title}</h2>{subtitle}</div>
        <div className="app-modal-controls" inert={closing}>
          <LanguageSelector />
          <button type="button" className="inventory-quiet app-modal-close" aria-label={t('modal.close_window')} onClick={requestClose}
            disabled={busy || confirming}>×</button>
        </div>
      </header>
      {confirming && <section className="app-modal-discard" aria-label={t('modal.unsaved_changes')}>
        <p>{t('modal.there_are_unsaved_changes_discard_them')}</p>
        <div className="commercial-actions">
          <button ref={warningButton} type="button" className="inventory-secondary" onClick={resume}>{t('modal.keep_editing')}</button>
          <button type="button" className="inventory-danger" onClick={onClose}>{t('modal.discard_changes')}</button>
        </div>
      </section>}
      <div className="app-modal-content" inert={confirming || closing}>
        {typeof children === 'function' ? children(requestClose, markChanged) : children}
      </div>
    </dialog>
  )
}
