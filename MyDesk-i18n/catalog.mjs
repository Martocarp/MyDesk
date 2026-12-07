import es from './es.json' with { type: 'json' }
import en from './en.json' with { type: 'json' }

export const isLanguage = value => value === 'es' || value === 'en'
export const locale = language => language === 'en' ? 'en-AR' : 'es-AR'
export const message = (key, params = {}) => ({ key, params })

export function translate(language, key, params = {}) {
  const catalog = language === 'en' ? en : es
  const pattern = Object.hasOwn(catalog, key) ? catalog[key] : key
  return pattern.replace(/{{(\w+)}}/g, (token, name) => {
    if (!Object.hasOwn(params, name)) return token
    return String(resolveMessage(language, params[name]) ?? '')
  })
}

export function resolveMessage(language, value) {
  return value && typeof value === 'object' && Object.hasOwn(es, value.key) && value.params
    ? translate(language, value.key, value.params)
    : value
}

