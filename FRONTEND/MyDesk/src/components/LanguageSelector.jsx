import { useState } from 'react'
import { changeLanguage, t, useLanguage } from '../i18n/language.js'

export default function LanguageSelector({ access = false }) {
  const language = useLanguage()
  const [failed, setFailed] = useState(false)

  async function select(value) {
    setFailed(!await changeLanguage(value))
  }

  return <div className={access ? 'language-picker language-picker-access' : 'language-picker'}>
    <div className="language-options" role="group" aria-label={t('app.language')}>
      <button type="button" lang="es" aria-label="Español" aria-pressed={language === 'es'} onClick={() => select('es')}>ES</button>
      <button type="button" lang="en" aria-label="English" aria-pressed={language === 'en'} onClick={() => select('en')}>EN</button>
    </div>
    {failed && <small role="alert">{t('app.language_save_failed')}</small>}
  </div>
}
