import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  alertConfig,
  alertConfigFrom,
  alertConfigReport,
  loadRuntimeConfig,
  normalizeRuntimeConfig,
  alertConfigWarning,
  reportAlertConfigOnStartup,
  resetRuntimeConfigForTests,
} from './runtimeConfig';

// Why this file exists: a VPS serves a built `dist/`, so changing `.env` on the
// server does nothing until the next build. The runtime file is the way out of
// that trap — and it has to be safe to leave out (Vercel/Netlify builds have no
// such file at all) and safe to get wrong (a typo must not break the app).
const ENV = {
  VITE_FIREBASE_API_KEY: 'build-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'build.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'build-project',
  VITE_FIREBASE_STORAGE_BUCKET: 'build.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '111',
  VITE_FIREBASE_APP_ID: '1:111:web:build',
  VITE_FIREBASE_VAPID_KEY: 'build-vapid',
};

const jsonResponse = body => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => { resetRuntimeConfigForTests(); });
afterEach(() => { resetRuntimeConfigForTests(); vi.restoreAllMocks(); });

describe('alertConfigFrom — which layer supplied each value', () => {
  it('uses the build-time values when there is no runtime file', () => {
    const config = alertConfigFrom({ env: ENV, runtime: {} });
    expect(config.configured).toBe(true);
    expect(config.fromRuntime).toBe(false);
    expect(config.values.apiKey).toBe('build-key');
    expect(config.source.vapidKey).toBe('build');
    expect(config.missingNames).toEqual([]);
  });

  it('lets the runtime file win field by field, not all-or-nothing', () => {
    const config = alertConfigFrom({ env: ENV, runtime: { apiKey: 'runtime-key', vapidKey: 'runtime-vapid' } });
    expect(config.values.apiKey).toBe('runtime-key');
    expect(config.values.vapidKey).toBe('runtime-vapid');
    // Everything the file does not mention keeps the build value.
    expect(config.values.projectId).toBe('build-project');
    expect(config.source.apiKey).toBe('runtime');
    expect(config.source.projectId).toBe('build');
    expect(config.fromRuntime).toBe(true);
  });

  it('names every variable still missing, so an operator knows what to add', () => {
    const config = alertConfigFrom({ env: {}, runtime: {} });
    expect(config.configured).toBe(false);
    expect(config.missingNames).toEqual([
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_MESSAGING_SENDER_ID',
      'VITE_FIREBASE_APP_ID',
      'VITE_FIREBASE_VAPID_KEY',
    ]);
  });

  it('does not count the optional fields as required', () => {
    const env = { ...ENV };
    delete env.VITE_FIREBASE_AUTH_DOMAIN;
    delete env.VITE_FIREBASE_STORAGE_BUCKET;
    expect(alertConfigFrom({ env }).configured).toBe(true);
  });
});

describe('normalizeRuntimeConfig — the shapes a server file can have', () => {
  it('reads camelCase, the way the Firebase console shows it', () => {
    expect(normalizeRuntimeConfig({ apiKey: 'k', projectId: 'p' })).toEqual({ apiKey: 'k', projectId: 'p' });
  });

  it('reads the .env spelling too, so an operator can copy their environment', () => {
    expect(normalizeRuntimeConfig({ VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_VAPID_KEY: 'v' }))
      .toEqual({ apiKey: 'k', vapidKey: 'v' });
  });

  it('reads a nested firebase object', () => {
    expect(normalizeRuntimeConfig({ firebase: { apiKey: 'k', appId: 'a' } })).toEqual({ apiKey: 'k', appId: 'a' });
  });

  it('ignores blanks, wrong types and junk instead of passing them on', () => {
    expect(normalizeRuntimeConfig({ apiKey: '   ', projectId: 42, appId: null, vapidKey: 'ok' }))
      .toEqual({ vapidKey: 'ok' });
    expect(normalizeRuntimeConfig(null)).toEqual({});
    expect(normalizeRuntimeConfig('nope')).toEqual({});
  });
});

describe('loadRuntimeConfig — one fetch, never fatal', () => {
  it('picks up the file and makes the app configured', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ apiKey: 'runtime-key', projectId: 'runtime-project' }));
    const report = await loadRuntimeConfig({ fetchImpl });

    expect(fetchImpl).toHaveBeenCalledWith('/runtime-config.json', expect.objectContaining({ cache: 'no-store' }));
    expect(report.configured).toBe(true);
    expect(report.fromRuntime).toBe(true);
    // The values are live for every later caller (push.js reads them per call).
    expect(alertConfig().values.apiKey).toBe('runtime-key');
    expect(alertConfig().values.projectId).toBe('runtime-project');
  });

  it('treats a missing file as normal and keeps the build-time values', async () => {
    const report = await loadRuntimeConfig({ fetchImpl: async () => ({ ok: false, status: 404 }) });
    expect(report.configured).toBe(true);
    expect(report.fromRuntime).toBe(false);
    expect(report.runtimeFile).toMatchObject({ attempted: true, loaded: false, error: 'HTTP 404' });
  });

  it('survives a network failure without breaking sign-in', async () => {
    const report = await loadRuntimeConfig({ fetchImpl: async () => { throw new Error('offline'); } });
    expect(report.configured).toBe(true);
    expect(report.runtimeFile.error).toBe('offline');
  });

  it('survives malformed JSON', async () => {
    const report = await loadRuntimeConfig({ fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } }) });
    expect(report.runtimeFile.loaded).toBe(false);
    expect(report.runtimeFile.error).toContain('bad json');
  });

  it('does not let a hanging request hold the first paint', async () => {
    const hangingFetch = (url, { signal }) => new Promise((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    });
    const report = await loadRuntimeConfig({ fetchImpl: hangingFetch, timeoutMs: 20 });
    expect(report.runtimeFile.error).toContain('timed out');
    expect(report.configured).toBe(true);
  });

  it('fetches once per page, however many callers ask', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ apiKey: 'once' }));
    await Promise.all([loadRuntimeConfig({ fetchImpl }), loadRuntimeConfig({ fetchImpl })]);
    await loadRuntimeConfig({ fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('the start-up check', () => {
  it('says nothing at all when the build is configured', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await loadRuntimeConfig({ fetchImpl: async () => ({ ok: false, status: 404 }) });
    const report = reportAlertConfigOnStartup();
    expect(report.configured).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it('names the missing variables, the file path, and the consequence', () => {
    const warning = alertConfigWarning({
      configured: false,
      missingNames: ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_VAPID_KEY'],
      runtimeFile: { path: '/runtime-config.json' },
    });
    expect(warning).toContain('VITE_FIREBASE_API_KEY, VITE_FIREBASE_VAPID_KEY');
    expect(warning).toContain('/runtime-config.json');
    expect(warning).toContain('device token');
  });

  it('logs through the injected logger, so a configured build stays silent', () => {
    const logger = { warn: vi.fn() };
    reportAlertConfigOnStartup({ logger });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('describes a configured runtime file in the Account card', async () => {
    await loadRuntimeConfig({ fetchImpl: async () => jsonResponse({ apiKey: 'k', projectId: 'p' }) });
    const report = alertConfigReport();
    expect(report.summary).toBe('Configured (runtime-config.json)');
    expect(report.runtimeFile).toMatchObject({ loaded: true, path: '/runtime-config.json' });
  });
});
