const { text } = require('../utils/i18n.cjs')

function createBusinessIpcScope(ipcMain) {
  const channels = []
  const running = new Set()
  let closing = false

  function handle(channel, action) {
    ipcMain.handle(channel, async (...args) => {
      if (closing) return { ok: false, messageI18n: { key: 'reset.processing', params: {} }, message: text('reset.processing') }
      const operation = Promise.resolve().then(() => action(...args))
      running.add(operation)
      try { return await operation } finally { running.delete(operation) }
    })
    channels.push(channel)
  }

  async function stop() {
    closing = true
    await Promise.allSettled(running)
    for (const channel of channels) ipcMain.removeHandler(channel)
  }

  return { handle, stop }
}

module.exports = { createBusinessIpcScope }
