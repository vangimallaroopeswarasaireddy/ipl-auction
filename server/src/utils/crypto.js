import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;

/**
 * Hash a password securely using Node crypto.scrypt with a random 16-byte salt.
 */
export function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(
      String(password),
      salt,
      KEY_LEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derived) => {
        if (err) return reject(err);
        resolve(`scrypt:${salt}:${derived.toString('hex')}`);
      }
    );
  });
}

/**
 * Constant-time password verification against a stored scrypt hash.
 */
export function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    if (!storedHash || !String(storedHash).startsWith('scrypt:')) {
      return resolve(false);
    }
    const [, salt, hexKey] = String(storedHash).split(':');
    if (!salt || !hexKey) return resolve(false);

    crypto.scrypt(
      String(password),
      salt,
      KEY_LEN,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derived) => {
        if (err) return resolve(false);
        const expected = Buffer.from(hexKey, 'hex');
        if (expected.length !== derived.length) return resolve(false);
        resolve(crypto.timingSafeEqual(expected, derived));
      }
    );
  });
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function signAccessToken(payload, config) {
  return jwt.sign(payload, config.jwtAccessSecret, {
    expiresIn: config.jwtAccessExpiresIn || '15m',
    issuer: 'ipl-auction-api',
  });
}

export function verifyAccessToken(token, config) {
  return jwt.verify(token, config.jwtAccessSecret, {
    issuer: 'ipl-auction-api',
  });
}

export function generateRefreshTokenSecret() {
  return crypto.randomBytes(48).toString('base64url');
}
