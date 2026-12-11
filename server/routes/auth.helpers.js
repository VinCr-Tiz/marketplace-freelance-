const crypto = require('crypto');
const { fail, nonEmptyText } = require('../http');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function emailOf(value) {
  const email = nonEmptyText(value, 'ایمیل', 5, 255).toLowerCase();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(400, 'ایمیل نامعتبر است');
  }

  return email;
}

module.exports = {
  hashToken,
  emailOf,
};