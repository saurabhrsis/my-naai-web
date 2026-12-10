import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// An expired plan used to replace the whole partner portal with a paywall. It
// now closes exactly two tabs — the Customer queue and Booking history — and
// nothing else, so these tests pin both halves of that promise: the modal (with
// its two exits) on the closed pair, and a normal, usable app on every other
// route.

const { salonProfile } = vi.hoisted(() => ({ salonProfile: vi.fn() }));

vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase/messaging', () => ({
  getMessaging: vi.fn(() => ({})),
  getToken: vi.fn(() => Promise.resolve('')),
  isSupported: vi.fn(() => Promise.resolve(false)),
  deleteToken: vi.fn(() => Promise.resolve()),
  onMessage: vi.fn(),
}));

vi.mock('./lib/api', async () => {
  const actual = await vi.importActual('./lib/api');
  const api = new Proxy({ salonProfile }, {
    get: (target, key) => (key in target ? target[key] : vi.fn(() => Promise.resolve({ status: 'SUCCESS', data: {} }))),
  });
  return { ...actual, api };
});

vi.mock('./lib/push', () => ({
  setupPush: vi.fn(() => Promise.resolve({ token: '', unsubscribe: () => {} })),
  getPushToken: vi.fn(() => Promise.resolve({ state: 'unsupported', token: '' })),
  getPushStatus: vi.fn(() => Promise.resolve({ state: 'unsupported', token: '' })),
  isPushConfigured: vi.fn(() => true),
  notificationActionLimit: vi.fn(() => 2),
  deletePushToken: vi.fn(() => Promise.resolve({})),
  displayNotification: vi.fn(() => Promise.resolve(true)),
  closeNotification: vi.fn(),
  getNotificationRoute: vi.fn(() => ({ name: 'home', params: {} })),
  isActionableNotification: vi.fn(() => false),
  isEmbeddedFrame: vi.fn(() => false),
  normalizePushPayload: vi.fn(payload => ({ title: '', body: '', data: {}, type: '', hasData: false, ...payload })),
  recordForegroundMessage: vi.fn(),
  watchNotificationPermission: vi.fn(() => () => {}),
  readNotificationPermission: vi.fn(() => Promise.resolve('granted')),
  requestNotificationPermission: vi.fn(() => Promise.resolve('granted')),
  formatPushDiagnostics: vi.fn(() => ''),
  getPushDiagnostics: vi.fn(() => Promise.resolve({ ok: true, checks: [] })),
}));

vi.mock('./lib/permissions', async () => {
  const actual = await vi.importActual('./lib/permissions');
  return {
    ...actual,
    isEmbeddedFrame: vi.fn(() => false),
    isIosDevice: vi.fn(() => false),
    isIosPwaInstalled: vi.fn(() => false),
    isStandalone: vi.fn(() => false),
  };
});
vi.mock('./lib/socket', () => ({ subscribeToLiveUpdates: vi.fn(() => () => {}), resetLiveUpdatesSocket: vi.fn() }));
vi.mock('./lib/buzzer', async () => {
  const actual = await vi.importActual('./lib/buzzer');
  return { ...actual, playBuzzer: vi.fn(() => true), unlockBuzzer: vi.fn() };
});

import App from './App';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const setPath = value => { window.history.replaceState({}, '', value); };
const currentPath = () => `${window.location.pathname}${window.location.search}`;

const past = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();

function signInSalon(path) {
  localStorage.setItem('isLoggedIn', 'true');
  localStorage.setItem('userType', 'SALON');
  localStorage.setItem('isNewSalon', 'false');
  localStorage.setItem('mynaai', JSON.stringify({ token: 'test-token' }));
  localStorage.setItem('mynaaiUser', JSON.stringify({ salon: { salonId: 'salon-1', profileCompleted: true } }));
  setPath(path);
}

describe('an expired plan closes only the queue and the history', () => {
  let container = null;
  let root = null;

  const mount = async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => { root.render(<App />); });
    await flush();
  };
  const buttonByText = text => Array.from(container.querySelectorAll('button')).find(node => node.textContent.trim().includes(text));
  const modal = () => container.querySelector('.subscription-ended-body');

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // The server's record: a plan that ended three days ago.
    salonProfile.mockReset().mockResolvedValue({
      status: 'SUCCESS',
      data: {
        salon: {
          // A fully onboarded salon: an incomplete profile is redirected to the
          // onboarding editor before the plan matters at all.
          salonId: 'salon-1', salonName: 'Glow Studio', ownerName: 'Rita Rao', addressLine1: '12 Market Road',
          genderType: 'FEMALE', latitude: 21.14, longitude: 79.08, services: [{ name: 'Hair cut' }],
          businessHours: [{ day: 'Monday', openingTime: '10:00', closingTime: '20:00' }],
          profileCompleted: true, isNewSalon: false,
          // …whose subscription ran out three days ago.
          planType: 'SILVER', planStartDate: past, planEndDate: past, isPlanActive: false,
        },
      },
    });
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    root = null;
    container = null;
    vi.clearAllMocks();
  });

  it('shows the renew-or-shop modal when the queue is opened, with the app still behind it', async () => {
    signInSalon('/queue');
    await mount();

    expect(modal(), 'the notice is on screen').toBeTruthy();
    expect(container.textContent).toContain('Your subscription has ended');
    expect(container.textContent).toContain('Renew your subscription to bring all three back');
    // The client's point 8: an expired plan is a grey state, not a padlock.
    expect(container.querySelectorAll('.subscription-ended-tab-lock, .plan-lock-mark')).toHaveLength(0);
    expect(container.querySelector('svg.lucide-lock, svg.lucide-lock-keyhole')).toBeNull();
    expect(container.textContent).not.toMatch(/lock icon|padlock|locked/i);
    // The three closed tabs are named one per row, not run together in a
    // sentence — the phone reading of this notice.
    const rows = Array.from(container.querySelectorAll('.subscription-ended-tabs li')).map(node => node.textContent.trim());
    expect(rows).toEqual(['Customer queue', 'Booking requests', 'Booking history']);
    // The two exits are the sheet's pinned footer.
    expect(container.querySelector('.modal-footer .subscription-ended-actions')).toBeTruthy();
    // Two exits, exactly as the owner specified.
    expect(buttonByText('Renew subscription')).toBeTruthy();
    expect(buttonByText('Cancel')).toBeTruthy();
    // Not a paywall: the shell and the shop are behind the notice.
    expect(container.querySelector('.sidebar-nav, .mobile-nav')).toBeTruthy();
    expect(container.querySelector('.shop-screen'), 'the shop is drawn behind the modal').toBeTruthy();
    expect(container.querySelector('.subscription-lock-notice')).toBeNull();
  });

  it('sends Cancel to the Naai Shop and closes the modal', async () => {
    signInSalon('/history');
    await mount();
    expect(modal()).toBeTruthy();

    await act(async () => { buttonByText('Cancel').click(); });
    await flush();

    expect(currentPath()).toBe('/shop');
    expect(modal()).toBeNull();
    expect(container.querySelector('.shop-screen')).toBeTruthy();
  });

  it('sends Renew to the renewal UI', async () => {
    signInSalon('/queue');
    await mount();

    await act(async () => { buttonByText('Renew subscription').click(); });
    await flush();

    expect(currentPath()).toContain('/subscription');
    expect(currentPath()).toContain('mode=RENEW');
    expect(modal()).toBeNull();
  });

  it('closes the Booking requests tab too, list and single request alike', async () => {
    signInSalon('/booking-requests');
    await mount();
    expect(modal(), 'the Requests tab is gated').toBeTruthy();
    // The screen behind the notice is the shop, as on every blocked route.
    expect(container.querySelector('.shop-screen')).toBeTruthy();
    if (root) act(() => root.unmount());
    root = null;
    container?.remove();
    container = null;

    // The single-request screen a push alert opens is not a way around it.
    signInSalon('/bookingRequest?bookingRequestId=req-1');
    await mount();
    expect(modal(), 'a request deep link is gated').toBeTruthy();
  });

  it('keeps every other tab usable', async () => {
    for (const path of ['/account', '/notifications', '/shop']) {
      signInSalon(path);
      await mount();
      expect(modal(), `${path} must not be gated`).toBeNull();
      expect(container.querySelector('.login-screen'), `${path} stays signed in`).toBeNull();
      if (root) act(() => root.unmount());
      root = null;
      container?.remove();
      container = null;
    }
  });

  it('marks the three closed tabs as muted but leaves them tappable', async () => {
    signInSalon('/account');
    await mount();

    const locked = Array.from(container.querySelectorAll('.sidebar-nav .plan-locked')).map(node => node.textContent);
    expect(locked.some(label => /queue/i.test(label))).toBe(true);
    expect(locked.some(label => /requests/i.test(label))).toBe(true);
    expect(locked.some(label => label.includes('History'))).toBe(true);
    // …and nothing else is marked: the shop and the profile stay open.
    expect(locked).toHaveLength(3);
    // The phone bar marks the same three.
    expect(container.querySelectorAll('.mobile-nav .plan-locked')).toHaveLength(3);

    // The client's rule: no padlock for an expired plan, only a greyish state.
    expect(container.querySelector('.plan-lock-mark')).toBeNull();
    expect(container.querySelector('.subscription-ended-tab-lock')).toBeNull();
    expect(container.querySelector('.subscription-ended-mark svg.lucide-lock-keyhole')).toBeNull();

    // Tapping a muted tab is not blocked — it opens the modal that explains why.
    const requestsButton = Array.from(container.querySelectorAll('.sidebar-nav button')).find(node => node.textContent.includes('Booking requests'));
    await act(async () => { requestsButton.click(); });
    await flush();
    expect(currentPath()).toBe('/booking-requests');
    expect(modal()).toBeTruthy();
  });
});
