import { message, t, useLanguage, display } from '../i18n/language.js'
import { useState } from 'react'
import { presetPeriod } from '../utils/date-period.js'

const presets = () => ([
  ['today', t('datefilter.today')], ['yesterday', t('datefilter.yesterday')], ['week', t('datefilter.last_7_days')], ['month', t('datefilter.this_month')],
  ['previous', t('datefilter.previous_month')], ['day', t('datefilter.specific_day')], ['range', t('datefilter.custom_range')],
])

export default function DateFilter({ period, onChange, initialPreset = 'today', disabled }) {
  useLanguage()
  const [preset, setPreset] = useState(period.preset ?? initialPreset)
  const [error, setError] = useState('')
  const custom = preset === 'day' || preset === 'range'

  function apply(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const from = fields.get('from')
    const to = preset === 'day' ? from : fields.get('to')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
      setError(message('datefilter.enter_valid_dates_with_a_four_digit_year'))
      return
    }
    if (from > to) {
      setError(message('local_period.the_from_date_must_be_on_or_before_the_to_date'))
      return
    }
    setError('')
    onChange({ from, to, preset })
  }

  return (
    <form className="date-filter" onSubmit={apply}>
      <label className="inventory-field">{t('datefilter.period')}<select value={preset} disabled={disabled} onChange={event => {
          const value = event.target.value
          setPreset(value)
          setError('')
          if (value !== 'day' && value !== 'range') onChange(presetPeriod(value))
        }}>
          {presets().map(([id, label]) => <option value={id} key={id}>{label}</option>)}
        </select>
      </label>
      {custom && <>
        <label className="inventory-field">{preset === 'day' ? t('common.date') : t('datefilter.from')}
          <input key={`from-${period.from}`} type="date" name="from" required defaultValue={period.from} />
        </label>
        {preset === 'range' && <label className="inventory-field">{t('datefilter.to')}<input key={`to-${period.to}`} type="date" name="to" required defaultValue={period.to} />
        </label>}
        <button type="submit" className="inventory-secondary" disabled={disabled}>{t('datefilter.apply_dates')}</button>
      </>}
      {error && <p role="alert" className="inventory-error">{display(error)}</p>}
    </form>
  )
}
