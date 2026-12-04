import { useEffect, useState } from 'react'

export default function BackupSettings() {
  const [configuration, setConfiguration] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    let current = true
    window.mydesk.getBackupSettings().then(result => {
      if (!current) return
      if (result.ok) setConfiguration(result.data)
      else setFeedback(result)
    }).catch(() => { if (current) setFeedback({ ok: false, message: 'No se pudo consultar la configuración de respaldos.' }) })
    return () => { current = false }
  }, [])

  async function act(action) {
    if (busy) return
    setBusy(true)
    setFeedback(null)
    try {
      const result = await window.mydesk[action]()
      if (!result.ok) { setFeedback(result); return }
      if (result.data.canceled) return
      if (action === 'setBackupDirectory') {
        setConfiguration(result.data)
        setFeedback({ ok: true, message: 'Carpeta de respaldos actualizada.' })
      } else if (action === 'createBackup') {
        setFeedback({ ok: true, message: 'Respaldo guardado.' })
      }
    } catch {
      setFeedback({ ok: false, message: 'No se pudo completar la operación.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-panel" aria-labelledby="backup-heading">
      <h2 id="backup-heading">Respaldos</h2>
      <p className="settings-note">{configuration?.directory
        ? `Copia diaria con MyDesk abierto · ${configuration.directory}`
        : 'Elegí una carpeta externa para activar la copia diaria.'}</p>
      {configuration?.autoError && <p className="access-error" role="alert">{configuration.autoError}</p>}
      {feedback && <p className={feedback.ok ? 'settings-success' : 'access-error'}
        role={feedback.ok ? 'status' : 'alert'}>{feedback.message}</p>}
      <div className="settings-actions">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={() => act('setBackupDirectory')}>Elegir carpeta</button>
        <button type="button" className="inventory-secondary" disabled={busy} onClick={() => act('restoreBackup')}>Restaurar respaldo</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => act('createBackup')}>Crear respaldo</button>
      </div>
    </section>
  )
}
