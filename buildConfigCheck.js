// The build log's alert-config check, in one testable place.
//
// The first version of this check read `process.env` from inside vite.config.js
// and therefore cried "Booking alerts are NOT configured" for every project that
// keeps its keys in `.env` — Vite loads `.env` into the module graph, not into
// Node's environment, so `process.env` only ever contains what the shell
// exported. A false alarm on a correctly configured build is worse than no check
// at all: it sends the person deploying after a problem that does not exist.
//
// So the check takes its inputs from the three places a value can actually come
// from — the shell environment, the `.env` files (via Vite's own `loadEnv`), and
// a `runtime-config.json` shipped with the public folder — and answers one
// question: could this build mint a device token?

// The same five fields `isPushConfigured()` requires (src/lib/runtimeConfig.js).
// authDomain and storageBucket are optional for push, so they are not listed.
export const REQUIRED_ALERT_FIELDS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
  vapidKey: 'VITE_FIREBASE_VAPID_KEY',
};

const value = input => (typeof input === 'string' ? input.trim() : '');

// A runtime file may use the Firebase console's camelCase, the `VITE_*` names
// from .env, or a nested `{ "firebase": { … } }`. Mirrors
// src/lib/runtimeConfig.js — a separate copy so this file stays a plain module
// that both the build config and the tests can import without Vite's env.
export function normalizeRuntimeConfig(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const nested = raw.firebase;
  const source = nested && typeof nested === 'object' && !Array.isArray(nested) ? { ...raw, ...nested } : raw;
  const values = {};
  for (const [field, variable] of Object.entries(REQUIRED_ALERT_FIELDS)) {
    const found = source[field] ?? source[variable];
    if (value(found)) values[field] = value(found);
  }
  return values;
}

export function missingAlertVariables({ env = {}, fileValues = {}, runtimeConfig = null } = {}) {
  const runtime = normalizeRuntimeConfig(runtimeConfig);
  return Object.entries(REQUIRED_ALERT_FIELDS)
    .filter(([field, variable]) => !value(env[variable]) && !value(fileValues[variable]) && !runtime[field])
    .map(([, variable]) => variable);
}

export function alertConfigWarningMessage(missing) {
  if (!missing || !missing.length) return '';
  return `Booking alerts are NOT configured in this build (missing ${missing.join(', ')}). `
    + 'A self-hosted deployment can fix this without rebuilding: put runtime-config.json '
    + 'next to index.html in the served folder. Otherwise set these variables in .env (or the '
    + 'host\'s environment variables) and rebuild. Until then no device token can be minted, '
    + 'so an API that requires one will refuse sign-in. See docs/FIREBASE-WEB-PUSH.md.';
}
