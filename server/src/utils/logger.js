const REDACTED_KEYS = new Set(['password', 'password_hash', 'passwordHash', 'token', 'secret', 'cookie', 'authorization']);

function redact(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redact);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (REDACTED_KEYS.has(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = redact(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export const logger = {
  info(message, meta = {}) {
    if (process.env.NODE_ENV === 'test') return;
    console.log(JSON.stringify({ level: 'info', ts: new Date().toISOString(), message, ...redact(meta) }));
  },
  warn(message, meta = {}) {
    if (process.env.NODE_ENV === 'test') return;
    console.warn(JSON.stringify({ level: 'warn', ts: new Date().toISOString(), message, ...redact(meta) }));
  },
  error(message, meta = {}) {
    if (process.env.NODE_ENV === 'test') return;
    console.error(JSON.stringify({ level: 'error', ts: new Date().toISOString(), message, ...redact(meta) }));
  },
};
