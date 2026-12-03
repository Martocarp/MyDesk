export const fileTypes = '.pdf,.png,.jpg,.jpeg'

export async function readSaleFiles(files) {
  if (files.length > 5 || files.some(file => file.size > 5 * 1024 * 1024)) {
    throw new Error('Elegí hasta cinco documentos de 5 MB cada uno.')
  }
  return Promise.all(files.map(async file => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })))
}
