const { crc32, inflateSync } = require('node:zlib')

const maxSide = 4096
const maxPixels = 12_000_000
const dimensions = (width, height) => width > 0 && height > 0 && width <= maxSide && height <= maxSide && width * height <= maxPixels
const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }
const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] }
const interlaced = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]

function png(bytes) {
  if (bytes.length < 45 || bytes.readUInt32BE(8) !== 13 || bytes.toString('ascii', 12, 16) !== 'IHDR') return false
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  const [depth, color, compression, filter, interlace] = bytes.subarray(24, 29)
  if (!dimensions(width, height) || !depths[color]?.includes(depth) || compression || filter || interlace > 1) return false
  const data = []
  let ended = false
  let palette = false
  let afterData = false
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset)
    const end = offset + 8 + length
    if (end + 4 > bytes.length || crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) return false
    const type = bytes.toString('ascii', offset + 4, offset + 8)
    if (!/^[A-Za-z]{4}$/.test(type)) return false
    if (type === 'IHDR' && offset !== 8) return false
    if (type === 'PLTE') {
      if (palette || data.length || !length || length % 3 || length > 768) return false
      palette = true
    } else if (type === 'IDAT') {
      if (afterData || (color === 3 && !palette)) return false
      data.push(bytes.subarray(offset + 8, end))
    } else if (type === 'IEND') {
      ended = length === 0 && end + 4 === bytes.length
      break
    } else if (type !== 'IHDR' && /^[A-Z]/.test(type)) return false
    if (type !== 'IDAT' && data.length) afterData = true
    offset = end + 4
  }
  if (!ended || !data.length) return false
  const passes = (interlace ? interlaced : [[0, 0, 1, 1]]).flatMap(([x, y, dx, dy]) => {
    const columns = Math.ceil((width - x) / dx)
    const rows = Math.ceil((height - y) / dy)
    return columns > 0 && rows > 0 ? [{ rows, stride: 1 + Math.ceil(columns * channels[color] * depth / 8) }] : []
  })
  const size = passes.reduce((sum, pass) => sum + pass.rows * pass.stride, 0)
  const decoded = inflateSync(Buffer.concat(data), { maxOutputLength: size })
  if (decoded.length !== size) return false
  let offset = 0
  for (const { rows, stride } of passes) {
    for (let row = 0; row < rows; row++, offset += stride) if (decoded[offset] > 4) return false
  }
  return true
}

function jpeg(bytes) {
  let offset = 2
  let frame = false
  let scan = false
  let entropy = false
  let scanBytes = 0
  while (offset < bytes.length) {
    if (bytes[offset++] !== 255) {
      if (!entropy) return false
      scanBytes++
      continue
    }
    while (bytes[offset] === 255) offset++
    const marker = bytes[offset++]
    if (entropy && (marker === 0 || (marker >= 208 && marker <= 215))) {
      scanBytes++
      continue
    }
    if (entropy && !scanBytes) return false
    entropy = false
    if (marker === 217) return frame && scan && offset === bytes.length
    if (offset + 2 > bytes.length || marker === 0 || marker === 216) return false
    const length = bytes.readUInt16BE(offset)
    if (length < 2 || offset + length > bytes.length) return false
    if ([192, 193, 194].includes(marker)) {
      const components = bytes[offset + 7]
      if (frame || length < 11 || ![1, 3, 4].includes(components) || length !== 8 + components * 3 ||
        bytes[offset + 2] !== 8 || !dimensions(bytes.readUInt16BE(offset + 5), bytes.readUInt16BE(offset + 3))) return false
      frame = true
    }
    if (marker === 218) {
      const components = bytes[offset + 2]
      if (!frame || !components || length !== 6 + components * 2) return false
      scan = entropy = true
      scanBytes = 0
    }
    offset += length
  }
  return false
}

function validAttachment(format, bytes) {
  try {
    if (format === 'png') return png(bytes)
    if (format === 'jpg') return jpeg(bytes)
    return false
  } catch {
    return false
  }
}

module.exports = { validAttachment }
