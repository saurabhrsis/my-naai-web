import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Only the push surface is stubbed: the sheet's job is to tell the truth about
// what the browser reported, and every "Try again" must end with visible
// feedback — never a silent return to the same pixels ("not getting any").
vi.mock('../lib/push', () => ({
  getPushStatus: vi.fn(),
  getPushToken: vi.fn(),
  getPushDiagnostics: vi.fn(() => Promise.resolve({ ok: true, checks: [] })),
  formatPushDiagnostics: vi.fn(() => 'OK · test: Yes'),
  isPushConfigured: vi.fn(() => true),
    notificationActionLimit: vi.fn(() => 2),
  watchNotificationPermission: vi.fn(() => () => {}),
}));

import { readFileSync } from 'node:fs';
import { PermissionSheet } from './PermissionUI';
import { getPushStatus, getPushToken } from '../lib/push';
import { withCrossOriginFrame } from '../test/frame';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

describe('alerts sheet states that used to go quiet on Try again', () => {
  let container;
  let root;
  let onGranted;
  let onClose;

  const mount = async (state = 'needs-permission', props = {}) => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    onGranted = vi.fn();
    onClose = vi.fn();
    await act(async () => {
      root.render(<PermissionSheet open state={state} kind="notifications" onGranted={onGranted} onClose={onClose} {...props} />);
    });
    await flush();
  };

  const buttonByText = text => Array.from(container.querySelectorAll('button'))
    .find(node => node.textContent.includes(text));

  beforeEach(() => {
    globalThis.Notification = { permission: 'default', requestPermission: vi.fn(() => Promise.resolve('default')) };
    vi.mocked(getPushStatus).mockResolvedValue({ state: 'needs-permission', reason: '' });
    vi.mocked(getPushToken).mockResolvedValue('');
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    root = null;
    container = null;
    delete globalThis.Notification;
    delete document.permissionsPolicy;
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('the embedded sheet calls the native permission API instead of opening another tab', async () => {
    // A cross-origin frame cannot request the notification permission — there is
    // no `notifications` Permissions Policy directive to delegate, so the frame
    // itself is the signal (see src/test/frame.js).
    globalThis.Notification = {
      permission: 'default',
      requestPermission: vi.fn(() => Promise.resolve('default')),
    };
    const openSpy = vi.spyOn(window, 'open');
    try {
      await withCrossOriginFrame(async () => {
        await mount('needs-permission');
        expect(buttonByText('Allow')).not.toBeNull();

        await act(async () => { buttonByText('Allow').click(); });
        await flush();

        expect(globalThis.Notification.requestPermission).toHaveBeenCalledTimes(1);
        expect(openSpy).not.toHaveBeenCalled();
        expect(container.textContent).toContain('cannot show the native notifications prompt');
      });
    } finally {
      openSpy.mockRestore();
    }
  });

  it('an embedded location sheet reports when its native prompt is unavailable', async () => {
    const originalGeolocation = navigator.geolocation;
    const getCurrentPosition = vi.fn((_success, fail) => fail({ code: 1, message: 'Blocked by frame policy' }));
    navigator.geolocation = { getCurrentPosition };
    // geolocation IS a real Permissions Policy directive: a frame whose allowlist
    // does not include it blocks the prompt, and the policy says so.
    Object.defineProperty(document, 'permissionsPolicy', {
      value: { features: () => ['geolocation'], allowedFeatures: () => [], allowsFeature: () => false },
      configurable: true,
    });
    const openSpy = vi.spyOn(window, 'open');
    try {
      await mount('needs-permission', { kind: 'location' });
      await act(async () => { buttonByText('Allow').click(); });
      await flush();

      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      expect(container.textContent).toContain('cannot show the native location prompt');
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      openSpy.mockRestore();
      if (originalGeolocation) navigator.geolocation = originalGeolocation;
      else delete navigator.geolocation;
    }
  });

  it('a re-check that is still waiting for permission shows the Allow view with a hint — it never fires a gesture-less popup', async () => {
    await mount('needs-permission');

    await act(async () => { buttonByText('Check again').click(); });
    await flush();

    // The tap gesture was already spent by the status re-read, so asking the
    // browser here would never show a popup on Safari — the sheet must NOT try.
    expect(vi.mocked(getPushToken)).not.toHaveBeenCalledWith(expect.objectContaining({ requestPermission: true }));
    expect(globalThis.Notification.requestPermission).not.toHaveBeenCalled();
    // …and the user is told exactly what to do next instead of seeing nothing.
    const sheet = container.querySelector('.permission-gate-sheet');
    expect(sheet.textContent).toContain('Allow notifications');
    expect(sheet.textContent).toContain('Still waiting for your answer');
  });

  it('an unconfigured build blames the build, not the phone, and retries the sign-in', async () => {
    // The reported confusion: the customer had just allowed both permissions and
    // was then told alerts "have not been switched on for this My Naai build",
    // under a chip saying sign-in has to finish with alerts on. Nothing on the
    // device can do that, so the sheet must not demand it — and its one action
    // must be the thing that can still work: another attempt at sign-in.
    vi.mocked(getPushStatus).mockResolvedValue({ state: 'unconfigured', reason: 'Notifications have not been enabled for this build yet.' });
    const onRetry = vi.fn();
    await mount('unconfigured', { required: true, onRetry });

    const sheet = container.querySelector('.permission-gate-sheet');
    expect(sheet.textContent).toContain('Alerts are not switched on yet');
    expect(sheet.textContent).toContain('This build of My Naai cannot set up booking alerts yet');
    expect(sheet.textContent).toContain('Your browser and this phone are fine');
    // The contradictory "sign-in has to finish with alerts on" chip is gone.
    expect(container.querySelector('.permission-gate-required')).toBeNull();

    expect(buttonByText('Try signing in again')).toBeDefined();
    expect(buttonByText('Check again')).toBeUndefined();
    await act(async () => { buttonByText('Try signing in again').click(); });
    await flush();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('an unconfigured build outside sign-in keeps Check again, which stamps the time', async () => {
    vi.mocked(getPushStatus).mockResolvedValue({ state: 'unconfigured', reason: 'Notifications have not been enabled for this build yet.' });
    await mount('unconfigured');

    await act(async () => { buttonByText('Check again').click(); });
    await flush();

    expect(vi.mocked(getPushStatus)).toHaveBeenCalled();
    expect(container.querySelector('.permission-gate-sheet').textContent).toContain('Last checked');
  });

  it('an unsupported browser names the way out instead of a dead Try again', async () => {
    vi.mocked(getPushStatus).mockResolvedValue({ state: 'unsupported', reason: 'This browser context cannot receive web notifications.' });
    await mount('unsupported');

    const sheet = container.querySelector('.permission-gate-sheet');
    expect(sheet.textContent).toContain('This browser cannot receive alerts');
    expect(sheet.textContent).toContain('Chrome, Edge or Samsung Internet');
    expect(sheet.textContent).toContain('Add to Home Screen');

    await act(async () => { buttonByText('Check again').click(); });
    await flush();

    expect(vi.mocked(getPushStatus)).toHaveBeenCalled();
  });

  it('a finishing retry that still fails refreshes the reason and stamps the time', async () => {
    globalThis.Notification = { permission: 'granted', requestPermission: vi.fn(() => Promise.resolve('granted')) };
    vi.mocked(getPushStatus).mockResolvedValue({ state: 'unavailable', reason: 'First reason.' });
    await mount('unavailable');

    vi.mocked(getPushStatus).mockResolvedValue({ state: 'unavailable', reason: 'Refreshed reason: the worker would not start.' });
    await act(async () => { buttonByText('Try again').click(); });
    await flush();

    const sheet = container.querySelector('.permission-gate-sheet');
    expect(sheet.textContent).toContain('Alerts are allowed — finishing setup');
    expect(sheet.textContent).toContain('Refreshed reason');
    expect(sheet.textContent).toContain('Last checked');
    expect(sheet.textContent).not.toContain('Still off');
  });

  it('the iPhone install check says out loud when the app is still not installed', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1');
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = () => ({ matches: false });
    try {
      await mount('needs-permission');

      expect(container.querySelector('.permission-gate-sheet').textContent).toContain('Install My Naai to get alerts');

      await act(async () => { buttonByText('I installed it — Check').click(); });
      await flush();

      const sheet = container.querySelector('.permission-gate-sheet');
      expect(sheet.textContent).toContain('Still not installed');
      expect(sheet.textContent).toContain('Home Screen');
      expect(sheet.textContent).toContain('Last checked');
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('offers the location prompt from the alerts sheet, notifications asked first', async () => {
    // Reported: "from same modal give option for user to give all permission —
    // just like location permission pop, give notification pop too." Location is
    // optional and unrelated to alerts, but the ask belongs here: one sheet, one
    // tap, both prompts.
    const originalGeolocation = navigator.geolocation;
    const getCurrentPosition = vi.fn(success => success({ coords: { latitude: 21.14, longitude: 79.08 } }));
    navigator.geolocation = { getCurrentPosition };
    const order = [];
    globalThis.Notification = {
      permission: 'default',
      requestPermission: vi.fn(() => {
        order.push('notifications');
        globalThis.Notification.permission = 'granted';
        return Promise.resolve('granted');
      }),
    };
    getCurrentPosition.mockImplementation(success => {
      order.push('location');
      success({ coords: { latitude: 21.14, longitude: 79.08 } });
    });
    try {
      await mount('needs-permission');
      const combined = buttonByText('Allow notifications + location');
      expect(combined).toBeDefined();
      // The single-permission ask is still available beside it.
      expect(buttonByText('Notifications only')).toBeDefined();

      await act(async () => { combined.click(); });
      await flush();

      // Notifications first: Chromium only shows that prompt while the tap
      // gesture is fresh, and location needs no gesture.
      expect(order[0]).toBe('notifications');
      expect(order[1]).toBe('location');
      // The sheet moves to "finishing" once notifications are granted; the
      // location result has to survive that step, or the second prompt looks
      // ignored.
      expect(container.textContent).toContain('Location is on too');
    } finally {
      if (originalGeolocation) navigator.geolocation = originalGeolocation;
      else delete navigator.geolocation;
    }
  });

  // Reported: "buttons in that modal are not responsive … Need Help Call button
  // are large and not looking good". The Call action is an <a href="tel:">, and
  // it used to miss every button rule — a 16px underlined anchor, square
  // corners, next to three 12px rounded tiles. These are the stylesheet
  // guarantees that it cannot happen again.
  it('lays the secondary actions out as equal tiles, anchors included', () => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const bodyFor = selector => {
      const index = css.indexOf(`${selector} {`);
      expect(index, `${selector} is missing from styles.css`).toBeGreaterThan(-1);
      return css.slice(index, css.indexOf('}', index));
    };
    const row = bodyFor('.permission-gate-secondary');
    expect(row).toMatch(/display:\s*grid/);
    expect(row).toMatch(/grid-template-columns:\s*repeat\(2,/);

    const tiles = bodyFor('.permission-gate-secondary > button,\n.permission-gate-secondary > a.ghost');
    // One shared box: same height, radius, size and no underline for the link.
    expect(tiles).toMatch(/min-height:\s*44px/);
    expect(tiles).toMatch(/border-radius:\s*11px/);
    expect(tiles).toMatch(/font-size:\s*12px/);
    expect(tiles).toMatch(/text-decoration:\s*none/);
    expect(tiles).toMatch(/width:\s*100%/);
  });
});
