import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/index.css'
import App from './App.jsx'
import { t } from './i18n/language.js'

const localizedFields = new WeakSet()
document.addEventListener('invalid', ({ target }) => {
  if (!target.validity || target.validity.customError && !localizedFields.has(target)) return
  target.setCustomValidity('')
  const { valueMissing, tooShort, tooLong, valid } = target.validity
  if (valid) return
  const key = valueMissing ? 'form.required' : tooShort ? 'form.too_short' : tooLong ? 'form.too_long' : 'form.invalid'
  target.setCustomValidity(t(key, { min: target.minLength, max: target.maxLength }))
  localizedFields.add(target)
}, true)

function clearValidation({ target }) {
  if (localizedFields.delete(target)) target.setCustomValidity('')
}
document.addEventListener('input', clearValidation, true)
document.addEventListener('change', clearValidation, true)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
