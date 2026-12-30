import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Regression cover for the round of fixes reported from a tablet:
//   1. "ReferenceError: Download is not defined" — an icon used in JSX that was
//      never imported, which white-screened the salon sidebar and the salon
//      registration page.
//   2. No footer / reviews inside the app (both customer and salon side); the
//      public website keeps both.
//   3. The hamburger and the notification bell in the in-app top bar.
//   4. My-bookings cards on an iPad.
//
// The API/Firebase/socket stubs mirror src/App.test.jsx — none of that
// plumbing is what these tests are about.
const { salonProfile, userSalonList, userSalonListPublic, bookedSalonList } = vi.hoisted(() => ({
  salonProfile: vi.fn(),
  userSalonList: vi.fn(),
  userSalonListPublic: vi.fn(),
  bookedSalonList: vi.fn(),
}));

vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: vi.fn(() => ({})) }));
vi.mock('firebase/messaging', () => ({
  getMessaging: vi.fn(() => ({})),
  getToken: vi.fn(() => Promise.resolve('')), isSupported: vi.fn(() => Promise.resolve(false)),
  deleteToken: vi.fn(() => Promise.resolve()), onMessage: vi.fn(),
}));

vi.mock('./lib/api', async () => {
  const actual = await vi.importActual('./lib/api');
  const api = new Proxy({ salonProfile, userSalonList, userSalonListPublic, bookedSalonList }, {
    get: (target, key) => (key in target
      ? target[key]
      : vi.fn(() => Promise.resolve({ status: 'SUCCESS', data: {} }))),
  });
  return { ...actual, api };
});

vi.mock('./lib/push', () => {
  const noop = () => {};
  const stub = name => vi.fn(() => Promise.resolve({ state: 'unsupported', token: '', name }));
  return {
    setupPush: vi.fn(() => Promise.resolve({ token: '', unsubscribe: noop })),
    getPushToken: stub('getPushToken'),
    getPushStatus: stub('getPushStatus'),
    isPushConfigured: vi.fn(() => true),
    notificationActionLimit: vi.fn(() => 2),
    deletePushToken: stub('deletePushToken'),
    displayNotification: noop,
    closeNotification: noop,
    getNotificationRoute: vi.fn(() => ({ name: 'home', params: {} })),
    isActionableNotification: vi.fn(() => false),
    isEmbeddedFrame: vi.fn(() => false),
    normalizePushPayload: vi.fn(payload => ({ title: '', body: '', data: {}, type: '', hasData: false, ...payload })),
    recordForegroundMessage: noop,
    watchNotificationPermission: vi.fn(() => () => {}),
    // The partner landing page carries the signed-out buzzer check, which reads
    // the live permission through lib/push.
    readNotificationPermission: vi.fn(() => Promise.resolve('granted')),
    requestNotificationPermission: vi.fn(() => Promise.resolve('granted')),
  };
});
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
vi.mock('./lib/socket', () => ({
  subscribeToLiveUpdates: vi.fn(() => () => {}),
  resetLiveUpdatesSocket: vi.fn(),
}));
vi.mock('./lib/buzzer', () => ({ playBuzzer: vi.fn(), unlockBuzzer: vi.fn() }));

import * as push from './lib/push';
import { clearInstallPrompt } from './lib/install';
import App from './App';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const setPath = value => { window.history.replaceState({}, '', value); };
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

let container;
let root;

const mount = async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root.render(<App />); });
  await flush();
};

const signIn = (role, path) => {
  localStorage.setItem('isLoggedIn', 'true');
  localStorage.setItem('userType', role);
  localStorage.setItem('isNewSalon', 'false');
  localStorage.setItem('mynaai', JSON.stringify({ token: 'test-token' }));
  localStorage.setItem('mynaaiUser', JSON.stringify(
    role === 'SALON'
      ? { salon: { salonId: 'salon-1', profileCompleted: true } }
      : { userId: 'user-1' },
  ));
  setPath(path);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // The deferred install prompt is module state: a prompt captured by one test
  // must not still be answering the next test's tap.
  clearInstallPrompt();
  delete window.deferredPWAInstallPrompt;
  setPath('/');
  userSalonList.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { salons: [] } });
  userSalonListPublic.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { salons: [] } });
  bookedSalonList.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { bookings: [] } });
  salonProfile.mockReset().mockResolvedValue({
    status: 'SUCCESS',
    data: { salon: { salonId: 'salon-1', salonName: 'Golden Scissors', profileCompleted: true, isOpen: true, subscriptionExpired: false } },
  });
});

afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.clearAllMocks();
});

// ── 1. The crash ────────────────────────────────────────────────────────────
// `Download` was referenced in two places in App.jsx (the sidebar Install
// button and the salon registration header) without ever being imported. React
// evaluates the JSX on render, so the salon portal threw and white-screened.
describe('Install affordances render without a ReferenceError', () => {
  // Fires the real event the app listens for, for the cases where the browser
  // does offer its own install dialog.
  const fireInstallPrompt = async () => {
    await act(async () => {
      const event = new Event('beforeinstallprompt');
      event.prompt = () => Promise.resolve();
      event.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(event);
    });
    await flush();
  };

  it('renders the salon portal shell with an Install button', async () => {
    signIn('SALON', '/queue');
    await mount();
    await fireInstallPrompt();

    // The shell is on screen (no white screen) …
    expect(container.querySelector('.app-shell')).not.toBeNull();
    // … and the Install control that referenced `Download` is really rendered.
    const install = container.querySelector('.install-side-button');
    expect(install).not.toBeNull();
    expect(install.textContent).toContain('Install My Naai');
    // A lucide icon renders an <svg>; if `Download` were undefined React would
    // have thrown before reaching this point.
    expect(install.querySelector('svg')).not.toBeNull();
  });

  it('renders the customer shell with an Install button', async () => {
    signIn('USER', '/home');
    await mount();
    await fireInstallPrompt();

    expect(container.querySelector('.app-shell')).not.toBeNull();
    expect(container.querySelector('.install-side-button svg')).not.toBeNull();
  });

  // Reported as "when we click on install it feels stuck, or there is UI
  // somewhere but it never shows": the button used to exist ONLY after
  // `beforeinstallprompt`, and a spent/failed prompt left it doing nothing.
  it('offers install even before the browser announces a prompt, and always answers', async () => {
    signIn('USER', '/home');
    await mount();

    // No beforeinstallprompt was fired: the control is still there.
    const install = container.querySelector('.install-side-button');
    expect(install).not.toBeNull();

    await act(async () => { install.click(); });
    await flush();

    // …and the tap produces the step-by-step guide instead of silence. It is
    // portalled to <body> (the bar's backdrop-filter would otherwise clip a
    // fixed overlay to the bar itself), so it is not inside the mount.
    expect(container.querySelector('.modal-card')).toBeNull();
    const guide = document.querySelector('.modal-card');
    expect(guide).not.toBeNull();
    expect(guide.textContent).toMatch(/install my naai/i);
    expect(guide.querySelectorAll('.ios-install-steps li').length).toBeGreaterThan(0);
  });

  it('uses the browser prompt once, then falls back to the guide', async () => {
    signIn('USER', '/home');
    await mount();
    await fireInstallPrompt();

    const install = container.querySelector('.install-side-button');
    await act(async () => { install.click(); });
    await flush();
    // The prompt was accepted: nothing is left to install.
    expect(container.querySelector('.modal-card')).toBeNull();
    expect(container.querySelector('.install-side-button')).toBeNull();
  });
});

// ── 2. App vs website chrome ────────────────────────────────────────────────
describe('The app has no website footer or reviews', () => {
  it('drops the footer and the review carousel on the customer home screen', async () => {
    signIn('USER', '/home');
    await mount();

    expect(container.querySelector('.home-screen')).not.toBeNull();
    expect(container.querySelector('.site-footer')).toBeNull();
    expect(container.querySelector('.testimonial-section')).toBeNull();
  });

  it('drops them on the in-app info pages too', async () => {
    signIn('USER', '/about');
    await mount();

    expect(container.querySelector('.info-screen')).not.toBeNull();
    expect(container.querySelector('.site-footer')).toBeNull();
    expect(container.querySelector('.testimonial-section')).toBeNull();
  });

  it('drops them on the salon partner side', async () => {
    signIn('SALON', '/queue');
    await mount();

    expect(container.querySelector('.app-shell.salon-shell')).not.toBeNull();
    expect(container.querySelector('.site-footer')).toBeNull();
    expect(container.querySelector('.testimonial-section')).toBeNull();
  });

  it('KEEPS the footer on the public website, and no reviews on the home page', async () => {
    setPath('/');
    await mount();

    // Guests still get the footer — this is the control case that proves the
    // app rule is scoped to the signed-in shell. The review wall is separate:
    // the client asked for it to leave the home page, so it is absent here even
    // though this is the logged-out marketing page.
    expect(container.querySelector('.guest-shell')).not.toBeNull();
    expect(container.querySelector('.site-footer')).not.toBeNull();
    expect(container.querySelector('.testimonial-section')).toBeNull();
  });

  it('keeps the review wall on the salon partner page, where it still sells', async () => {
    setPath('/salon-partner');
    await mount();

    expect(container.querySelector('.partner-screen')).not.toBeNull();
    expect(container.querySelector('.testimonial-section')).not.toBeNull();
  });
});

// ── 3. The in-app top bar: hamburger + bell ─────────────────────────────────
// Below 1024px there is no sidebar, and the bottom nav only renders on the four
// primary routes — so utility screens had NO navigation at all on a tablet.
describe('In-app top bar', () => {
  const menuButton = () => container.querySelector('.mobile-menu-button');
  const bell = () => container.querySelector('.mobile-shell-bar .notification-button');

  it('renders a hamburger and a notification bell', async () => {
    signIn('USER', '/home');
    await mount();

    expect(menuButton()).not.toBeNull();
    expect(bell()).not.toBeNull();
    // Both must actually draw their icon.
    expect(menuButton().querySelector('svg')).not.toBeNull();
    expect(bell().querySelector('svg')).not.toBeNull();
    // Closed to begin with, and labelled for screen readers.
    expect(menuButton().getAttribute('aria-expanded')).toBe('false');
    expect(menuButton().getAttribute('aria-label')).toBe('Open menu');
    expect(bell().getAttribute('aria-label')).toBe('Notifications');
  });

  // The app's lockup is the monogram, the name and "Look Good · Feel Great".
  // On a phone the wordmark comes back (it is dropped on the guest site bar
  // where the pills need the room) and the tagline is drawn under it.
  it('carries the app lockup — name and tagline — on phones', async () => {
    signIn('USER', '/home');
    await mount();

    const bar = container.querySelector('.mobile-shell-bar');
    expect(bar.querySelector('.brand-word').textContent).toBe('My Naai');
    expect(bar.querySelector('.brand-tagline').textContent).toBe('Look Good · Feel Great');
  });

  it('opens a menu with every route, install and sign out', async () => {
    signIn('USER', '/home');
    await mount();

    await act(async () => { menuButton().click(); });
    await flush();

    expect(menuButton().getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.mobile-shell-bar.menu-open')).not.toBeNull();
    const labels = Array.from(container.querySelectorAll('.mobile-shell-menu button')).map(node => node.textContent.trim());
    // All four customer destinations plus notifications and sign out. The old
    // "Products" tab is retired — the Naai Shop is the only product surface.
    // The customer tabs are the mobile app's own four words, in the app's
    // order (Home, Bookings, Shop, Profile) — see USER_NAV.
    expect(labels).toEqual(expect.arrayContaining(['Home', 'Naai Shop', 'My bookings', 'Profile', 'Notifications', 'Sign out']));
    expect(labels).not.toContain('Products');
  });

  it('lists the salon routes for a partner session', async () => {
    signIn('SALON', '/queue');
    await mount();

    await act(async () => { menuButton().click(); });
    await flush();

    const labels = Array.from(container.querySelectorAll('.mobile-shell-menu button')).map(node => node.textContent.trim());
    expect(labels).toEqual(expect.arrayContaining(['Customer queue', 'History', 'Naai Shop', 'Account']));
    // The retired partner product list has no tab on this side either.
    expect(labels).not.toContain('Products');
    expect(container.querySelector('.mobile-shell-menu-role').textContent).toContain('Salon partner');
  });

  // The whole point of the menu: a utility route on a tablet still has a way out.
  it('gives utility screens navigation, where the bottom nav is absent', async () => {
    signIn('USER', '/notifications');
    await mount();

    // No bottom nav on this route …
    expect(container.querySelector('.mobile-nav')).toBeNull();
    // … so the menu is the only navigation, and it must be there.
    expect(menuButton()).not.toBeNull();

    await act(async () => { menuButton().click(); });
    await flush();
    const home = Array.from(container.querySelectorAll('.mobile-shell-menu button')).find(node => node.textContent.trim() === 'Home');
    expect(home).not.toBeUndefined();

    await act(async () => { home.click(); });
    await flush();
    expect(window.location.pathname).toBe('/');
    // Navigating closes the menu — it must not outlive the tap.
    expect(container.querySelector('.mobile-shell-bar.menu-open')).toBeNull();
  });

  it('closes on Escape', async () => {
    signIn('USER', '/home');
    await mount();

    await act(async () => { menuButton().click(); });
    await flush();
    expect(container.querySelector('.mobile-shell-bar.menu-open')).not.toBeNull();

    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    await flush();
    expect(container.querySelector('.mobile-shell-bar.menu-open')).toBeNull();
  });

  it('routes the bell to notifications and marks it current', async () => {
    signIn('USER', '/home');
    await mount();

    await act(async () => { bell().click(); });
    await flush();

    expect(window.location.pathname).toBe('/notifications');
    expect(bell().getAttribute('aria-current')).toBe('page');
  });
});

// ── 4. Bottom-bar labels ────────────────────────────────────────────────────
// The bar used to build its text with
//   label.replace('Customer ', '').replace('My ', '')
// which chopped the capital off the front of the word: an iPad screenshot
// showed a lowercase "bookings" tab sitting between "Discover" and "Products"
// (that "Products" tab is gone now; the shop replaced it). The wording itself
// now follows the phone app: Home, Bookings, Shop, Profile.
describe('Bottom navigation labels', () => {
  const tabLabels = () => Array.from(container.querySelectorAll('.mobile-nav button span')).map(node => node.textContent);

  it('capitalises every customer tab', async () => {
    signIn('USER', '/home');
    await mount();

    const labels = tabLabels();
    expect(labels).toEqual(['Home', 'Bookings', 'Shop', 'Profile']);
    // Nothing may start lowercase — that is the exact defect.
    labels.forEach(label => expect(label[0]).toBe(label[0].toUpperCase()));
  });

  it('opens the Naai Shop from the customer tab bar', async () => {
    signIn('USER', '/home');
    await mount();

    const shopTab = Array.from(container.querySelectorAll('.mobile-nav button')).find(node => node.textContent.includes('Shop'));
    expect(shopTab).toBeTruthy();
    await act(async () => { shopTab.click(); });
    await flush();

    expect(window.location.pathname).toBe('/shop');
    expect(container.querySelector('.shop-screen')).not.toBeNull();
    // The header carries no tagline any more (every page subtitle is gone), and
    // it is the customer's shop, not the partner's: the delivery copy says
    // "your door" for a customer, and that is asserted where it is rendered.
    expect(container.querySelector('.shop-screen .page-header p')).toBeNull();
    expect(container.textContent).not.toContain('Grooming stock for your salon');
    expect(container.querySelector('.mobile-nav button[aria-current="page"]')?.textContent).toContain('Shop');
  });

  it('capitalises every salon tab', async () => {
    signIn('SALON', '/queue');
    await mount();

    const labels = tabLabels();
    // Requests is the leads tab (booking REQUESTS, not the bookings the queue
    // works from), so it sits beside the queue.
    expect(labels).toEqual(['Queue', 'Requests', 'History', 'Shop', 'Account']);
    labels.forEach(label => expect(label[0]).toBe(label[0].toUpperCase()));
  });

  // The reported defect: a partner tapped Shop and got the CUSTOMER QUEUE. The
  // shop routes only had a branch inside the customer half of `render`, so on
  // the salon side every shop URL fell through to the final
  // `return <SalonQueueScreen/>`. Both roles now share one shop branch.
  it('opens the Naai Shop from the salon tab bar, not the queue', async () => {
    signIn('SALON', '/queue');
    await mount();
    expect(container.querySelector('.salon-queue-screen')).not.toBeNull();

    const shopTab = Array.from(container.querySelectorAll('.mobile-nav button')).find(node => node.textContent.includes('Shop'));
    expect(shopTab).toBeTruthy();
    await act(async () => { shopTab.click(); });
    await flush();

    expect(window.location.pathname).toBe('/shop');
    expect(container.querySelector('.shop-screen')).not.toBeNull();
    // The queue must be GONE, not merely underneath the shop.
    expect(container.querySelector('.salon-queue-screen')).toBeNull();
    // The screen itself is the shop (the sidebar still LISTS "Customer queue",
    // so the assertion is about the content area, not the whole page).
    const content = container.querySelector('.workspace-content') || container;
    expect(content.textContent).not.toContain('No customers in queue');
    expect(content.querySelector('.shop-screen')).not.toBeNull();
    expect(container.querySelector('.mobile-nav button[aria-current="page"]')?.textContent).toContain('Shop');
  });

  it('opens the shop on a direct /shop link on the salon side too', async () => {
    signIn('SALON', '/shop');
    await mount();

    expect(container.querySelector('.shop-screen')).not.toBeNull();
    expect(container.querySelector('.salon-queue-screen')).toBeNull();
    // …and it is the partner's shop: the customer's copy is not on it.
    expect(container.querySelector('.shop-screen .page-header p')).toBeNull();
    expect(container.textContent).not.toContain('delivered to your door');
  });

  it('keeps a partner inside the shop on every shop route', async () => {
    // The same fall-through that sent Shop to the queue also swallowed the
    // product page, the cart and the order list.
    const routes = [
      ['/shopCart', '.shop-cart-screen'],
      ['/shopOrders', '.shop-orders-screen'],
      ['/shopProduct?productId=missing', '.shop-detail-page'],
    ];
    for (const [path, selector] of routes) {
      signIn('SALON', path);
      await mount();
      expect(container.querySelector(selector), path).not.toBeNull();
      expect(container.querySelector('.salon-queue-screen'), path).toBeNull();
      act(() => root.unmount());
      container.remove();
      container = null;
      root = null;
    }
  });

  it('gives a partner the same shop screens a customer gets', async () => {
    const shopShape = () => ({
      toolbar: Boolean(container.querySelector('.shop-toolbar')),
      facets: container.querySelectorAll('.shop-filters-selects select').length,
      grid: Boolean(container.querySelector('.shop-grid, .shop-empty, .shop-loading, .empty-state')),
      cartShortcut: Boolean(container.querySelector('.shop-header-action')),
    });

    signIn('USER', '/shop');
    await mount();
    const customer = shopShape();
    act(() => root.unmount());
    container.remove();

    signIn('SALON', '/shop');
    await mount();
    const salon = shopShape();

    // Same UI: one toolbar, the three facet selects, the grid, the cart shortcut.
    expect(customer).toEqual({ toolbar: true, facets: 3, grid: true, cartShortcut: true });
    expect(salon).toEqual(customer);
  });

  it('marks the open tab for assistive tech', async () => {
    signIn('USER', '/bookings');
    await mount();

    const current = container.querySelector('.mobile-nav button[aria-current="page"]');
    expect(current).not.toBeNull();
    expect(current.textContent).toContain('Bookings');
  });
});

// ── 5. An expired subscription closes two tabs, not the portal ──────────────
// It used to replace every partner screen with the renewal UI, so the only
// sign-out control a lapsed partner could reach was the one on that screen.
// The owner's rule is narrower: the Customer queue and Booking history close,
// everything else — profile, booking requests, shop orders, account — stays
// open, and the two closed tabs answer with a renew-or-shop modal. These tests
// pin the "everything else stays open" half; the modal itself is covered in
// src/SubscriptionGating.test.jsx.
describe('An expired subscription leaves the rest of the portal open', () => {
  const expiredSalon = {
    salonId: 'salon-1',
    salonName: 'Golden Scissors',
    ownerName: 'Rita Rao',
    addressLine1: '12 Market Road',
    genderType: 'FEMALE',
    latitude: 21.14,
    longitude: 79.08,
    services: [{ name: 'Hair cut' }],
    businessHours: [{ day: 'Monday', openingTime: '10:00', closingTime: '20:00' }],
    profileCompleted: true,
    isOpen: true,
    planType: 'monthly',
    planExpiryDate: '2020-01-31T00:00:00.000Z',
  };

  const signInExpiredSalon = path => {
    localStorage.setItem('isLoggedIn', 'true');
    localStorage.setItem('userType', 'SALON');
    localStorage.setItem('isNewSalon', 'false');
    localStorage.setItem('mynaai', JSON.stringify({ token: 'test-token' }));
    localStorage.setItem('mynaaiUser', JSON.stringify({ salon: expiredSalon }));
    setPath(path);
  };

  const currentPath = () => `${window.location.pathname}${window.location.search}`;
  const buttonByText = (scope, text) => Array.from(scope.querySelectorAll('button'))
    .find(node => node.textContent.trim() === text);

  beforeEach(() => {
    salonProfile.mockResolvedValue({ status: 'SUCCESS', data: { salon: expiredSalon } });
    vi.mocked(push.getPushStatus).mockResolvedValue({ state: 'needs-permission', reason: '' });
  });

  afterEach(() => {
    vi.mocked(push.getPushStatus).mockImplementation(() => Promise.resolve({ state: 'unsupported', token: '', name: 'getPushStatus' }));
  });

  it('renders the renewal screen without taking the rest of the portal away', async () => {
    signInExpiredSalon('/subscription?mode=RENEW&forceRenewal=true');
    await mount();

    expect(container.querySelector('.forced-renewal-screen')).not.toBeNull();
    // The paywall banner and the full-screen swap are gone…
    expect(container.querySelector('.subscription-lock-notice')).toBeNull();
    // …the partner keeps the portal chrome while they renew, so they can leave
    // the renewal screen for any other tab instead of being held on it.
    expect(container.querySelector('.sidebar-nav')).not.toBeNull();
    expect(container.querySelector('.sidebar-logout')).not.toBeNull();
    expect(container.querySelector('.subscription-gate-loading')).toBeNull();
  });

  it('still lets the partner sign out from the sidebar, with the app confirmation', async () => {
    signInExpiredSalon('/account');
    await mount();

    const signOut = container.querySelector('.sidebar-logout');
    expect(signOut).not.toBeNull();
    await act(async () => { signOut.click(); });
    await flush();

    // The app's own confirmation sheet first — never a native dialog, never an
    // immediate sign-out from a stray tap.
    expect(document.querySelector('.confirm-sheet')).not.toBeNull();
    expect(document.body.textContent).toContain('Log out of My Naai?');

    await act(async () => { buttonByText(document.body, 'Log out').click(); });
    await flush();

    expect(container.querySelector('.login-page')).not.toBeNull();
    expect(currentPath()).toBe('/login?role=SALON');
    expect(localStorage.getItem('mynaai')).toBeNull();
    expect(localStorage.getItem('mynaaiUser')).toBeNull();
  });
});

// ── The signed-out shell ────────────────────────────────────────────────────
// A visitor on a phone had no navigation below the header: the site links fold
// into the hamburger and the Login pill is the only other control. The public
// website now carries the same floating bottom bar as the signed-in app.
const currentPath = () => `${window.location.pathname}${window.location.search}`;
const buttonByText = (scope, text) => Array.from(scope.querySelectorAll('button'))
  .find(node => node.textContent.trim() === text);

describe('Signed-out bottom bar', () => {
  const bar = () => container.querySelector('.guest-mobile-nav');
  const tab = label => Array.from(container.querySelectorAll('.guest-mobile-nav button'))
    .find(node => node.textContent.trim() === label);

  it('gives a visitor the four app-style tabs', async () => {
    await mount();

    expect(container.querySelector('.guest-shell')).not.toBeNull();
    expect(bar()).not.toBeNull();
    expect(bar().getAttribute('aria-label')).toBe('Site navigation');
    expect(Array.from(bar().querySelectorAll('button span')).map(node => node.textContent))
      .toEqual(['Home', 'Shop', 'Partner', 'Login']);
    // Every tab draws an icon — the bar is icon-over-label like the app's.
    expect(bar().querySelectorAll('button > svg')).toHaveLength(4);
    // Gold marks the page you are on and nothing else. The Login tab used to
    // carry a gold icon on every page, which read as a permanently active
    // profile icon; the gold Login pill in the header is the call to action.
    expect(tab('Login').className).not.toContain('active');
    expect(tab('Login').className).not.toContain('guest-nav-login');
  });

  it('lights exactly one tab — the page you are on', async () => {
    await mount();

    const gold = () => Array.from(bar().querySelectorAll('button'))
      .filter(node => node.className.split(/\s+/).includes('active'))
      .map(node => node.textContent.trim());
    expect(gold()).toEqual(['Home']);

    // …and it moves with the page instead of sticking to the profile icon.
    setPath('/shop');
    await mount();
    expect(gold()).toEqual(['Shop']);

    setPath('/partner');
    await mount();
    expect(gold()).toEqual(['Partner']);
  });

  it('marks the page you are on', async () => {
    setPath('/shop');
    await mount();

    const active = bar().querySelector('button[aria-current="page"]');
    expect(active).not.toBeNull();
    expect(active.textContent).toContain('Shop');
  });

  it('opens the login page from the bar', async () => {
    await mount();

    await act(async () => { tab('Login').click(); });
    await flush();

    expect(currentPath()).toBe('/login');
    expect(container.querySelector('.login-page')).not.toBeNull();
  });
});

// ── Logout, end to end ──────────────────────────────────────────────────────
// "Logout is not working." The mirrors (IndexedDB + CacheStorage) are what an
// installed app restores from, and they are deleted asynchronously — so logout
// also writes a synchronous tombstone that the boot lookup honours.
describe('Signing out', () => {
  it('clears the session, lands on the public site and leaves the tombstone', async () => {
    signIn('USER', '/account');
    await mount();

    const logout = container.querySelector('.customer-logout');
    expect(logout).not.toBeNull();
    await act(async () => { logout.click(); });
    await flush();

    expect(document.querySelector('.confirm-sheet')).not.toBeNull();
    await act(async () => { buttonByText(document.body, 'Log out').click(); });
    await flush();
    await flush();

    // Signed out, on the public home — not still on the account screen.
    expect(container.querySelector('.guest-shell')).not.toBeNull();
    expect(container.querySelector('.app-shell')).toBeNull();
    expect(currentPath()).toBe('/');
    // Every local key is gone…
    expect(localStorage.getItem('mynaai')).toBeNull();
    expect(localStorage.getItem('mynaaiUser')).toBeNull();
    expect(localStorage.getItem('isLoggedIn')).toBeNull();
    // …and the tombstone stops a leftover mirror from signing them back in.
    expect(localStorage.getItem('mynaaiSignedOut')).toBeTruthy();
  });
});

describe('Salon partner signing out', () => {
  it('signs out from the partner account screen', async () => {
    salonProfile.mockResolvedValue({
      status: 'SUCCESS',
      data: {
        salon: {
          salonId: 'salon-1', salonName: 'Golden Scissors', ownerName: 'Ravi', addressLine1: '1 Main Road',
          genderType: 'UNISEX', latitude: 21.1, longitude: 79.1, isOpen: true, subscriptionExpired: false,
          profileCompleted: true, services: [{ id: 's1', name: 'Cut', price: 200, duration: 30 }],
          businessHours: { openingTime: '09:00', closingTime: '21:00' },
        },
      },
    });
    signIn('SALON', '/account');
    await mount();

    const logout = container.querySelector('.partner-logout');
    expect(logout).not.toBeNull();
    await act(async () => { logout.click(); });
    await flush();

    expect(document.querySelector('.confirm-sheet')).not.toBeNull();
    await act(async () => { buttonByText(document.body, 'Log out').click(); });
    await flush();
    await flush();

    // A partner signing out lands on the salon login (role preselected), the
    // same place the sidebar and the phone menu send them — not the public home.
    expect(container.querySelector('.app-shell')).toBeNull();
    expect(container.querySelector('.login-page')).not.toBeNull();
    expect(currentPath()).toBe('/login?role=SALON');
  });

  it('signs out from the sidebar / phone menu and lands on the salon login', async () => {
    salonProfile.mockResolvedValue({
      status: 'SUCCESS',
      data: {
        salon: {
          salonId: 'salon-1', salonName: 'Golden Scissors', ownerName: 'Ravi', addressLine1: '1 Main Road',
          genderType: 'UNISEX', latitude: 21.1, longitude: 79.1, isOpen: true, subscriptionExpired: false,
          profileCompleted: true, services: [{ id: 's1', name: 'Cut', price: 200, duration: 30 }],
          businessHours: { openingTime: '09:00', closingTime: '21:00' },
        },
      },
    });
    signIn('SALON', '/queue');
    await mount();

    const signOut = container.querySelector('.sidebar-logout') || container.querySelector('.mobile-shell-menu-logout');
    expect(signOut).not.toBeNull();
    await act(async () => { signOut.click(); });
    await flush();

    const sheet = document.querySelector('.confirm-sheet');
    expect(sheet).not.toBeNull();
    await act(async () => { buttonByText(sheet, 'Log out').click(); });
    await flush();
    await flush();

    expect(localStorage.getItem('mynaai')).toBeNull();
    expect(container.querySelector('.app-shell')).toBeNull();
    expect(currentPath()).toBe('/login?role=SALON');
  });
});

// The app's first screen, in the client's own screenshot: the Male / Female
// pill sits in the TOP BAR, between the wordmark and the bell, and the search
// field under it is the full width of the phone. On the website the pill used
// to live inside the search row, which cost the field a third of its width.
describe('The phone top bar carries the app filter', () => {
  const bar = () => container.querySelector('.mobile-shell-bar');
  const barPill = () => bar().querySelector('.bar-gender .gender-toggle');
  const barButtons = () => Array.from(barPill().querySelectorAll('button'));

  it('draws Male / Female as words in the bar, on the home tab', async () => {
    signIn('USER', '/home');
    await mount();

    expect(barPill()).not.toBeNull();
    // The app's pill is two words, not two symbols: `labelled`.
    expect(barPill().classList.contains('is-labelled')).toBe(true);
    expect(barButtons().map(node => node.textContent)).toEqual(['Male', 'Female']);
    // …and the row still holds the same control (it is one choice, two copies).
    expect(container.querySelector('.home-search-row .gender-toggle')).not.toBeNull();
  });

  it('is the list filter too: tapping Female marks both copies', async () => {
    signIn('USER', '/home');
    await mount();

    await act(async () => { barButtons()[1].click(); });
    await flush();

    expect(barButtons()[1].getAttribute('aria-pressed')).toBe('true');
    const rowButtons = container.querySelectorAll('.home-search-row .gender-toggle button');
    expect(rowButtons[1].getAttribute('aria-pressed')).toBe('true');
    expect(rowButtons[0].getAttribute('aria-pressed')).toBe('false');
  });

  it('is gone off the home tab, where the app has no filter to show', async () => {
    signIn('USER', '/bookings');
    await mount();

    expect(bar()).not.toBeNull();
    expect(bar().querySelector('.bar-gender')).toBeNull();
  });

  it('is not drawn for the salon side, which has no salon-type filter', async () => {
    signIn('SALON', '/queue');
    await mount();

    expect(bar().querySelector('.bar-gender')).toBeNull();
  });
});
