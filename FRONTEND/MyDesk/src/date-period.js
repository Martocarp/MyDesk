export const localDate = date => [
  String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0'),
].join('-')

export function presetPeriod(preset, now = new Date()) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const day = now.getDate()
  const date = (monthIndex, dayIndex) => localDate(new Date(year, monthIndex, dayIndex))
  const today = date(month, day)
  switch (preset) {
    case 'yesterday': return { preset, from: date(month, day - 1), to: date(month, day - 1) }
    case 'week': return { preset, from: date(month, day - 6), to: today }
    case 'month': return { preset, from: date(month, 1), to: today }
    case 'previous': return { preset, from: date(month - 1, 1), to: date(month, 0) }
    default: return { preset, from: today, to: today }
  }
}
