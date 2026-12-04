import { useEffect, useId, useRef, useState } from 'react'
import '../styles/Modal.css'

export default function Modal({ title, subtitle, compact, busy, warnOnChanges, onClose, children }) {
  const ref = useRef(null)
  const warningButton = useRef(null)
  const [previousFocus, setPreviousFocus] = useState(null)
  const [changed, setChanged] = useState(false)
  const [confirming, setConfirming] = useState(false)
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

  function resume() {
    setConfirming(false)
    requestAnimationFrame(() => previousFocus?.focus())
  }

  function requestClose() {
    if (busy) return
    if (confirming) resume()
    else if (warnOnChanges && changed) {
      setPreviousFocus(document.activeElement)
      setConfirming(true)
    } else onClose()
  }

  function markChanged() {
    setChanged(true)
  }

  return (
    <dialog ref={ref} className={`inventory-dialog app-modal${compact ? ' inventory-confirm' : ''}`} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); requestClose() }} onInputCapture={markChanged} onChangeCapture={markChanged}>
      <header className="inventory-dialog-header app-modal-header">
        <div><h2 id={titleId}>{title}</h2>{subtitle}</div>
        <button type="button" className="inventory-quiet app-modal-close" aria-label="Cerrar ventana" onClick={requestClose}
          disabled={busy || confirming}>×</button>
      </header>
      {confirming && <section className="app-modal-discard" aria-label="Cambios sin guardar">
        <p>Hay cambios sin guardar. ¿Querés descartarlos?</p>
        <div className="commercial-actions">
          <button ref={warningButton} type="button" className="inventory-secondary" onClick={resume}>Seguir editando</button>
          <button type="button" className="inventory-danger" onClick={onClose}>Descartar cambios</button>
        </div>
      </section>}
      <div className="app-modal-content" inert={confirming}>
        {typeof children === 'function' ? children(requestClose, markChanged) : children}
      </div>
    </dialog>
  )
}
