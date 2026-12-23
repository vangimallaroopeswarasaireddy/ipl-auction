const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'refreshtoken',
  'accesstoken',
  'authorization',
  'jwt',
  'token',
  'apikey',
  'secret',
  'credential',
  'resettoken',
  'devresettoken',
  'cookie',
  'set-cookie',
  'databaseurl',
  'jwtaccesssecret',
  'jwtrefreshsecret',
  'adminpassword',
  'groqapikey',
  'expoaccesstoken',
]);

function redact(value, depth = 0) {
  if (value === null || value === undefined || depth > 4) return value;
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function createLogger({ service = 'ipl-auction-server', silent = false } = {}) {
  const emit = (level, msg, meta = {}) => {
    if (silent) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      service,
      msg,
      ...redact(meta),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }
  };

  return {
    info: (msg, meta) => emit('info', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    error: (msg, meta) => emit('error', msg, meta),
  };
}
