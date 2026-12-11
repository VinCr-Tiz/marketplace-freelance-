const { hashToken, emailOf } = require('./auth.helpers');

// TEST 1: Verify SHA-256 token hashing
test('hashToken returns the correct SHA-256 hash', () => {
  const result = hashToken('abc');

  expect(result).toBe(
    'ba7816bf8f01cfea414140de5dae2223' +
    'b00361a396177a9cb410ff61f20015ad'
  );
});

//different tokens produce different hashes
test('hashToken produces different hashes for different tokens', () => {
  const firstHash = hashToken('token-one');
  const secondHash = hashToken('token-two');

  expect(firstHash).not.toBe(secondHash);
});

//convert email to lowercase
test('emailOf converts email addresses to lowercase', () => {
  const result = emailOf('ARVIN@EXAMPLE.COM');

  expect(result).toBe('arvin@example.com');
});

//reject invalid email formats
test('emailOf rejects invalid email addresses', () => {
  expect(() => {
    emailOf('invalid-email');
  }).toThrow('ایمیل نامعتبر است');
});

// Reject email addresses exceeding the maximum length
test('emailOf rejects emails longer than 255 characters', () => {
  const longEmail = 'a'.repeat(244) + '@example.com';

  expect(() => {
    emailOf(longEmail);
  }).toThrow();
});
