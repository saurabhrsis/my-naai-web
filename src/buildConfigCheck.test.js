import { describe, it, expect } from 'vitest';
import { alertConfigWarningMessage, missingAlertVariables, normalizeRuntimeConfig } from '../buildConfigCheck';

// Reported: the production build printed "Booking alerts are NOT configured in
// this build (missing VITE_FIREBASE_API_KEY, …)" while `.env` held every one of
// them — and the bundle really did contain the key. The check read
// `process.env` from vite.config.js, where Vite has put nothing: `.env` is
// loaded into the module graph, not into Node's environment.
const ENV_FILE = {
  VITE_FIREBASE_API_KEY: 'AIzaSyDWbJMZKxk6_TWk-r_YlANQkRqiQy-lgeo',
  VITE_FIREBASE_AUTH_DOMAIN: 'mynaai-production.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'mynaai-production',
  VITE_FIREBASE_STORAGE_BUCKET: 'mynaai-production.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1025000962386',
  VITE_FIREBASE_APP_ID: '1:1025000962386:web:e34dff0291c318d1d7a28b',
  VITE_FIREBASE_VAPID_KEY: 'BIpvUNZ16jMhcdHcHBUrHWKyw1Bf7VRV4O5imWDnHXDybQcvH76z82GtQJOLbuCOyuSodvCJ4ShhFc73u55_3lk',
};

describe('missingAlertVariables — the build-log check', () => {
  it('stays quiet when .env holds the values (the reported false alarm)', () => {
    // This is the exact shape that used to warn: nothing in process.env, every
    // value in the loaded .env.
    expect(missingAlertVariables({ env: {}, fileValues: ENV_FILE })).toEqual([]);
    expect(alertConfigWarningMessage([])).toBe('');
  });

  it('accepts variables exported by the shell as well', () => {
    expect(missingAlertVariables({ env: ENV_FILE, fileValues: {} })).toEqual([]);
  });

  it('accepts a runtime-config.json shipped with the public folder', () => {
    expect(missingAlertVariables({ runtimeConfig: { ...ENV_FILE } })).toEqual([]);
    expect(missingAlertVariables({ runtimeConfig: { apiKey: 'k', projectId: 'p', messagingSenderId: 's', appId: 'a', vapidKey: 'v' } })).toEqual([]);
  });

  it('lists what is genuinely absent, and says what the consequence is', () => {
    const missing = missingAlertVariables({ fileValues: { VITE_FIREBASE_API_KEY: ENV_FILE.VITE_FIREBASE_API_KEY } });
    expect(missing).toEqual([
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_MESSAGING_SENDER_ID',
      'VITE_FIREBASE_APP_ID',
      'VITE_FIREBASE_VAPID_KEY',
    ]);
    const message = alertConfigWarningMessage(missing);
    expect(message).toContain('VITE_FIREBASE_PROJECT_ID');
    expect(message).toContain('runtime-config.json');
    expect(message).toContain('device token');
  });

  it('does not count the optional fields, which push does not need', () => {
    const fileValues = { ...ENV_FILE };
    delete fileValues.VITE_FIREBASE_AUTH_DOMAIN;
    delete fileValues.VITE_FIREBASE_STORAGE_BUCKET;
    expect(missingAlertVariables({ fileValues })).toEqual([]);
  });

  it('ignores blank values, so a key set to nothing still counts as missing', () => {
    const fileValues = { ...ENV_FILE, VITE_FIREBASE_VAPID_KEY: '   ' };
    expect(missingAlertVariables({ fileValues })).toContain('VITE_FIREBASE_VAPID_KEY');
  });

  it('reads a runtime file written in the .env spelling, or nested', () => {
    expect(normalizeRuntimeConfig({ VITE_FIREBASE_API_KEY: 'k' })).toEqual({ apiKey: 'k' });
    expect(normalizeRuntimeConfig({ firebase: { apiKey: 'k' } })).toEqual({ apiKey: 'k' });
    expect(normalizeRuntimeConfig('nope')).toEqual({});
  });
});
