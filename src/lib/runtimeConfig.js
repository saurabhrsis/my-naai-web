// Alert configuration, from either of two places.
//
// 1. Build time — the `VITE_FIREBASE_*` variables Vite inlines into the bundle.
//    This is what a Vercel/Netlify deploy uses, and it is invisible afterwards:
//    changing the variable does nothing until the site is rebuilt.
// 2. Runtime — `/runtime-config.json`, fetched once at start-up. On a VPS the
//    site is a `dist/` directory served by nginx, so this is the difference
//    between "edit one file and reload" and "rebuild, copy dist, hope the .env
//    existed when the last build ran". That last failure is exactly how a
//    deployment ends up able to ask for notification permission but unable to
//    mint a device token, with no visible reason.
//
// Values from the file win, field by field, so a deployment can override one
// key without repeating the rest. Nothing here throws: a missing, malformed or
// unreachable file simply leaves the build-time values in place.
export const RUNTIME_CONFIG_PATH = '/runtime-config.json';

// The five fields Firebase Messaging cannot work without, plus the two it can.
export const ALERT_CONFIG_FIELDS = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
  vapidKey: 'VITE_FIREBASE_VAPID_KEY',
};

// What `isPushConfigured()` needs: without any one of these no device token can
// be minted, so "permission allowed but alerts not switched on" is inevitable.
const REQUIRED_FIELDS = ['apiKey', 'projectId', 'messagingSenderId', 'appId', 'vapidKey'];

// A JSON file may be written either the way the Firebase console shows it
// (camelCase) or the way .env does (VITE_FIREBASE_*). Accept both, including
// the nested `{ "firebase": { … } }` shape people paste from the console.
export function normalizeRuntimeConfig(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const nested = raw.firebase;
  const source = (nested && typeof nested === 'object' && !Array.isArray(nested))
    ? { ...raw, ...nested }
    : raw;
  const values = {};
  for (const [field, envName] of Object.entries(ALERT_CONFIG_FIELDS)) {
    const value = source[field] ?? source[envName];
    if (typeof value === 'string' && value.trim()) values[field] = value.trim();
  }
  return values;
}

function buildTimeValues(env) {
  const values = {};
  for (const [field, envName] of Object.entries(ALERT_CONFIG_FIELDS)) {
    const value = env?.[envName];
    if (typeof value === 'string' && value.trim()) values[field] = value.trim();
  }
  return values;
}

// The merge, as a pure function: same inputs, same answer, no globals. Lets the
// tests describe every combination without touching `import.meta.env`.
export function alertConfigFrom({ env = {}, runtime = {} } = {}) {
  const build = buildTimeValues(env);
  const overrides = normalizeRuntimeConfig(runtime);
  const values = {};
  const source = {};
  for (const field of Object.keys(ALERT_CONFIG_FIELDS)) {
    if (overrides[field]) {
      values[field] = overrides[field];
      source[field] = 'runtime';
    } else if (build[field]) {
      values[field] = build[field];
      source[field] = 'build';
    } else {
      values[field] = '';
      source[field] = 'missing';
    }
  }
  const missing = REQUIRED_FIELDS.filter(field => !values[field]);
  return {
    values,
    source,
    missing,
    missingNames: missing.map(field => ALERT_CONFIG_FIELDS[field]),
    configured: missing.length === 0,
    // How much of the answer came from the file — used to tell an operator which
    // deployment they are looking at ("runtime" answers "why did editing .env
    // do nothing?").
    fromRuntime: Object.values(source).includes('runtime'),
  };
}

let runtimeValues = null;
let loadReport = { attempted: false, loaded: false, error: '', path: RUNTIME_CONFIG_PATH };
let loadingPromise = null;

export function readRuntimeConfig() {
  return runtimeValues || {};
}

export function alertConfigReport() {
  const config = alertConfig();
  return {
    ...config,
    path: RUNTIME_CONFIG_PATH,
    runtimeFile: { ...loadReport },
    // A one-line answer for the Account card and the support report: which
    // layer to fix, without making the reader interpret four booleans.
    summary: config.configured
      ? (config.fromRuntime ? 'Configured (runtime-config.json)' : 'Configured (build)')
      : `Not configured — missing ${config.missingNames.join(', ')}`,
  };
}

export function alertConfig() {
  return alertConfigFrom({ env: import.meta.env, runtime: readRuntimeConfig() });
}

// Called once from main.jsx before the first render. Failure is never fatal and
// never noisy in the app: the build-time values (or the honest "not configured"
// state) stay exactly as they were.
export async function loadRuntimeConfig({ url = RUNTIME_CONFIG_PATH, timeoutMs = 2500, fetchImpl } = {}) {
  if (loadingPromise) return loadingPromise;
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!doFetch) {
    loadReport = { attempted: true, loaded: false, error: 'fetch is unavailable', path: url };
    return alertConfigReport();
  }
  loadingPromise = (async () => {
    loadReport = { attempted: true, loaded: false, error: '', path: url };
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const response = await doFetch(url, { cache: 'no-store', signal: controller?.signal });
      if (!response || !response.ok) {
        // 404 is the normal case for a build-time deployment: the file is
        // simply not there, and that is not an error worth showing anyone.
        loadReport = { attempted: true, loaded: false, error: `HTTP ${response?.status ?? 'unavailable'}`, path: url };
        return alertConfigReport();
      }
      const parsed = await response.json();
      runtimeValues = normalizeRuntimeConfig(parsed);
      loadReport = { attempted: true, loaded: true, error: '', path: url };
      return alertConfigReport();
    } catch (error) {
      loadReport = {
        attempted: true,
        loaded: false,
        error: error?.name === 'AbortError' ? `timed out after ${timeoutMs}ms` : String(error?.message || error),
        path: url,
      };
      return alertConfigReport();
    } finally {
      if (timer) clearTimeout(timer);
    }
  })();
  return loadingPromise;
}

// The start-up check. A deployment that cannot mint a device token should say so
// where the operator looks — the console and the Account card — instead of only
// surfacing as a customer who cannot finish signing in.
export function alertConfigWarning(report = alertConfigReport()) {
  if (report.configured) return '';
  return `[My Naai] Booking alerts are not configured: missing ${report.missingNames.join(', ')}. `
    + `Add them to ${report.runtimeFile.path} on the server (no rebuild needed) or to the build environment. `
    + 'Until then nobody can mint a device token, so a sign-in that requires one will be refused.';
}

export function reportAlertConfigOnStartup({ logger = console } = {}) {
  const report = alertConfigReport();
  const warning = alertConfigWarning(report);
  if (warning) logger.warn(warning);
  return report;
}

// Test seam: the loader is module state by design (one fetch per page), which
// would otherwise leak between test files.
export function resetRuntimeConfigForTests() {
  runtimeValues = null;
  loadReport = { attempted: false, loaded: false, error: '', path: RUNTIME_CONFIG_PATH };
  loadingPromise = null;
}
