export function parseDecimal(value, decimals, { signed = false, digits = 10 } = {}) {
  const match = typeof value === 'string' && /^(-?)(\d+)(?:[.,](\d+))?$/.exec(value.trim())
  if (!match) return null
  const [, sign, whole, fraction = ''] = match
  if ((!signed && sign) || whole.length > digits || fraction.length > decimals) return null
  const scaled = Number(whole) * 10 ** decimals + Number(fraction.padEnd(decimals, '0'))
  return sign ? -scaled : scaled
}
