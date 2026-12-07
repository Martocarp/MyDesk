const { text } = require('./i18n.cjs')
const { ValidationError } = require('../validators/validation.cjs')

function resultOf(action) {
  try {
    return { ok: true, data: action() }
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, message: error.message, field: error.field }
    if (error.code === 'ERR_SQLITE_ERROR' && error.message === 'integer overflow') {
      return { ok: false, message: text('commercial_errors.the_total_exceeds_the_operational_limit_select_a_shorter_period') }
    }
    throw error
  }
}

module.exports = { resultOf }
