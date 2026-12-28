import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The client's registration flow, end to end on the dashboard:
//
//   register → dashboard opens directly (no payment screen)
//            → Naai Shop works straight away
//            → the first booking tab opened shows "Get More Bookings with MyNaai"
//            → Start Free Trial → the booking side is live.
//
// "On every login of Salon it is showing to start free trial — it should not
// show that, it should only show when first time he registers." The offer is a
// first-run screen: it is consumed the moment it is shown, so a later login
// never meets it again (and the login now lands on the Shop, not the queue).
//
// These tests drive the real App with a free-plan salon and with a paid one, so
// the gate is pinned where a partner actually meets it.

const { salonProfile, startBookingTrial } = vi.hoisted(() => ({ salonProfile: vi.fn(), startBookingTrial: vi.fn() }));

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
  const api = new Proxy({ salonProfile, startBookingTrial }, {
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
import { ACTIVATION_COPY } from './components/BookingActivationScreen';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const currentPath = () => window.location.pathname;

const future = () => new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();

function signInSalon(path) {
  localStorage.setItem('isLoggedIn', 'true');
  localStorage.setItem('userType', 'SALON');
  localStorage.setItem('isNewSalon', 'false');
  localStorage.setItem('mynaai', JSON.stringify({ token: 'test-token' }));
  localStorage.setItem('mynaaiUser', JSON.stringify({ salon: { salonId: 'salon-1', profileCompleted: true } }));
  window.history.replaceState({}, '', path);
}

const planRecord = extra => ({
  salonId: 'salon-1', salonName: 'Glow Studio', ownerName: 'Rita Rao', addressLine1: '12 Market Road',
  genderType: 'FEMALE', latitude: 21.14, longitude: 79.08, services: [{ name: 'Hair cut' }],
  businessHours: [{ day: 'Monday', openingTime: '10:00', closingTime: '20:00' }],
  profileCompleted: true, isNewSalon: false,
  planStartDate: new Date().toISOString(), planEndDate: future(), isPlanActive: true,
  ...extra,
});

describe('a salon that has not started its trial yet', () => {
  let container = null;
  let root = null;

  const mount = async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => { root.render(<App />); });
    await flush();
  };
  const activation = () => container.querySelector('.booking-activation-screen');
  const startButton = () => Array.from(container.querySelectorAll('button')).find(node => node.textContent.trim() === ACTIVATION_COPY.button);

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    // The server's record: a salon on the free plan, active, no trial started.
    salonProfile.mockReset().mockResolvedValue({
      status: 'SUCCESS',
      data: { salon: planRecord({ planType: 'Free' }) },
    });
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    root = null;
    container = null;
    vi.clearAllMocks();
  });

  it('opens the activation page on the queue, with the client’s copy', async () => {
    signInSalon('/queue');
    await mount();

    expect(activation(), 'the queue is not open yet').toBeTruthy();
    expect(container.querySelector('.salon-queue-screen')).toBeNull();
    expect(container.textContent).toContain(ACTIVATION_COPY.heading);
    expect(ACTIVATION_COPY.heading).toBe('Get More Bookings with MyNaai');
    expect(container.textContent).toContain(ACTIVATION_COPY.description);
    expect(ACTIVATION_COPY.description).toBe('Start your free trial to make your salon available for online bookings.');
    expect(startButton()).toBeTruthy();
    expect(startButton().textContent).toContain('Start Free Trial');
    // It is an invitation, not a wall: the shop is one tap away.
    expect(container.querySelector('.booking-activation-shop')).toBeTruthy();
  });

  it('keeps the Naai Shop open — wholesale comes first', async () => {
    signInSalon('/shop');
    await mount();

    expect(activation()).toBeNull();
    expect(container.querySelector('.shop-screen')).toBeTruthy();
    // No subscription page was forced in front of it.
    expect(container.querySelector('.subscription-screen')).toBeNull();
  });

  it('marks the three booking tabs as inactive without a padlock', async () => {
    signInSalon('/queue');
    await mount();

    const muted = container.querySelectorAll('.sidebar-nav .plan-locked');
    expect(muted).toHaveLength(3);
    expect(container.querySelectorAll('.mobile-nav .plan-locked')).toHaveLength(3);
    // "Do not show a lock icon" — for the expired state AND for this one.
    expect(container.querySelector('.plan-lock-mark')).toBeNull();
  });

  it('starts the trial from the button and opens the queue there and then', async () => {
    signInSalon('/queue');
    await mount();

    await act(async () => { startButton().click(); });
    await flush();

    expect(container.querySelector('.booking-activation-screen')).toBeNull();
    expect(container.querySelector('.salon-queue-screen')).toBeTruthy();
    expect(localStorage.getItem('mynaai:booking-ready:salon-1')).toBe('true');
    // …and the server is asked to start it too, so customers — not just this
    // browser — see a booking-ready salon.
    expect(startBookingTrial).toHaveBeenCalled();
    // The flag is per salon and survives this session.
    expect(localStorage.getItem('mynaai:booking-ready:salon-2')).toBeNull();
  });

  it('opens the booking side even when the server cannot record the start yet', async () => {
    // The backend gate ships separately. A 404 there must not leave the owner
    // staring at a button that did nothing.
    startBookingTrial.mockRejectedValueOnce(new Error('404 Not Found'));
    signInSalon('/queue');
    await mount();

    await act(async () => { startButton().click(); });
    await flush();

    expect(container.querySelector('.booking-activation-screen')).toBeNull();
    expect(container.querySelector('.salon-queue-screen')).toBeTruthy();
  });

  it('offers the trial on whichever booking tab is opened first', async () => {
    signInSalon('/booking-requests');
    await mount();
    expect(activation(), '/booking-requests asks for the trial').toBeTruthy();
    // …and it is spent: the salon can never be asked twice.
    expect(localStorage.getItem('mynaai:trial-offered:salon-1')).toBe('true');
  });

  it('does not ask again on the next login — the booking tabs simply open', async () => {
    signInSalon('/history');
    await mount();
    expect(activation()).toBeTruthy();
    // The same salon signs in again later (a fresh App, the same device).
    if (root) act(() => root.unmount());
    root = null;
    container?.remove();
    container = null;

    signInSalon('/history');
    await mount();
    expect(activation(), 'the trial page came back on a later login').toBeNull();
    expect(container.querySelector('.booking-activation-screen')).toBeNull();
    // The booking side is open for reading; the plan card in Salon account is
    // where the trial can still be started now.
    expect(container.querySelector('.salon-booking-history-screen, .salon-queue-screen, .booking-history-screen, .screen')).toBeTruthy();
  });
});

describe('a partner who is already paying', () => {
  let container = null;
  let root = null;

  const mount = async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => { root.render(<App />); });
    await flush();
  };

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    salonProfile.mockReset().mockResolvedValue({
      status: 'SUCCESS',
      data: { salon: planRecord({ planType: 'monthly', price: 199 }) },
    });
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    root = null;
    container = null;
    vi.clearAllMocks();
  });

  it('goes straight to the queue — a paid plan needs no activation', async () => {
    signInSalon('/queue');
    await mount();

    expect(container.querySelector('.booking-activation-screen')).toBeNull();
    expect(container.querySelector('.salon-queue-screen')).toBeTruthy();
    expect(container.querySelectorAll('.plan-locked')).toHaveLength(0);
    expect(currentPath()).toBe('/queue');
  });
});
