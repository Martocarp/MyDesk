export const fileTypes = '.pdf,.png,.jpg,.jpeg'

export async function readSaleFile(file) {
  if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw new Error('Elegí un PDF, PNG o JPG de hasta 5 MB.')
  }
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
}

export async function readSaleFiles(files) {
  if (files.length > 5) {
    throw new Error('Elegí hasta cinco documentos de 5 MB cada uno.')
  }
  return Promise.all(files.map(readSaleFile))
}
