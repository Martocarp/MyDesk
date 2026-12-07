const { text, nativeText, handleIpc } = require('../utils/i18n.cjs')
const { app, BrowserWindow, dialog } = require('electron')
const { ValidationError } = require('../validators/validation.cjs')
const { settings, setBackupDirectory, autoBackup, stageRestore, writeManualBackup } = require('../services/backups.cjs')

const filters = () => [{ name: nativeText('backups.mydesk_backup'), extensions: ['sqlite'] }]

function registerBackupsIpc(ipc, database, assertAccess, profile, repository) {
  let autoError = ''
  function runAutomatic() {
    try {
      autoBackup(database, profile)
      autoError = ''
    } catch (error) {
      autoError = text('backups.automatic_backup_failed_check_that_the_folder_is_available')
      console.error(text('backups.mydesk_automatic_backup'), error)
    }
  }
  runAutomatic()
  const schedule = setInterval(runAutomatic, 30 * 60 * 1000)
  schedule.unref()

  function handle(channel, action) {
    handleIpc(ipc, channel, async (event) => {
      assertAccess(event)
      try {
        return { ok: true, data: await action(BrowserWindow.fromWebContents(event.sender), () => assertAccess(event)) }
      } catch (error) {
        if (error instanceof ValidationError) return { ok: false, message: error.message }
        console.error(text('backups.mydesk_backups'), error)
        return { ok: false, message: text('backups.could_not_complete_the_operation_check_the_file_or_folder_and_try_again') }
      }
    })
  }

  handle('backup:get', () => ({ ...settings(profile), autoError }))
  handle('backup:directory', async (owner, assertCurrent) => {
    const result = await dialog.showOpenDialog(owner, { buttonLabel: nativeText('backupsettings.choose_folder'), properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return { canceled: true }
    assertCurrent()
    const config = setBackupDirectory(profile, repository, result.filePaths[0])
    runAutomatic()
    return { ...config, autoError }
  })
  handle('backup:create', async (owner, assertCurrent) => {
    const result = await dialog.showSaveDialog(owner, {
      title: nativeText('backupsettings.create_backup'), buttonLabel: nativeText('backupsettings.create_backup'),
      defaultPath: nativeText('backups.mydesk_backup_sqlite'), filters: filters(),
    })
    if (result.canceled) return { canceled: true }
    assertCurrent()
    writeManualBackup(database, profile, repository, result.filePath)
    return { filePath: result.filePath }
  })
  handle('backup:restore', async (owner, assertCurrent) => {
    const result = await dialog.showOpenDialog(owner, {
      title: nativeText('backups.restore_backup'), buttonLabel: nativeText('backups.restore_backup'),
      properties: ['openFile'], filters: filters(),
    })
    if (result.canceled) return { canceled: true }
    const decision = await dialog.showMessageBox(owner, {
      type: 'warning', title: nativeText('backups.restore_backup'), message: nativeText('backups.mydesk_will_close_and_restore_the_backup_when_reopened'),
      detail: nativeText('backups.a_recovery_copy_will_be_saved_before_restoring_sign_in_with_the_backup_pass'),
      buttons: [nativeText('common.cancel'), nativeText('backups.restore_and_close')], defaultId: 0, cancelId: 0, noLink: true,
    })
    if (decision.response !== 1) return { canceled: true }
    assertCurrent()
    stageRestore(profile, result.filePaths[0])
    setImmediate(() => app.quit())
    return { pending: true }
  })
  return () => clearInterval(schedule)
}

module.exports = { registerBackupsIpc }
