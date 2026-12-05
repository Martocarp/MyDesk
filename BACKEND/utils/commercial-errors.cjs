const { ValidationError } = require('../validators/validation.cjs')

function resultOf(action) {
  try {
    return { ok: true, data: action() }
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, message: error.message, field: error.field }
    if (error.code === 'ERR_SQLITE_ERROR' && error.message === 'integer overflow') {
      return { ok: false, message: 'El total supera el límite operativo. Consultá un período más corto.' }
    }
    throw error
  }
}

module.exports = { resultOf }
