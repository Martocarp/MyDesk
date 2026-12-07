import { useSyncExternalStore } from 'react'
import { isLanguage, locale, message, resolveMessage, translate } from '@mydesk/catalog'

let active = 'es'
const listeners = new Set()
const subscribe = callback => {
  listeners.add(callback)
  return () => listeners.delete(callback)
}
export const language = () => active
export const useLanguage = () => useSyncExternalStore(subscribe, language)
export const dateLocale = () => locale(active)
export const t = (key, params, selectedLanguage = active) => translate(selectedLanguage, key, params)
export const plural = (key, count) => t(key + (count === 1 ? '.one' : '.other'), { count })
export { message }
export const display = value => resolveMessage(active, value)
export const responseMessage = (result, field = 'message') => result?.[field + 'I18n'] ?? result?.[field]

const dates = new Map()
export function formatDate(date, dateStyle, timeStyle) {
  const key = [active, dateStyle, timeStyle].join(':')
  if (!dates.has(key)) dates.set(key, new Intl.DateTimeFormat(dateLocale(), { dateStyle, timeStyle }))
  return dates.get(key).format(date)
}

function applyLanguage(value) {
  if (!isLanguage(value)) return
  active = value
  document.documentElement.lang = value
  for (const listener of listeners) listener()
}

export async function initializeLanguage() {
  if (window.mydesk) applyLanguage(await window.mydesk.getLanguage())
  else applyLanguage(localStorage.getItem('mydesk.language'))
}

export async function changeLanguage(value) {
  if (!isLanguage(value) || value === active) return true
  const previous = active
  applyLanguage(value)
  try {
    if (window.mydesk) {
      const result = await window.mydesk.setLanguage(value)
      if (!result.ok) throw new Error()
    } else localStorage.setItem('mydesk.language', value)
    return true
  } catch {
    if (active === value) applyLanguage(previous)
    return false
  }
}
