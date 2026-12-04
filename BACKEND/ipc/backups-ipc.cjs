const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { ValidationError } = require('../validators/validation.cjs')
const { settings, setBackupDirectory, autoBackup, stageRestore, writeManualBackup } = require('../services/backups.cjs')

const filters = [{ name: 'Respaldo MyDesk', extensions: ['sqlite'] }]

function registerBackupsIpc(database, assertAccess, profile, repository) {
  let autoError = ''
  function runAutomatic() {
    try {
      autoBackup(database, profile)
      autoError = ''
    } catch (error) {
      autoError = 'Falló el respaldo automático. Revisá que la carpeta esté disponible.'
      console.error('Respaldo automático de MyDesk', error)
    }
  }
  runAutomatic()
  const schedule = setInterval(runAutomatic, 30 * 60 * 1000)
  schedule.unref()
  app.once('will-quit', () => clearInterval(schedule))

  function handle(channel, action) {
    ipcMain.handle(channel, async (event) => {
      assertAccess(event)
      try {
        return { ok: true, data: await action(BrowserWindow.fromWebContents(event.sender), () => assertAccess(event)) }
      } catch (error) {
        if (error instanceof ValidationError) return { ok: false, message: error.message }
        console.error('Respaldos de MyDesk', error)
        return { ok: false, message: 'No se pudo completar la operación. Revisá el archivo o la carpeta y reintentá.' }
      }
    })
  }

  handle('backup:get', () => ({ ...settings(profile), autoError }))
  handle('backup:directory', async (owner, assertCurrent) => {
    const result = await dialog.showOpenDialog(owner, { properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return { canceled: true }
    assertCurrent()
    const config = setBackupDirectory(profile, repository, result.filePaths[0])
    runAutomatic()
    return { ...config, autoError }
  })
  handle('backup:create', async (owner, assertCurrent) => {
    const result = await dialog.showSaveDialog(owner, { defaultPath: 'MyDesk-respaldo.sqlite', filters })
    if (result.canceled) return { canceled: true }
    assertCurrent()
    writeManualBackup(database, profile, repository, result.filePath)
    return { filePath: result.filePath }
  })
  handle('backup:restore', async (owner, assertCurrent) => {
    const result = await dialog.showOpenDialog(owner, { properties: ['openFile'], filters })
    if (result.canceled) return { canceled: true }
    const decision = await dialog.showMessageBox(owner, {
      type: 'warning', title: 'Restaurar respaldo', message: 'MyDesk se cerrará para restaurar el respaldo al volver a abrirlo.',
      detail: 'Antes de restaurar se guardará una copia de recuperación. Para ingresar usá la contraseña del respaldo.',
      buttons: ['Cancelar', 'Restaurar y cerrar'], defaultId: 0, cancelId: 0, noLink: true,
    })
    if (decision.response !== 1) return { canceled: true }
    assertCurrent()
    stageRestore(profile, result.filePaths[0])
    setImmediate(() => app.quit())
    return { pending: true }
  })
}

module.exports = { registerBackupsIpc }
