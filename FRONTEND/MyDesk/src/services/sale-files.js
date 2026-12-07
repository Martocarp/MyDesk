import { message } from '../i18n/language.js'
export const fileTypes = '.pdf,.png,.jpg,.jpeg'

export async function readSaleFile(file) {
  if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
    throw Object.assign(new Error(), { messageI18n: message('sale_files.choose_a_pdf_png_or_jpg_up_to_5_mb') })
  }
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
}

export async function readSaleFiles(files) {
  if (files.length > 5) {
    throw Object.assign(new Error(), { messageI18n: message('sale_files.choose_up_to_five_documents_of_5_mb_each') })
  }
  return Promise.all(files.map(readSaleFile))
}
