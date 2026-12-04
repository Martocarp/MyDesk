const {
  randomBytes,
  randomInt,
  scrypt,
  timingSafeEqual,
} = require("node:crypto");
const { promisify } = require("node:util");

const deriveKey = promisify(scrypt);
const options = { N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024 };
const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

async function hashSecret(value, salt = randomBytes(16)) {
  return { salt, hash: await deriveKey(value, salt, 64, options) };
}

async function matchesSecret(value, salt, hash) {
  return timingSafeEqual((await hashSecret(value, salt)).hash, hash);
}

async function issueRecoveryCode(previous) {
  let code;
  do {
    code = Array.from(
      { length: 8 },
      () => alphabet[randomInt(alphabet.length)],
    ).join("");
  } while (code === previous);
  return { code, ...(await hashSecret(code)) };
}

module.exports = { hashSecret, matchesSecret, issueRecoveryCode };
