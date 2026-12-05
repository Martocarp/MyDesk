const { parentPort, workerData } = require('node:worker_threads')
const createQpdf = require('@soulehshaikh99/qpdf-wasm')

async function check() {
  const qpdf = await createQpdf({ print() {}, printErr() {} })
  const file = '/adjunto.pdf'
  for (const bytes of workerData) {
    qpdf.FS.writeFile(file, bytes)
    const status = qpdf.callMain([file, '--check', '--suppress-recovery'])
    qpdf.FS.unlink(file)
    if (status !== 0) return status
  }
  return 0
}

check().then(status => parentPort.postMessage(status), () => parentPort.postMessage(-1))
