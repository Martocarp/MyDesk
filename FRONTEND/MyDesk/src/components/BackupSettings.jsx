import { t, message, useLanguage, display, responseMessage } from '../i18n/language.js'
import { useEffect, useState } from 'react'

export default function BackupSettings() {
  useLanguage()
  const [configuration, setConfiguration] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    let current = true
    window.mydesk.getBackupSettings().then(result => {
      if (!current) return
      if (result.ok) setConfiguration(result.data)
      else setFeedback(result)
    }).catch(() => { if (current) setFeedback({ ok: false, message: message('backupsettings.could_not_load_backup_settings') }) })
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
        setFeedback({ ok: true, message: message('backupsettings.backup_folder_updated') })
      } else if (action === 'createBackup') {
        setFeedback({ ok: true, message: message('backupsettings.backup_saved') })
      }
    } catch {
      setFeedback({ ok: false, message: message('backupsettings.could_not_complete_the_operation') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-panel" aria-labelledby="backup-heading">
      <h2 id="backup-heading">{t('backupsettings.backups')}</h2>
      <p className="settings-note">{configuration?.directory
        ? t('backupsettings.daily_backup_while_mydesk_is_open_v1', { v1: configuration.directory })
        : t('backupsettings.choose_an_external_folder_to_enable_daily_backups')}</p>
      {configuration?.autoError && <p className="access-error" role="alert">{display(responseMessage(configuration, 'autoError'))}</p>}
      {feedback && <p className={feedback.ok ? 'settings-success' : 'access-error'}
        role={feedback.ok ? 'status' : 'alert'}>{display(responseMessage(feedback))}</p>}
      <div className="settings-actions">
        <button type="button" className="inventory-secondary" disabled={busy} onClick={() => act('setBackupDirectory')}>{t('backupsettings.choose_folder')}</button>
        <button type="button" className="inventory-secondary" disabled={busy} onClick={() => act('restoreBackup')}>{t('backups.restore_backup')}</button>
        <button type="button" className="primary-button" disabled={busy} onClick={() => act('createBackup')}>{t('backupsettings.create_backup')}</button>
      </div>
    </section>
  )
}
