const { ValidationError } = require('../validators/validation.cjs')

function resultOf(action) {
  try {
    return { ok: true, data: action() }
  } catch (error) {
    if (error instanceof ValidationError) return { ok: false, message: error.message, field: error.field }
    throw error
  }
}

module.exports = { resultOf }
