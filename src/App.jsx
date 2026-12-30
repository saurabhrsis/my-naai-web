import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CalendarCheck2,
  Camera,
  ChevronRight,
  CircleUserRound,
  // Download, // the install buttons now render themselves (InstallControl)
  HelpCircle,
  History,
  Home as HomeIcon,
  BellRing,
  Inbox,
  Info,
  LogOut,
  MapPin,
  Menu,
  // Package, // only the hidden Products tabs used this icon
  Scissors,
  ShoppingBag,
  Sparkles,
  Store,
  UsersRound,
  X,
  ShieldCheck,
} from 'lucide-react';
import { api, clearSession, getToken, isPlanExpiredResponse, isUnknownSalonResponse, resetPlanExpiredAlert, setToken } from './lib/api';
import { persistSession, readLocalSession, restoreSession } from './lib/session';
import { closeNotification, deletePushToken, displayNotification, getNotificationRoute, getPushStatus, getPushToken, isActionableNotification, isPushConfigured, normalizePushPayload, recordForegroundMessage, setupPush, watchNotificationPermission } from './lib/push';
import {
  ALERTS_BEFORE_OTP_MESSAGE,
  ALERTS_BLOCKED_MESSAGE,
  ALERTS_FINISHING_MESSAGE,
  ALERTS_REQUIRED_MESSAGE,
  ALERTS_UNCONFIGURED_MESSAGE,
  ALERTS_UNSUPPORTED_MESSAGE,
  IOS_ALERTS_REQUIRED_MESSAGE,
  isDeviceTokenError,
  isIosDevice,
  isIosPwaInstalled,
  isStandalone,
  promptsAvailable,
  readPermission,
  requestLocation,
  requestNotifications,
} from './lib/permissions';
import { InstallAppButton, InstallControl, LoginPermissionCard, NotificationSetupCard, PermissionSheet } from './components/PermissionUI';
import { watchInstallPrompt } from './lib/install';
import { BuzzerTestCard } from './components/BuzzerTestCard';
import { BOOKING_ALERT_WINDOW_MS, BookingRequestAlert } from './components/BookingRequestAlert';
// The deviceToken rule is shared (lib/apiPayload) so the Alerts & permissions
// card's end-to-end test alert follows the same mobile contract as sign-in.
import { normalizeDeviceToken, withDeviceToken } from './lib/apiPayload';
import { clearDeviceTokenSync, holdRelogin, keepDeviceTokenSynced, rememberLoginToken } from './lib/deviceToken';
import { alertIdentity, claimAlertDelivery, playBuzzer, unlockBuzzer } from './lib/buzzer';
import { resetLiveUpdatesSocket } from './lib/socket';
import { armStoredReminders } from './lib/reminders';
import { useSalonGender } from './lib/salonGender';
import { peekPendingRoute, popPendingRoute, stashPendingRoute } from './lib/pendingRoute';
import { legacyHashToRoute, parseRoutePath, routeToPath, softNavigate } from './lib/routes';
import { DEFAULT_SERVICES } from './lib/defaultServices';
import { getSubscriptionState, freePlanForScreen, getLivePlanCatalog } from './lib/planDetails';
import { getSalonSubscriptionProfile, salonProfileFromResponse, salonProfileNeedsCompletion as salonNeedsProfileCompletion } from './lib/salonProfile';
import { flagIsFalse, flagIsTrue } from './lib/flags';
import { STATE_OPTIONS } from './lib/stateOptions';
import {
  AccountScreen,
  BookingsScreen,
  DelayRequestScreen,
  HomeScreen,
  InfoScreen,
  NotificationsScreen,
  // ProductsScreen, // hidden: the old salon-product list is replaced by the
  // shop (see USER_NAV below) — the screen itself is kept in UserScreens.jsx.
  SalonDetailScreen,
  ScheduleScreen,
  ServicesScreen,
  PartnerScreen,
  GenderToggle,
} from './components/UserScreens';
import {
  BookingRequestScreen,
  EditSalonProfileScreen,
  SalonAccountScreen,
  SalonHistoryScreen,
  // SalonProductsScreen, // hidden: partners manage stock in the shop now — the
  // screen itself is kept in SalonScreens.jsx.
  SalonQueueScreen,
} from './components/SalonScreens';
// The menu editor is its own screen and its own file — it shares nothing with
// the profile editor except the shape of a service row.
import { EditSalonServicesScreen } from './components/EditSalonServices';
import { SalonLeadsScreen } from './components/SalonLeads';
import { SubscriptionEndedModal } from './components/SubscriptionEndedModal';
import { BookingActivationScreen } from './components/BookingActivationScreen';
import { isBookingReady, markBookingReady, markTrialOffered, salonBookingReady, wasTrialOffered } from './lib/bookingActivation';
import { createSalonOnFreePlan } from './lib/salonRegistration';
import { ImageSourcePicker } from './components/ImageSourcePicker';
import { clearPendingSalonPhotos, stashPendingSalonPhotos } from './lib/pendingSalonPhotos';
import { ShopProductDetailScreen, ShopScreen } from './components/ShopScreen';
import { ShopCartScreen, ShopCheckoutScreen } from './components/ShopCartCheckout';
import { shopStorageOwnerId } from './lib/shopBuyer';
import { adoptGuestCart } from './lib/shopOrders';
import { pushCartAdd } from './lib/shopServerSync';
import { ShopOrderScreen, ShopOrdersScreen } from './components/ShopOrders';
import { SubscriptionScreen } from './components/SubscriptionScreen';
import { ConfirmProvider, LOGOUT_CONFIRM, useConfirm } from './components/ConfirmDialog';
import { SALON_ABOUT_CONTENT, SALON_FAQ_CONTENT, SALON_TERMS_CONTENT } from './lib/salonContent';
import { Button, Field, Modal, SelectField, Spinner, SurfaceProvider, getErrorMessage, cx } from './components/Shared';

// `label` is the full sidebar/menu wording; `short` is what the bottom bar
// shows when the full one will not fit. Both are written out properly — the bar
// must never derive its text by trimming a prefix off `label` (that is what
// produced a lowercase "bookings" tab).
// The customer tabs are the mobile app's tabs, in the app's order: Home,
// Bookings, Shop, Profile. The labels follow the app too — the same four words
// people already know from their phone, instead of the old "Discover" and
// "Account" wording, which only ever existed on the website.
const USER_NAV = [
  { name: 'home', label: 'Home', short: 'Home', icon: HomeIcon },
  { name: 'bookings', label: 'My bookings', short: 'Bookings', icon: CalendarCheck2 },
  // The Naai Shop is a first-class tab for customers too: the admin's catalog
  // (shop_products) is sold to people, not only to salons buying stock.
  { name: 'shop', label: 'Naai Shop', short: 'Shop', icon: ShoppingBag },
  // Old customer "Products" tab — retired. It listed the legacy products API
  // (`/api/products/get-all-salons-products-list`), which is not the catalog the
  // shop sells, so customers saw two different product lists. The Naai Shop tab
  // above is now the only product surface. Commented out, not deleted: the screen
  // (ProductsScreen) is still in UserScreens.jsx if it is ever needed again.
  // { name: 'products', label: 'Products', short: 'Products', icon: Package },
  { name: 'account', label: 'Profile', short: 'Profile', icon: CircleUserRound },
];
// The three tabs a lapsed plan closes, kept next to the nav they describe so the
// list and the tabs cannot drift apart: the Customer queue (the day's work), the
// Booking requests the salon answers from it, and Booking history (the record of
// finished bookings) are what a partner is paying for.
//
// `bookingRequest` — the single-request screen a push alert opens — is on the
// list too: leaving it open was a way around the Requests tab, where a partner
// with an ended plan could still accept or reject a lead from the alert and
// never see the notice.
const RESTRICTED_SALON_ROUTES = new Set(['queue', 'bookingRequests', 'bookingRequest', 'history']);

const SALON_NAV = [
  { name: 'queue', label: 'Customer queue', short: 'Queue', icon: UsersRound },
  // Requests ≠ bookings. The queue works from accepted BOOKINGS; this tab is the
  // salon's LEADS — every request that arrived, what was accepted, rejected or
  // auto-cancelled, and the answer rate. Both tables are separate on the server.
  { name: 'bookingRequests', label: 'Booking requests', short: 'Requests', icon: Inbox },
  { name: 'history', label: 'History', short: 'History', icon: History },
  { name: 'shop', label: 'Naai Shop', short: 'Shop', icon: ShoppingBag },
  // Old partner "Products" tab — retired for the same reason as the customer one:
  // it edited the legacy products table instead of the shop catalog the shop
  // sells, so a partner's edits never reached the storefront. The shop tab is
  // now the single product surface on this side too. SalonProductsScreen is kept
  // in SalonScreens.jsx, unused, rather than deleted.
  // { name: 'salonProducts', label: 'Products', short: 'Products', icon: Package },
  { name: 'account', label: 'Account', short: 'Account', icon: CircleUserRound },
];

// The stored session is owned by src/lib/session.js, which keeps three copies of
// it: localStorage (the synchronous one every render reads), IndexedDB (the one
// the notification worker reads for Accept/Reject/Delay) and CacheStorage (the
// only one an app installed *after* signing in can still reach on a platform
// that isolates Web Storage, which iOS does). Reading here is deliberately
// forgiving — a session that lost one of its companion keys is repaired rather
// than treated as "please log in again".
// Shown once on the login form after the shell signed the user out because
// this device's notification token changed (browser tab → installed app), and
// for the shop's one-line "sign in to place this order" note. Both are the same
// small notice strip; the key lives in lib/loginNotice so the shop can write it
// without importing this file.
import { clearLoginNotice, peekLoginNotice } from './lib/loginNotice';
export { RELOGIN_NOTICE_KEY } from './lib/loginNotice';
export const TOKEN_CHANGED_NOTICE = 'You opened My Naai on a new app or browser, so booking alerts need to be linked to this one. Please sign in again — it takes one OTP and your alerts will work here.';

function readStoredSession() {
  const stored = readLocalSession();
  if (!stored) return null;
  return { role: stored.role, user: stored.user, userId: stored.userId, isNewSalon: stored.isNewSalon };
}

function saveSession(session) {
  const role = String(session.role || '').toUpperCase();
  const user = session.user || {};
  if (session.token) setToken(session.token);
  // persistSession writes localStorage synchronously (so the very next read in
  // this same tick sees the session) and mirrors the rest in the background.
  const stored = persistSession({ token: session.token || getToken(), role, user, isNewSalon: session.isNewSalon, userId: session.userId });
  const userId = stored?.userId || session.userId || user?.userId || user?.salon?.salonId || user?.salonId || user?.id || '';
  return { ...session, role, user, userId, isNewSalon: Boolean(stored?.isNewSalon || session.isNewSalon) };
}

// History routing (real paths, no hashes, in src/lib/routes.js): `/` is the
// home page, `/salon/<id>` a salon's public page, `/<screen>?<query>` the rest
// — `/privacy-policy` maps to the `privacy` route via segment aliases.
// `navigate` writes paths, `getRouteFromPath` reads them back into
// `{ name, params }`. It runs on first paint (refresh keeps your screen), on
// popstate (browser back/forward) and when another tab rewrites the stored
// session. It also accepts notification deep links — `/bookingRequest?…` for a
// partner, `/delay?…` for a customer — and upgrades legacy `#/...` links in
// place (readLocationRoute), which is why an unknown or role-mismatched screen
// falls back to the role's home instead of rendering a screen the shell has
// no branch for.
// The shop routes are shared by both roles: `shopStorageOwnerId` keeps their
// carts apart, and the screens read the role only for wording.
const SHOP_ROUTE_NAMES = ['shop', 'shopProduct', 'shopCart', 'shopCheckout', 'shopOrders', 'shopOrder'];
// 'products' and 'salonProducts' are no longer routes of their own — the retired
// Products tabs pointed at them. A stale /products link is aliased onto the shop
// in src/lib/routes.js, so it still lands somewhere useful.
const USER_ROUTE_NAMES = ['home', 'bookings', 'account', 'detail', 'salon', 'services', 'schedule', 'notifications', 'delay', 'about', 'faq', 'terms', 'privacy', 'contact', ...SHOP_ROUTE_NAMES];
const SALON_ROUTE_NAMES = ['queue', 'history', ...SHOP_ROUTE_NAMES, 'account', 'notifications', 'editProfile', 'editServices', 'bookingRequest', 'bookingRequests', 'subscription', 'salonAbout', 'salonFaq', 'salonTerms'];
// Every route a visitor may open WITHOUT an account — salons are browsable
// first, login only appears when they try to book (the client's headline
// ask). The info pages are public too: the site footer links About/FAQ/Terms/
// Privacy and a website's legal pages must never sit behind a login. `login`
// is handled by AppRoot itself, not by the guest shell.
// A visitor may browse the shop, open a product page AND fill a cart — the
// catalog and the basket are a public storefront; the account is asked for at
// the moment of purchase. So the cart and the checkout screen (which renders
// the sign-in gate for a visitor) are public routes too. `/shopOrders` is NOT:
// order history belongs to an account and lives in the signed-in dashboard.
const GUEST_ROUTE_NAMES = ['home', 'salon', 'shop', 'shopProduct', 'shopCart', 'shopCheckout', 'about', 'faq', 'terms', 'privacy', 'contact', 'partner'];
const PUBLIC_ROUTE_NAMES = [...GUEST_ROUTE_NAMES, 'login'];

// Every shop route renders the same component for a customer and for a salon
// partner. Returns the element, or `null` when the route is not a shop route
// (the caller then falls through to its role's own screens).
function renderShopRoute(route, props) {
  switch (route.name) {
    case 'shop': return <ShopScreen {...props} />;
    case 'shopProduct': return <ShopProductDetailScreen {...props} params={route.params} />;
    case 'shopCart': return <ShopCartScreen {...props} />;
    case 'shopCheckout': return <ShopCheckoutScreen {...props} />;
    case 'shopOrders': return <ShopOrdersScreen {...props} />;
    case 'shopOrder': return <ShopOrderScreen {...props} params={route.params} />;
    default: return null;
  }
}

function defaultRouteForRole(role) {
  return { name: String(role || '').toUpperCase() === 'SALON' ? 'queue' : 'home', params: {} };
}

// Accepts both the classic `#/<screen>?<query>` shape and the shareable
// per-salon link `#/salon/<id>?<query>` — the id nests in the path so the URL
// reads like a real link someone can paste into WhatsApp.
// parseRoutePath / routeToPath live in src/lib/routes.js (shared, no React
// cycle) and are re-exported here so existing imports keep working.
export { parseRoutePath, routeToPath };

// Read the browser location as a route, with legacy-hash upgrade: an old
// shared `#/salon/<id>` link (or a notification tap written in the hash era)
// still resolves, and the address bar is rewritten to the clean path so
// refreshes and the back button stay consistent.
function readLocationRoute() {
  const path = parseRoutePath(`${window.location.pathname}${window.location.search}`);
  if (!path.name) {
    const legacy = legacyHashToRoute(window.location.hash);
    if (legacy?.name) {
      window.history.replaceState({}, '', routeToPath(legacy.name, legacy.params));
      return legacy;
    }
  }
  return path;
}

export function getRouteFromPath(role) {
  const fallback = defaultRouteForRole(role);
  if (typeof window === 'undefined') return fallback;
  const route = readLocationRoute();
  const roleKey = String(role || '').toUpperCase();
  const knownRoutes = !roleKey ? PUBLIC_ROUTE_NAMES : roleKey === 'SALON' ? SALON_ROUTE_NAMES : USER_ROUTE_NAMES;
  if (!knownRoutes.includes(route.name)) return fallback;
  return route;
}

// Validate a stashed resume path for the role that just logged in (the salon
// deep link a customer was browsing means nothing to a partner account).
export function resolveResumeRoute(role, hash) {
  if (!hash) return null;
  const parsed = parseRoutePath(hash.startsWith('#') ? hash.replace(/^#+/, '') : hash);
  const knownRoutes = String(role || '').toUpperCase() === 'SALON' ? SALON_ROUTE_NAMES : USER_ROUTE_NAMES;
  return knownRoutes.includes(parsed.name) ? parsed : null;
}

// Where a session that has just authenticated lands.
//
// "Salon account bante hi shop pe": a salon coming out of registration carries
// `landing: 'shop'` — wholesale product sales are the business, booking
// activation comes later — and that landing wins over everything else. It wins
// over a stashed guest route (a partner who wandered in from a customer page
// must not be resumed into it) and over the onboarding editor (registration
// already collected the profile, so a slow or failed profile probe must not
// divert a brand-new account there).
export function landingRouteForSession({ role, landing, resumeName, isNewSalon }) {
  const salon = String(role || '').toUpperCase() === 'SALON';
  if (salon && landing) return landing;
  if (salon && isNewSalon) return 'editProfile';
  if (resumeName) return resumeName;
  // "After login redirect the Salon to shop tab." The Naai Shop is the partner's
  // home: wholesale is the business, and it is also the one tab that is never
  // behind the booking gate — landing on the queue is what put the trial screen
  // in front of the partner on every single login.
  return salon ? 'shop' : 'home';
}

// Hand the API whatever token we have — and never hold the visitor hostage to
// it. Alerts are the product's own feature, so they are offered, explained and
// retryable; they are not a toll gate on the way in. If the API still insists on
// a deviceToken, `isDeviceTokenError` recognises the refusal and the alerts
// sheet answers it with one tap plus an automatic retry (see AuthFlow).
// The FCM token the login request carries. The backend stores THIS value and
// sends every notification to it, so it must be the browser's CURRENT token —
// Firebase's getToken() returns the live registration token (and rotates a
// stale subscription when needed). The persisted FCM_TOKEN is for diagnostics
// and recovery hints only; it is never safe to send it during login because it
// may belong to a deleted subscription or a different browser/PWA instance.
// A slow worker start-up is retried for a few seconds: login is the moment the
// backend learns the token, so it is worth waiting for a live answer.
const LOGIN_TOKEN_ATTEMPTS = 3;
const LOGIN_TOKEN_RETRY_MS = 1000;
async function resolveDeviceToken({ patient = true } = {}) {
  if (!isPushConfigured()) return '';
  const attempts = patient ? LOGIN_TOKEN_ATTEMPTS : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const token = normalizeDeviceToken(await getPushToken({ requestPermission: false }));
      if (token) return token;
    } catch (error) {
      console.debug(getErrorMessage(error, 'Could not read the browser notification token.'));
    }
    if (attempt < attempts - 1) await new Promise(resolve => setTimeout(resolve, LOGIN_TOKEN_RETRY_MS));
  }
  // Never fall back to localStorage here. A cached token is not proof that the
  // browser still owns the corresponding Firebase push subscription.
  return '';
}

// The provider sits above the auth flow *and* the signed-in shell: logout is
// confirmed from both, and no screen may fall back to a blocking browser dialog.
export default function App() {
  return (
    <ConfirmProvider>
      <AppRoot />
    </ConfirmProvider>
  );
}

function AppRoot() {
  const [session, setSession] = useState(readStoredSession);
  const [route, setRoute] = useState(() => {
    if (!session) {
      // A first-visit deep link that needs an account goes through login and
      // resumes afterwards; guest routes render the public shell directly.
      // readLocationRoute also upgrades legacy `#/...` share links in place.
      const raw = readLocationRoute();
      if (raw.name && !PUBLIC_ROUTE_NAMES.includes(raw.name)) {
        stashPendingRoute(`${window.location.pathname}${window.location.search}`);
        return { name: 'login', params: {} };
      }
      if (!raw.name) return { name: 'home', params: {} };
      return raw;
    }
    return getRouteFromPath(session.role);
  });
  // Installing the app must not cost the user a sign-in.
  //
  // An installed app is a separate storage container on iOS (Web Storage,
  // IndexedDB and cookies are all per-container), so a device that is signed in
  // in the browser starts the installed app as a stranger — even though the
  // person installed the app *because* they were signed in. The one store both
  // containers share is the CacheStorage the session is mirrored into (see
  // src/lib/session.js), so an installed app that has no local session asks the
  // shared copies before it believes it is signed out.
  //
  // `restoring` is the splash that keeps that lookup from flashing a login form
  // at somebody who is already signed in. It only ever appears inside an
  // installed app with no local session; a browser tab renders immediately,
  // exactly as before.
  const [restoring, setRestoring] = useState(() => !session && isStandalone());
  useEffect(() => {
    if (session) return undefined;
    let cancelled = false;
    const finish = restored => {
      if (cancelled) return;
      setRestoring(false);
      if (!restored) return;
      setSession({ role: restored.role, user: restored.user, userId: restored.userId, isNewSalon: restored.isNewSalon });
      const target = getRouteFromPath(restored.role);
      setRoute(target);
      window.history.replaceState({}, '', routeToPath(target.name, target.params));
    };
    restoreSession().then(finish).catch(() => finish(null));
    // A browser that refuses IndexedDB and CacheStorage must not hold the app
    // hostage: the splash ends either way.
    const timer = window.setTimeout(() => finish(null), 2500);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, []);
  // The browser's install prompt is owned by src/lib/install.js: it can be used
  // once, it must never be awaited forever, and a device that cannot show it
  // must still get the manual steps. Every install control (sidebar, hamburger
  // menu, login pill) goes through it, so none of them can be the one that does
  // nothing when tapped.
  useEffect(() => watchInstallPrompt(), []);
  // Unlock the Web Audio buzzer on the first user gesture so a later booking
  // buzz can actually make a sound (browsers block audio until an interaction).
  useEffect(() => {
    const unlock = () => unlockBuzzer();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);
  const completeAuth = useCallback(async nextSession => {
    // A one-shot landing tab for the session that is being created right now
    // (a salon that has just finished registering lands on the Shop — wholesale
    // product sales are the business priority, booking activation comes later).
    // It is stripped before the session is stored, so a later reload goes back
    // to the normal role home.
    const landing = nextSession?.landing;
    let resolvedSession = nextSession;
    // Some salon login responses expose isNewSalon while others only expose
    // profileCompleted on the profile endpoint. Check both so an incomplete
    // partner can never briefly land on the normal queue dashboard.
    const role = String(nextSession?.role).toUpperCase();
    const alreadyIncomplete = flagIsTrue(nextSession?.isNewSalon) || flagIsFalse(nextSession?.user?.profileCompleted) || flagIsFalse(nextSession?.user?.salon?.profileCompleted);
    if (role === 'SALON' && alreadyIncomplete) {
      resolvedSession = { ...nextSession, isNewSalon: true };
    } else if (role === 'SALON' && nextSession.userId) {
      if (nextSession.token) setToken(nextSession.token);
      try {
        const response = await api.salonProfile({ salonId: nextSession.userId });
        // One flattening helper so a subscription record returned as a sibling
        // of `data.salon` is never dropped before the plan check below.
        const fetchedProfile = salonProfileFromResponse(response);
        const planState = getSubscriptionState(fetchedProfile);
        // `subscriptionExpired` is a cache this app writes, not an API field:
        // without explicitly clearing it here, a `true` from before the renewal
        // survives the merge above (the profile carries `isPlanActive`, not this
        // flag) and re-locks the salon on every later session read.
        const planFlag = planState.expired
          ? { subscriptionExpired: true }
          : planState.active ? { subscriptionExpired: false } : {};
        const profilePatch = {
          ...(nextSession.user || {}),
          ...fetchedProfile,
          ...planFlag,
        };
        resolvedSession = {
          ...nextSession,
          user: profilePatch,
          ...planFlag,
          ...(salonNeedsProfileCompletion(fetchedProfile) ? { isNewSalon: true } : {}),
        };
      } catch (profileError) {
        console.debug(getErrorMessage(profileError, 'Could not preflight salon profile completion.'));
        // The backend subscription record (planType / planStartDate /
        // planEndDate / isPlanActive — written by every purchase, including ones
        // made in the MOBILE app) is the arbiter even when get-salon fails. It
        // can travel in the rejection body and in the login response
        // (user.salon / user.salon.subscription). A partner who bought on the
        // mobile app must never be flagged expired — or bounced into onboarding
        // — on a web login just because this one call failed.
        const errorState = getSubscriptionState(salonProfileFromResponse({ data: profileError?.data }));
        const loginProfile = getSalonSubscriptionProfile({ user: nextSession.user });
        const loginState = getSubscriptionState(loginProfile);
        const recordActive = errorState.active || (!errorState.known && loginState.active);
        const recordExpired = errorState.expired || (!errorState.known && loginState.expired);
        if (recordActive) {
          resolvedSession = {
            ...nextSession,
            subscriptionExpired: false,
            user: { ...(nextSession.user || {}), subscriptionExpired: false },
            ...(salonNeedsProfileCompletion(loginProfile) ? { isNewSalon: true } : {}),
          };
        } else if (isPlanExpiredResponse(profileError) || recordExpired) {
          resolvedSession = { ...nextSession, subscriptionExpired: true, user: { ...(nextSession.user || {}), subscriptionExpired: true } };
        } else {
          // Any other profile error keeps the safe onboarding fallback so an
          // incomplete salon cannot reach the dashboard.
          resolvedSession = { ...nextSession, isNewSalon: true };
        }
      }
    }
    const { landing: _landing, ...sessionToStore } = resolvedSession || {};
    // A salon that has just come out of registration goes straight to the Shop,
    // so nothing on the way may flag it as unfinished. The profile probe above
    // counts a missing location or an empty service list as "needs completion",
    // and neither is part of the registration form — without this the brand-new
    // partner is bounced into the onboarding editor instead of the Shop. The
    // flags are cleared at every level the session reader looks at
    // (top-level, `user`, `user.salon`), because `persistSession` re-derives
    // `isNewSalon` from them on the way to storage.
    if (landing && String(sessionToStore.role || '').toUpperCase() === 'SALON') {
      const user = sessionToStore.user && typeof sessionToStore.user === 'object' ? sessionToStore.user : {};
      const salon = user.salon && typeof user.salon === 'object' ? user.salon : null;
      sessionToStore.isNewSalon = false;
      sessionToStore.user = {
        ...user,
        isNewSalon: false,
        profileCompleted: true,
        ...(salon ? { salon: { ...salon, isNewSalon: false, profileCompleted: true } } : {}),
      };
    }
    const stored = saveSession(sessionToStore);
    setSession(stored);
    // A visitor who filled a cart before signing in keeps every line: the
    // basket moves off this browser's guest slot onto the account (and up to
    // the server) BEFORE the resume route renders, so a resume into checkout
    // shows the same items rather than an empty cart. `adoptGuestCart` is a
    // no-op when there was nothing in the guest slot.
    adoptGuestCart(shopStorageOwnerId(stored)).forEach(line => {
      pushCartAdd(String(line.productId), line.qty);
    });
    // Guests who landed here from a salon page (Explore Salon → login) go straight
    // back to that exact salon; everyone else lands on their role home.
    const resume = resolveResumeRoute(stored.role, popPendingRoute());
    const nextRoute = landingRouteForSession({
      role: stored.role,
      landing,
      resumeName: resume?.name,
      isNewSalon: stored.isNewSalon,
    });
    const nextParams = nextRoute === 'editProfile'
      ? { isOnboarding: 'true' }
      : (resume?.name === nextRoute ? resume.params || {} : {});
    setRoute({ name: nextRoute, params: nextParams });
    window.history.replaceState({}, '', routeToPath(nextRoute, nextParams));
  }, []);
  // Sign-out, in the order that makes it stick.
  //
  // `clearSession()` writes the signed-out tombstone and drops the local keys
  // synchronously, then deletes the IndexedDB and CacheStorage mirrors. The
  // screen switches to the public site immediately (a logout must never look
  // like it did nothing while a cache delete runs), and the returned promise is
  // awaited so the mirrors are gone before this callback resolves. The tombstone
  // is what guarantees a half-finished delete cannot sign the user back in on
  // the next launch — see SIGNED_OUT_KEY in lib/session.js.
  const logout = useCallback(async () => {
    clearDeviceTokenSync();
    const cleared = clearSession();
    resetLiveUpdatesSocket();
    setSession(null);
    setRoute({ name: 'home', params: {} });
    window.history.replaceState({}, '', '/');
    // A refused storage API must not surface as an unhandled rejection.
    await Promise.resolve(cleared).catch(() => {});
  }, []);
  // The expired-subscription paywall's own sign-out. It clears exactly what a
  // normal logout clears, but lands on the LOGIN PAGE instead of the public
  // home: a partner locked out by an expired plan has to be able to sign back
  // in (salon role preselected, so one OTP is all it takes) — and the public
  // website is still one tap away from the login page's own "Browse salons"
  // link. `clearSession()` fires `mynaai:session-expired`, whose listener
  // routes to the app home; the route is set AFTER it (same React batch), so
  // the login page is what renders.
  const logoutToLogin = useCallback(async () => {
    clearDeviceTokenSync();
    const cleared = clearSession();
    resetLiveUpdatesSocket();
    setSession(null);
    const next = { name: 'login', params: { role: 'SALON' } };
    setRoute(next);
    window.history.replaceState({}, '', routeToPath(next.name, next.params));
    await Promise.resolve(cleared).catch(() => {});
  }, []);
  const updateSessionUser = useCallback((user, sessionPatch = {}) => setSession(current => {
    if (!current) return current;
    const nextUser = { ...current.user, ...user };
    const next = { ...current, ...sessionPatch, user: nextUser };
    // Every copy of the session has to stay current, not just localStorage: an
    // app installed later restores the salon profile it finds in the shared
    // cache, and a stale copy would open the installed app with the previous
    // profile (or, after onboarding, without it).
    persistSession(next);
    return next;
  }), []);
  useEffect(() => {
    const onRouteChange = () => {
      // Guests: path edits outside the public routes (notification deep links,
      // a pasted /bookings URL) are remembered and sent through login first.
      if (!readStoredSession()) {
        const raw = readLocationRoute();
        if (!raw.name) { setRoute({ name: 'home', params: {} }); return; }
        if (!PUBLIC_ROUTE_NAMES.includes(raw.name)) {
          stashPendingRoute(`${window.location.pathname}${window.location.search}`);
          setRoute({ name: 'login', params: {} });
          window.history.replaceState({}, '', '/login');
          return;
        }
        setRoute(raw);
        return;
      }
      setRoute(getRouteFromPath(session?.role));
    };
    window.addEventListener('popstate', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
    };
  }, [session?.role]);
  useEffect(() => {
    if (session?.role !== 'SALON' || !session.isNewSalon || route.name === 'editProfile') return;
    const next = { name: 'editProfile', params: { isOnboarding: 'true' } };
    setRoute(next);
    window.history.replaceState({}, '', '/editProfile?isOnboarding=true');
  }, [route.name, session?.isNewSalon, session?.role]);
  const navigate = useCallback((screen, params = {}, options = {}) => {
    if (screen === -1) { window.history.back(); return; }
    const next = typeof screen === 'object' ? screen : { name: screen, params };
    setRoute(next);
    const path = routeToPath(next.name, next.params);
    if (options.replace) window.history.replaceState({}, '', path); else window.history.pushState({}, '', path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);
  useEffect(() => {
    const onStorage = event => {
      if (['mynaai', 'mynaaiUser', 'userType', 'isLoggedIn', 'isNewSalon'].includes(event.key)) {
        const next = readStoredSession();
        setSession(next);
        if (next) setRoute(getRouteFromPath(next.role));
      }
    };
    const onSessionExpired = () => { deletePushToken().catch(error => console.debug(getErrorMessage(error, 'Could not clear the browser notification token.'))); resetLiveUpdatesSocket(); setSession(null); setRoute({ name: 'home', params: {} }); };
    // (A rotated push notification token no longer signs the user out — the
    // quiet re-sync in lib/deviceToken hands the new token over instead. The
    // old token-changed sign-out listener lived here and was the cause of
    // salons being logged out "after sometime" and "after refresh".)
    window.addEventListener('storage', onStorage);
    window.addEventListener('mynaai:session-expired', onSessionExpired);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('mynaai:session-expired', onSessionExpired);
    };
  }, []);
  // Re-arm per-booking reminders (30 minutes before the slot) that survived a
  // page reload. OS-scheduled reminders (TimestampTrigger browsers) live in
  // the service worker and need nothing here.
  useEffect(() => { armStoredReminders(); }, []);

  // The login page's back affordance in guest mode: return to exactly what
  // the user was browsing (usually a salon page) instead of trapping them at
  // an OTP form when they only came to look.
  const backToBrowse = useCallback(() => {
    // Only ever return to a page a guest may actually see: the stash can hold
    // a gated deep link (someone pasted /bookings), and resuming that would
    // bounce straight back to this same login page and lose the stash.
    const hash = popPendingRoute();
    const parsed = hash ? parseRoutePath(hash) : null;
    const next = parsed && GUEST_ROUTE_NAMES.includes(parsed.name) ? parsed : { name: 'home', params: {} };
    setRoute(next);
    window.history.replaceState({}, '', routeToPath(next.name, next.params));
  }, []);

  if (!session) {
    // An installed app with no local session checks the shared copies first
    // (the block above). Anything else renders immediately, exactly as before.
    if (restoring) return <SessionRestoreSplash />;
    const showLogin = route.name === 'login' || !PUBLIC_ROUTE_NAMES.includes(route.name);
    if (showLogin) return <AuthFlow onComplete={completeAuth} onBrowseBack={backToBrowse} initialRole={String(route.params?.role || '').toUpperCase() === 'SALON' ? 'SALON' : 'USER'} intent={route.params?.intent || ''} />;
    // /salon-partner (the salon-owner landing page) is where a partner tries
    // the portal before an account exists, so it carries the signed-out buzzer
    // check — reachable on iOS without signing in.
    return <GuestShell route={route} navigate={navigate} showBuzzerCheck={route.name === 'partner'} />;
  }
  return <AppShell session={session} route={route} navigate={navigate} onLogout={logout} onLogoutToLogin={logoutToLogin} onSessionUpdate={updateSessionUser} />;
}

// The pre-login shell: full salon discovery without an account. The header
// keeps login + install one tap away; every account-gated action (booking
// steps, bookmarks) funnels to login with the exact route remembered for
// afterwards. No onboarding slides, no marketing wall — salons first.
export function GuestShell({ route, navigate, showBuzzerCheck = false, notify: notifyProp = null }) {
  const [toast, setToast] = useState(null);
  // Phones cannot fit four route labels + Install + Login on one row: the row
  // used to overflow and pushed the Login pill half off the screen. The links
  // now fold into a dropdown panel opened from a hamburger, while the brand and
  // the Login pill stay pinned in the bar itself.
  const [menuOpen, setMenuOpen] = useState(false);
  const navbarRef = useRef(null);
  const guestNavRef = useRef(null);
  useReportNavHeight(guestNavRef);
  // Tells raised inside the website shell (the signed-out buzzer check, for one)
  // are forwarded to the host page as well as shown as a toast here.
  const notify = useCallback((type, message) => {
    notifyProp?.(type, message);
    setToast({ type, message });
    window.clearTimeout(notify.timer);
    notify.timer = window.setTimeout(() => setToast(null), 4000);
  }, [notifyProp]);
  const guestNavigate = useCallback((screen, params = {}, options = {}) => {
    if (screen === -1) { window.history.back(); return; }
    const name = typeof screen === 'object' ? screen.name : screen;
    if (GUEST_ROUTE_NAMES.includes(name)) return navigate(name, params, options);
    if (name !== 'login') {
      // Login is required beyond this point — carry the current salon (or the
      // discovery page) as the resume target unless the caller named one.
      const current = route.name === 'salon' && route.params?.salonId
        ? `/salon/${route.params.salonId}`
        : '/';
      stashPendingRoute(params.returnTo || current);
    } else if (params.returnTo) {
      stashPendingRoute(params.returnTo);
    }
    // Partner CTAs carry { role: 'SALON' } so the pair lands pre-selected on
    // the login page (/login?role=SALON — shareable, bookmarkable).
    return navigate('login', params, options);
  }, [navigate, route.name, route.params?.salonId]);
  // The public page runs as a small website: sticky navbar (logo → home, the
  // three site routes, Install + Login), the routed page, then the footer
  // that each screen renders itself. The navbar link labels match the hashes
  // (#/, #/about, #/contact) so deep links and clicks resolve identically.
  const currentPage = route.name === 'salon' ? '' : route.name;
  const siteLinks = [
    { name: 'home', label: 'Home' },
    // The shop is on the website itself, not only behind a partner login.
    { name: 'shop', label: 'Shop' },
    { name: 'about', label: 'About' },
    // Owners find their route straight from the navbar — no hunting.
    { name: 'partner', label: 'Salon partner' },
    { name: 'contact', label: 'Contact' },
  ];
  // The signed-out bottom bar. A visitor on a phone had no navigation at all
  // below the header: the site links fold into a hamburger and the only other
  // control is the Login pill, so the website read as a page rather than an app
  // — while the signed-in side has had a floating bar for years. Same four
  // slots, same circular icons, with Login as the gold one. About/Contact stay
  // in the hamburger.
  const guestTabs = [
    { name: 'home', label: 'Home', icon: HomeIcon },
    { name: 'shop', label: 'Shop', icon: ShoppingBag },
    { name: 'partner', label: 'Partner', icon: Store },
    { name: 'login', label: 'Login', icon: CircleUserRound },
  ];
  const goToSitePage = name => { setMenuOpen(false); guestNavigate(name); };
  // A dropdown that outlives the tap is a trap: close it on navigation (any
  // route change, including back/forward), on Escape, and on any tap outside
  // the header. No scroll lock — the panel is short and the page stays usable.
  useEffect(() => { setMenuOpen(false); }, [route.name, route.params?.salonId]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = event => { if (event.key === 'Escape') setMenuOpen(false); };
    const onPointerDown = event => { if (!navbarRef.current?.contains(event.target)) setMenuOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => { document.removeEventListener('keydown', onKeyDown); document.removeEventListener('pointerdown', onPointerDown); };
  }, [menuOpen]);
  return <div className="guest-shell">
    <header className={cx('site-navbar', menuOpen && 'menu-open')} ref={navbarRef}>
      <button type="button" className="site-navbar-brand" onClick={() => goToSitePage('home')} aria-label="My Naai — home"><Brand /></button>
      <nav className="site-nav-links" id="site-nav-links" aria-label="Site navigation">
        {siteLinks.map(link => (
          <button key={link.name} type="button" className={cx(currentPage === link.name && 'active')} aria-current={currentPage === link.name ? 'page' : undefined} onClick={() => goToSitePage(link.name)}>{link.label}</button>
        ))}
      </nav>
      <div className="site-navbar-actions">
        <InstallAppButton />
        <button className="guest-login-button" onClick={() => guestNavigate('login')}><CircleUserRound size={15} /> Login</button>
        <button
          type="button"
          className="site-nav-toggle"
          aria-expanded={menuOpen}
          aria-controls="site-nav-links"
          aria-label={menuOpen ? 'Close site menu' : 'Open site menu'}
          onClick={() => setMenuOpen(open => !open)}
        >
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
      </div>
    </header>
    <main className="guest-content">
      {route.name === 'partner'
        ? <PartnerScreen navigate={guestNavigate} showBuzzerCheck={showBuzzerCheck} />
        : route.name === 'salon'
          ? <SalonDetailScreen session={null} params={route.params} navigate={guestNavigate} notify={notify} />
          : route.name === 'shop'
            // The public storefront: the whole admin catalog is browsable
            // without an account; the first ADD asks for a sign-in.
            ? <ShopScreen session={null} navigate={guestNavigate} notify={notify} />
            : route.name === 'shopProduct'
              ? <ShopProductDetailScreen session={null} params={route.params} navigate={guestNavigate} notify={notify} />
              : route.name === 'shopCart'
                ? <ShopCartScreen session={null} navigate={guestNavigate} notify={notify} />
                : route.name === 'shopCheckout'
                  // A visitor never sees the address/payment form: this screen
                  // renders the sign-in gate and explains why an account is
                  // needed, then resumes here after auth.
                  ? <ShopCheckoutScreen session={null} navigate={guestNavigate} notify={notify} />
                  : ['about', 'faq', 'terms', 'privacy', 'contact'].includes(route.name)
                    ? <InfoScreen type={route.name} navigate={guestNavigate} />
                    : <HomeScreen session={null} navigate={guestNavigate} notify={notify} />}
      {/* The signed-out buzzer check lives on the page a tester can actually
          reach before an account exists — no login wall on iOS. */}
      {showBuzzerCheck && route.name !== 'partner' && <div className="guest-buzzer-test"><BuzzerTestCard notify={notify} /></div>}
    </main>
    {/* Phones and tablets only — the CSS hides .mobile-nav from 1024px up,
        where the site links sit inline in the header again. */}
    <nav className="mobile-nav guest-mobile-nav" ref={guestNavRef} aria-label="Site navigation">
      {guestTabs.map(tab => {
        const active = tab.name === 'login' ? route.name === 'login' : currentPage === tab.name;
        return (
          <button
            key={tab.name}
            type="button"
            className={cx(active && 'active')}
            aria-current={active ? 'page' : undefined}
            onClick={() => goToSitePage(tab.name)}
          >
            <tab.icon size={20} />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
    {toast && <div className="toast-position"><div className={cx('toast', `toast-${toast.type || 'info'}`)} role="status"><span className="toast-mark">{toast.type === 'error' ? '!' : '✓'}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss"><X size={15} /></button></div></div>}
  </div>;
}

function AuthFlow({ onComplete, onBrowseBack = null, initialRole = 'USER', intent = '' }) {
  // No splash view anymore — discovery is public and login is only shown when
  // the visitor actually needs an account, so the auth flow always opens here.
  const [view, setView] = useState('login');
  const [role, setRole] = useState(initialRole === 'SALON' ? 'SALON' : 'USER');
  const [salonAuthMode, setSalonAuthMode] = useState('login');
  const [salonRegistrationData, setSalonRegistrationData] = useState(null);
  const [step, setStep] = useState('phone');
  const [mobile, setMobile] = useState('');
  const [otp, setOtp] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A sign-out the app itself performed (notification token changed) explains
  // itself here, once, so the salon knows why they are looking at the OTP form.
  const [notice, setNotice] = useState(peekLoginNotice);
  // Where "Browse salons" goes: the page the visitor was browsing (usually the
  // salon whose Book button sent them here), or the public home. Read once, on
  // mount, so the control can be a real link — `popPendingRoute()` still runs on
  // the tap, so the stash is consumed exactly once either way.
  const [browseHref] = useState(() => peekPendingRoute() || '/');
  // The keyboard is welcome on arrival; the card sliding under the customer's
  // finger is not. Focusing an input below the fold scrolls the form panel, and
  // that scroll moved "Browse salons" ~50px up a moment after the page drew —
  // the tap then landed on the page behind it, which is the reported "Browse
  // salons does nothing, the login stays and the mobile field has the focus".
  // Focus it without scrolling, and keep the control where it was drawn.
  const stepInput = useRef(null);
  useEffect(() => {
    const input = stepInput.current;
    if (!input) return;
    try { input.focus({ preventScroll: true }); } catch { input.focus(); }
  }, [step]);
  // …and clear it once the page has drawn it, so a later visit starts blank.
  useEffect(() => { clearLoginNotice(); }, []);
  const [alertSheet, setAlertSheet] = useState({ open: false, state: 'needs-permission', required: false });
  // A refused sign-in (the API asked for a deviceToken) is retried automatically
  // the moment the alerts sheet lands a token, so the visitor taps Allow once and
  // their OTP request just continues — no "now press Continue again".
  const retryAfterAlerts = useRef(null);
  // A visitor who dismissed the alerts card must not have the browser popup
  // fired at them by the Continue tap a moment later.
  const alertsDeclined = useRef(false);

  // The browser token, obtained without ever blocking the visitor.
  //
  // Gesture-safe by construction: Safari drops a permission popup that happens
  // after an `await`, so everything before the ask is synchronous — the static
  // `Notification.permission` snapshot and the sync install/frame gates. No
  // token lookup or await runs before `requestNotifications()` is invoked,
  // which keeps the submit tap's gesture alive so the Allow popup actually
  // appears. (An earlier version awaited a token mint and a live permission
  // read first, and the popup never showed — the "try again and not getting
  // any" report.)
  //
  //   1. Permission never asked → the login page already shows a labelled
  //      Allow notifications action, and the Continue tap is a gesture-safe
  //      fallback for visitors who skip that action.
  //   2. Permission already granted → mint the LIVE Firebase token silently.
  //      Even a token held in React state may belong to an older browser/PWA
  //      subscription, so login verification always revalidates it.
  //   3. Blocked, unsupported or an iPhone that needs the Home Screen install →
  //      no popup can help. Return '' and let sign-in continue; if the API
  //      insists on a token, the alerts sheet answers it with the exact fix.
  const prepareDeviceToken = useCallback(async () => {
    if (!isPushConfigured()) return '';
    if (alertsDeclined.current) return '';
    // Sync gates first — no await before the ask, so the gesture survives. The
    // frame gate is inside `promptsAvailable('notifications')`: only a
    // cross-origin frame has the permission force-denied.
    if ((isIosDevice() && !isIosPwaInstalled()) || !promptsAvailable('notifications')) return '';
    const snapshot = (typeof Notification !== 'undefined' && Notification.permission) || 'default';
    // Do not treat a page-load `denied` snapshot as final. Chrome and several
    // Android/OEM browsers keep that value stale after the user re-allows the
    // site in Settings. `getPushToken()` reads the live Permissions API below;
    // only the `default` snapshot needs the gesture-bound popup here.
    if (snapshot === 'default') {
      const granted = await requestNotifications();
      if (granted !== 'granted') return '';
    }
    // Firebase's own getToken() already retries once the permission is granted.
    // Add patient retries only after this tap has just completed the permission
    // ask; a known denied/granted state should not delay OTP unnecessarily.
    const token = await resolveDeviceToken({ patient: snapshot === 'default' });
    return token;
  }, []);

  // Sign-in could not continue without a deviceToken. Say why in one line, show
  // the alerts sheet (which carries the exact fix for this device), and remember
  // the action so it runs itself as soon as alerts are on.
  // May this tap spend an OTP? The permission is the gate: a code sent without
  // it is a code the API will refuse at verify. Returns false only after opening
  // the alerts sheet, which carries the exact fix for this device and retries the
  // request as soon as alerts are on.
  //
  // Three callers deliberately skip the gate: a build with no alert
  // configuration (nothing to ask for), a customer who already said "Not now"
  // (their choice), and an iPhone tab that cannot prompt at all (the verify
  // error answers that one with the Home Screen steps).
  const alertsReadyForOtp = async () => {
    if (alertsDeclined.current || !isPushConfigured()) return true;
    if (isIosDevice() && !isIosPwaInstalled()) return true;
    let permission = 'default';
    try { permission = await readPermission('notifications'); } catch { permission = 'default'; }
    if (permission === 'granted') return true;
    // The Continue tap is a fresh gesture, so the popup opens right here rather
    // than after another tap in the sheet.
    if (permission !== 'denied' && promptsAvailable('notifications')) {
      try {
        if (await requestNotifications() === 'granted') return true;
      } catch (askError) {
        console.debug(getErrorMessage(askError, 'Could not ask for notifications.'));
      }
    }
    await requireAlertsFor(() => requestOtp({ preventDefault() { } }), ALERTS_BEFORE_OTP_MESSAGE);
    return false;
  };

  const requireAlertsFor = async (retry, message = ALERTS_REQUIRED_MESSAGE) => {
    let state = 'needs-permission';
    try {
      const status = await getPushStatus();
      state = status.state;
      // Alerts are already on and a token exists: the refusal was stale (a
      // rotated token, a retry that ran before the mint finished). Bank it and
      // retry immediately instead of showing a sheet that says "turn alerts on".
      if (status.state === 'enabled' && status.token) {
        retry();
        return;
      }
    } catch (statusError) {
      console.debug(getErrorMessage(statusError, 'Could not read the notification status.'));
    }
    retryAfterAlerts.current = retry;
    setAlertSheet({ open: true, state, required: true });
    setError(
      state === 'denied' ? ALERTS_BLOCKED_MESSAGE
        // Permission granted, token still minting: telling the user to "turn on
        // booking alerts … choose Allow" would contradict the pop-up they just
        // answered.
        : state === 'unavailable' ? ALERTS_FINISHING_MESSAGE
          : state === 'unconfigured' ? ALERTS_UNCONFIGURED_MESSAGE
            : state === 'unsupported' ? ALERTS_UNSUPPORTED_MESSAGE
              : isIosDevice() && !isIosPwaInstalled() ? IOS_ALERTS_REQUIRED_MESSAGE
                : message,
    );
  };

  const handleAlertsGranted = () => {
    setError('');
    const retry = retryAfterAlerts.current;
    retryAfterAlerts.current = null;
    if (retry) retry();
  };

  const requestOtp = async event => {
    event.preventDefault();
    if (!/^\d{10}$/.test(mobile)) return setError('Enter a valid 10-digit mobile number.');
    // Ask for alerts BEFORE spending an OTP.
    //
    // Verification needs a deviceToken, and that token needs the notification
    // permission, so an OTP sent first is an OTP wasted: the code arrives, the
    // customer types it, and only then does the alerts sheet appear. The ask
    // rides this tap, so the browser popup still opens immediately — and the
    // code is sent by itself the moment the permission lands.
    if (!(await alertsReadyForOtp())) return;
    setBusy(true);
    setError('');
    try {
      // Alerts are offered with the login card above; the submit tap is the last
      // natural place to ask (its gesture is fresh), and a "no" never stops the
      // OTP — the API decides whether it really needs a deviceToken.
      await prepareDeviceToken();
      let response;
      let nextSalonAuthMode = 'login';
      if (role === 'USER') {
        response = await api.userLogin({ phoneNumber: mobile });
      } else {
        try {
          response = await api.SalonLogin({ phoneNumber: mobile });
        } catch (loginError) {
          if (!isUnknownSalonResponse(loginError)) throw loginError;
          response = await api.salonOwnerLogin({ phoneNumber: mobile });
          nextSalonAuthMode = 'register';
        }
        if (response?.status !== 'SUCCESS' && isUnknownSalonResponse(response)) {
          response = await api.salonOwnerLogin({ phoneNumber: mobile });
          nextSalonAuthMode = 'register';
        }
      }
      if (response?.status !== 'SUCCESS') throw new Error(response?.message || 'Could not send OTP.');
      setSalonAuthMode(nextSalonAuthMode);
      setStep('otp');
      setOtp('');
    } catch (requestError) {
      // The API refused because this device has no alerts token: answer with the
      // one-tap sheet (and retry this exact request once alerts are on) instead
      // of a dead-end error line.
      if (isDeviceTokenError(requestError)) await requireAlertsFor(() => requestOtp({ preventDefault() { } }));
      else setError(getErrorMessage(requestError, 'Could not send OTP. Please try again.'));
    } finally { setBusy(false); }
  };

  const verify = async event => {
    event.preventDefault();
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit OTP.');
    setBusy(true); setError('');
    try {
      // The verify call is what the server stores the token from. Re-read the
      // live token here rather than trusting the one banked at the OTP step.
      const deviceToken = await prepareDeviceToken();
      const payload = withDeviceToken({ phoneNumber: mobile, otp }, deviceToken);
      let verifyMode = salonAuthMode;
      let response;
      if (role === 'USER') {
        response = await api.verifyLogin(payload);
      } else if (verifyMode === 'register') {
        response = await api.verifySalonOwnerLogin(payload);
      } else {
        try {
          response = await api.verifySalonLogin(payload);
        } catch (loginError) {
          if (!isUnknownSalonResponse(loginError)) throw loginError;
          response = await api.verifySalonOwnerLogin(payload);
          verifyMode = 'register';
        }
        if (response?.status !== 'SUCCESS' && isUnknownSalonResponse(response)) {
          response = await api.verifySalonOwnerLogin(payload);
          verifyMode = 'register';
        }
      }
      if (response?.status !== 'SUCCESS') throw new Error(response?.message || 'OTP verification failed.');
      if (role === 'USER' && flagIsFalse(response.isUserExist)) { setStep('new-user'); setOtp(''); setError(''); return; }
      const user = response.data || {};
      if (!user.token) throw new Error('No login session was returned. Please request a new OTP.');
      if (role === 'SALON' && verifyMode === 'register') {
        setSalonRegistrationData({ mobile, tempToken: user.token, pushToken: deviceToken });
        setView('register');
        setStep('phone');
        return;
      }
      const userId = user.userId || user.salon?.salonId || user.salonId;
      if (role === 'SALON' && !userId) throw new Error('Salon login completed without a salon ID. Please try again.');
      // This is the token the backend just stored; every later "did the token
      // change?" check compares against it.
      rememberLoginToken({ role, userId }, deviceToken);
      const isNewSalon = role === 'SALON' && (flagIsTrue(response.isNewSalon) || flagIsTrue(user.isNewSalon) || flagIsFalse(user.profileCompleted) || flagIsFalse(user.salon?.profileCompleted));
      onComplete({ role, token: user.token, user, userId, isNewSalon });
    } catch (verifyError) {
      if (isDeviceTokenError(verifyError)) await requireAlertsFor(() => verify({ preventDefault() { } }));
      else setError(getErrorMessage(verifyError, 'That code did not work. Please try again.'));
    } finally { setBusy(false); }
  };

  const createAccount = async event => {
    event.preventDefault();
    if (!name.trim()) return setError('Tell us your name to finish setting up.');
    setBusy(true); setError('');
    try {
      const deviceToken = await prepareDeviceToken();
      const response = await api.userOnBoard(withDeviceToken({ phoneNumber: mobile, fullName: name.trim() }, deviceToken));
      if (response?.status !== 'SUCCESS') throw new Error(response?.message || 'Could not create account.');
      if (!response.data?.token) throw new Error('Your account was created, but no login session was returned. Please try again.');
      rememberLoginToken({ role: 'USER', userId: response.data?.userId }, deviceToken);
      onComplete({ role: 'USER', token: response.data.token, user: response.data, userId: response.data?.userId });
    } catch (createError) {
      if (isDeviceTokenError(createError)) await requireAlertsFor(() => createAccount({ preventDefault() { } }));
      else setError(getErrorMessage(createError, 'Could not create your account.'));
    } finally { setBusy(false); }
  };


  if (view === 'register') return <SalonRegistration initialData={salonRegistrationData} onBack={() => { setSalonRegistrationData(null); setView('login'); }} onComplete={onComplete} />;

  return <div className="auth-page login-page"><div className="auth-visual"><div className="auth-visual-image" /><div className="auth-image-shade" /><div className="auth-visual-content"><Brand light /><div><span className="eyebrow">SALON & GROOMING, REIMAGINED</span><h1>Less waiting.<br /><em>More you.</em></h1><p>Book a great salon nearby and make the time yours.</p></div><div className="visual-quote"><span></span><p>Your time is valuable. We’re here to give it back.</p></div></div></div><div className="auth-form-panel"><div className="auth-form-wrap"><div className="login-card-head"><div className="mobile-auth-brand"><Brand /></div><span className="login-hero-badge"><Sparkles size={12} /> {role === 'USER' ? 'Customer login' : 'Salon partner'}</span></div>{onBrowseBack && <a className="login-back" href={browseHref} onClick={event => { event.preventDefault(); try { onBrowseBack(); } catch { window.location.assign(browseHref); } }}><ChevronRight size={15} className="rotate-180" /> Browse salons</a>}<span className="eyebrow">WELCOME TO MY NAAI</span><h1>{step === 'phone' ? role === 'USER' ? (intent === 'shop' ? 'Sign in to place your order' : 'Login to book your favorite salon') : 'Grow your salon with My Naai' : step === 'new-user' ? 'One last thing.' : 'Check your phone.'}</h1><p className="auth-subtitle">{step === 'phone' ? role === 'USER' ? (intent === 'shop' ? 'One OTP signs you in — and creates your account if you are new.' : 'Sign in and book your next visit.') : 'Sign in and never miss a booking.' : step === 'new-user' ? `Let\u2019s create your My Naai profile for +91 ${mobile}.` : `Enter the 6-digit code sent to +91 ${mobile}.`}</p>{step === 'phone' && <LoginPermissionCard className="login-perm-card" onToken={() => { alertsDeclined.current = false; }} onDismiss={() => { alertsDeclined.current = true; }} />}{step === 'phone' && <div className="login-actions"><InstallAppButton /></div>}{step === 'phone' && <div className="role-switch"><button className={role === 'USER' ? 'active' : ''} onClick={() => { setRole('USER'); setError(''); }}><CircleUserRound size={16} /> Customer</button><button className={role === 'SALON' ? 'active' : ''} onClick={() => { setRole('SALON'); setError(''); }}><Store size={16} /> Salon partner</button></div>}{notice && !error && <div className="form-notice" role="status"><BellRing size={16} /><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="Dismiss"><X size={14} /></button></div>}{error && <div className="form-error" role="alert"><Info size={16} />{error}</div>}{step === 'phone' && <form onSubmit={requestOtp}><Field label="Mobile number"><div className="phone-input"><span>+91</span><input ref={stepInput} inputMode="numeric" autoComplete="tel" maxLength="10" value={mobile} onChange={event => setMobile(event.target.value.replace(/\D/g, ''))} placeholder="Enter 10-digit number" /></div></Field><Button type="submit" loading={busy}>Continue with OTP <ChevronRight size={17} /></Button></form>}{step === 'otp' && <form onSubmit={verify}><Field label="One-time password"><input ref={stepInput} className="otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength="6" value={otp} onChange={event => setOtp(event.target.value.replace(/\D/g, ''))} placeholder="· · · · · ·" /></Field><Button type="submit" loading={busy}>Verify code <ChevronRight size={17} /></Button><button className="resend-link" type="button" onClick={requestOtp}>Resend code</button><button className="back-form-link" type="button" onClick={() => { setStep('phone'); setOtp(''); setError(''); }}>Use a different number</button></form>}{step === 'new-user' && <form onSubmit={createAccount}><Field label="Your name"><input ref={stepInput} value={name} onChange={event => setName(event.target.value)} placeholder="How should we call you?" /></Field><Button type="submit" loading={busy}>Create my account <ChevronRight size={17} /></Button></form>}</div><p className="auth-legal">By continuing, you agree to My Naai’s <button type="button" onClick={() => softNavigate('/terms')}>Terms &amp; Conditions</button> and <button type="button" onClick={() => softNavigate('/privacy-policy')}>Privacy Policy</button>.</p></div>
    {/* A build without alert configuration can never mint a token, so the sheet's
        primary action there is not "try harder on this phone" but a fresh attempt
        at the sign-in it interrupted — the one thing that can succeed, the moment
        a correctly configured build is live. */}
    <PermissionSheet
      open={alertSheet.open}
      state={alertSheet.state}
      required={alertSheet.required}
      onClose={() => { setAlertSheet(current => ({ ...current, open: false })); retryAfterAlerts.current = null; }}
      onGranted={handleAlertsGranted}
      onRetry={() => { setAlertSheet(current => ({ ...current, open: false })); handleAlertsGranted(); }}
    />
  </div>;
}



function SalonRegistration({ initialData, onBack, onComplete }) {
  const [step, setStep] = useState('profile');
  const mobile = initialData?.mobile || '';
  const tempToken = initialData?.tempToken || '';
  const pushToken = initialData?.pushToken || '';
  const [profile, setProfile] = useState({ ownerName: '', salonName: '', addressLine1: '', addressLine2: '', city: '', state: '', pincode: '', email: '' });
  const [business, setBusiness] = useState({ genderType: '', openingTime: '09:00', closingTime: '22:00', agentCode: '' });
  const [latitude, setLatitude] = useState(null);
  const [longitude, setLongitude] = useState(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationAllowed, setLocationAllowed] = useState(false);
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [locationSheetState, setLocationSheetState] = useState('denied');
  const [busy, setBusy] = useState(false);
  const [registrationPushToken, setRegistrationPushToken] = useState(() => normalizeDeviceToken(pushToken));
  // Optional photos of the shop, taken now with the camera or picked from the
  // gallery. The salon record does not exist until the plan payment succeeds, so
  // the files are uploaded on the way to the plan screen and their URLs are
  // handed to the onboarding editor, which saves them with the profile.
  const [photos, setPhotos] = useState([]);
  // URLs of those photos, once uploaded — they travel with the registration
  // payload and become the onboarding editor's starting gallery.
  const [registrationPhotos, setRegistrationPhotos] = useState([]);
  const [error, setError] = useState('');
  // The salon pin is required, so it is asked in context — with a labelled tap
  // and never an automatic popup on arrival (that popup is what users answered
  // "Block" to). A device that has already granted location is filled in quietly.
  const detectLocation = useCallback(async () => {
    setLocationBusy(true);
    setLocationError('');
    try {
      if (!promptsAvailable('location')) {
        setLocationError('Open My Naai in its own browser tab to allow location.');
        setLocationSheetState('denied');
        setLocationSheetOpen(true);
        return null;
      }
      const permission = await readPermission('location');
      if (permission === 'denied' || permission === 'unsupported') {
        setLocationError('Location is blocked for this site — open the steps and switch Location to Allow.');
        setLocationSheetState('denied');
        setLocationSheetOpen(true);
        return null;
      }
      const result = await requestLocation();
      if (!result.ok) {
        if (result.state === 'denied' || result.state === 'device-settings') {
          setLocationError(result.state === 'device-settings'
            ? 'Turn on Location for this app in Android Settings, then try again.'
            : 'Location is blocked for this site — open the steps and switch Location to Allow.');
          setLocationSheetState(result.state);
          setLocationSheetOpen(true);
          return null;
        }
        setLocationError('We could not read your location this time. Stand near a window or try again.');
        return null;
      }
      const current = { latitude: Number(result.latitude), longitude: Number(result.longitude) };
      setLocationAllowed(true);
      setLatitude(current.latitude);
      setLongitude(current.longitude);
      return current;
    } catch (locationRequestError) {
      setLocationError(getErrorMessage(locationRequestError, 'Unable to detect your salon location.'));
      return null;
    } finally { setLocationBusy(false); }
  }, []);
  useEffect(() => {
    if (latitude !== null || longitude !== null) return;
    readPermission('location').then(state => { if (state === 'granted') detectLocation(); });
  }, [detectLocation, latitude, longitude]);
  const continueProfile = event => {
    event.preventDefault();
    if (!profile.ownerName.trim() || !profile.salonName.trim() || !profile.addressLine1.trim()) return setError('Please complete your name, salon name and address.');
    if (profile.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) return setError('Please enter a valid email address.');
    if (profile.pincode.trim() && !/^\d{6}$/.test(profile.pincode.trim())) return setError('Pincode must contain 6 digits.');
    setError('');
    setStep('business');
  };
  const addRegistrationPhotos = files => {
    const picked = Array.from(files || []);
    const valid = picked.filter(file => file && (!file.type || file.type.startsWith('image/')) && file.size <= 2 * 1024 * 1024);
    if (valid.length < picked.length) setError('Each salon photo must be an image smaller than 2 MB.');
    setPhotos(current => [
      ...current,
      ...valid.slice(0, Math.max(0, 4 - current.length)).map(file => ({ file, preview: URL.createObjectURL(file) })),
    ]);
  };
  const removeRegistrationPhoto = index => setPhotos(current => {
    const entry = current[index];
    if (entry?.preview) URL.revokeObjectURL(entry.preview);
    return current.filter((_, itemIndex) => itemIndex !== index);
  });
  const continueBusiness = async event => {
    event.preventDefault();
    if (!business.genderType) return setError('Choose a salon type.');
    if (business.agentCode && !/^\d{10}$/.test(business.agentCode)) return setError('Agent code must be exactly 10 digits or blank.');
    if (business.openingTime === business.closingTime) return setError('Opening and closing time cannot be the same.');
    setError('');
    setBusy(true);
    try {
      const currentLocation = latitude !== null && longitude !== null ? { latitude, longitude } : await detectLocation();
      if (!currentLocation) throw new Error('Detect your salon location before continuing.');
      // Alerts are strongly recommended for a salon (the buzzer), but a blocked
      // browser must never trap a partner mid-signup: the plan step carries the
      // alerts card, and the API is the final judge.
      // Photos are optional, so a failed upload never blocks signup: the partner
      // can add them again from the profile editor.
      let photoUrls = [];
      if (photos.length) {
        const uploaded = await Promise.all(photos.map(async photo => {
          try {
            const response = await api.uploadImage(photo.file);
            return response?.url || response?.data?.url || response?.path || response?.data?.path || '';
          } catch {
            return '';
          }
        }));
        photoUrls = uploaded.filter(Boolean);
        stashPendingSalonPhotos(photoUrls);
      } else {
        clearPendingSalonPhotos();
      }
      const token = await resolveDeviceToken({ patient: true });
      // Do not carry a previously minted token into salon creation. If Firebase
      // cannot return the current subscription, the screen must ask for a fresh
      // token rather than sending a stale browser/PWA token to the backend.
      setRegistrationPushToken(token);
      setRegistrationPhotos(photoUrls);

      // ── The account is created here, not behind a paywall ────────────────
      // The client: "After a salon owner creates an account and completes
      // registration, allow direct entry to the salon dashboard. Do not force
      // subscription activation immediately after registration." The salon is
      // created on the free plan (₹0, no gateway) and the owner lands in the
      // dashboard; the trial itself is started later, from the activation page
      // behind Customer queue / Booking requests / Booking history.
      const payload = {
        ...profile,
        phoneNumber: mobile,
        genderType: business.genderType,
        agentCode: business.agentCode,
        latitude: Number(latitude),
        longitude: Number(longitude),
        businessHours: { openingTime: `${business.openingTime}:00`, closingTime: `${business.closingTime}:00`, breakStartTime: null, breakEndTime: null },
        services: DEFAULT_SERVICES[business.genderType.toLowerCase()] || [],
        imagesArray: photoUrls,
      };
      const freePlanId = freePlanForScreen(getLivePlanCatalog()).id;
      try {
        let deviceToken = normalizeDeviceToken(token);
        if (!deviceToken && isPushConfigured()) deviceToken = normalizeDeviceToken(await getPushToken({ requestPermission: false }));
        const created = await createSalonOnFreePlan({ payload, tempToken, deviceToken, planId: freePlanId });
        if (deviceToken) rememberLoginToken({ role: 'SALON', userId: created.userId }, deviceToken);
        // `landing: 'shop'` is this one navigation only: wholesale product sales
        // are the business, and the booking upsell is what the queue shows until
        // the trial is started.
        onComplete({ role: 'SALON', token: created.token, user: created.user, userId: created.userId, isNewSalon: false, landing: 'shop' });
        return;
      } catch (freePlanError) {
        // A backend that will not create a salon on the free plan still has the
        // plan screen — registration must never dead-end here.
        const reason = getErrorMessage(freePlanError, '');
        setError(reason ? `${reason} Choose a plan to finish setting up your salon.` : 'Choose a plan to finish setting up your salon.');
        setStep('plans');
        return;
      }
    } catch (businessError) {
      setError(getErrorMessage(businessError, 'We could not finish setup. Please try again.'));
    } finally { setBusy(false); }
  };
  if (step === 'plans') {
    const effectiveToken = normalizeDeviceToken(registrationPushToken);
    return <SubscriptionScreen params={{ registrationData: { ...profile, phoneNumber: mobile, tempToken, genderType: business.genderType, agentCode: business.agentCode, deviceToken: effectiveToken, latitude: Number(latitude), longitude: Number(longitude), businessHours: { openingTime: `${business.openingTime}:00`, closingTime: `${business.closingTime}:00`, breakStartTime: null, breakEndTime: null }, services: DEFAULT_SERVICES[business.genderType.toLowerCase()] || [], imagesArray: registrationPhotos }, onBack }} notify={(type, message) => setError(message)} onAuthComplete={onComplete} />;
  }
  const title = step === 'profile' ? 'Tell us about you.' : 'Set up your day.';
  return <div className="auth-page registration-page"><div className="registration-back"><button className="icon-btn ghost" onClick={step === 'profile' ? onBack : () => setStep('profile')} aria-label="Go back"><ChevronRight size={19} className="rotate-180" /></button><Brand /><InstallAppButton className="registration-install-button" /></div><div className="registration-card"><div className="registration-progress" aria-hidden="true"><span className="active" /><span className="active" /><span className={step === 'business' ? 'active' : ''} /></div><span className="eyebrow">SALON PARTNER · STEP {step === 'profile' ? '2' : '3'} OF 3</span><h1>{title}</h1><p className="auth-subtitle">{step === 'profile' ? 'A few details help customers find you.' : 'Tell us when you are ready for your next customer.'}</p><NotificationSetupCard compact />{error && <div className="form-error"><Info size={16} />{error}</div>}{step === 'profile' && <form onSubmit={continueProfile}><Field label="Mobile number"><div className="phone-input"><span>+91</span><input inputMode="numeric" value={mobile} readOnly aria-label="Registered mobile number" /></div></Field><Field label="Owner name"><input value={profile.ownerName} onChange={event => setProfile(current => ({ ...current, ownerName: event.target.value }))} placeholder="Your full name" autoFocus /></Field><Field label="Salon name"><input value={profile.salonName} onChange={event => setProfile(current => ({ ...current, salonName: event.target.value }))} placeholder="What is your salon called?" /></Field><Field label="Address line 1"><textarea rows="3" value={profile.addressLine1} onChange={event => setProfile(current => ({ ...current, addressLine1: event.target.value }))} placeholder="Area, street, building" /></Field><Field label="Address line 2" hint="Optional"><input value={profile.addressLine2} onChange={event => setProfile(current => ({ ...current, addressLine2: event.target.value }))} placeholder="Landmark" /></Field><div className="form-two-col"><Field label="City"><input value={profile.city} onChange={event => setProfile(current => ({ ...current, city: event.target.value }))} placeholder="City" /></Field><SelectField label="State" value={profile.state} onChange={event => setProfile(current => ({ ...current, state: event.target.value }))} options={STATE_OPTIONS} placeholder="Select state" /></div><div className="form-two-col"><Field label="Pincode" hint="Optional"><input inputMode="numeric" maxLength="6" value={profile.pincode} onChange={event => setProfile(current => ({ ...current, pincode: event.target.value.replace(/\D/g, '').slice(0, 6) }))} placeholder="Pincode" /></Field><Field label="Email" hint="Optional"><input type="email" value={profile.email} onChange={event => setProfile(current => ({ ...current, email: event.target.value }))} placeholder="owner@example.com" /></Field></div><div className={cx('registration-location', latitude !== null && longitude !== null && 'ready')}><MapPin size={15} /><span>{latitude !== null && longitude !== null ? `Location ready · ${Number(latitude).toFixed(4)}, ${Number(longitude).toFixed(4)}` : locationError || (locationAllowed ? 'Detecting salon location…' : 'Allow location so customers can find your salon nearby.')}</span><button type="button" onClick={detectLocation} disabled={locationBusy}>{locationBusy ? 'Detecting…' : locationAllowed ? 'Retry' : 'Allow location'}</button></div><PermissionSheet
    open={locationSheetOpen}
    kind="location"
    state={locationSheetState}
    onClose={() => setLocationSheetOpen(false)}
    onGranted={() => { setLocationSheetOpen(false); detectLocation(); }}
  /><Button type="submit">Next <ChevronRight size={17} /></Button></form>}{step === 'business' && <form onSubmit={continueBusiness}><label className="field"><span className="field-label">Salon type</span><div className="type-option-grid">{['MALE', 'FEMALE', 'UNISEX'].map(type => <button type="button" key={type} className={business.genderType === type ? 'active' : ''} onClick={() => setBusiness(current => ({ ...current, genderType: type }))}>{type === 'UNISEX' ? 'Unisex' : `${type.charAt(0)}${type.slice(1).toLowerCase()}`}</button>)}</div></label><div className="form-two-col"><Field label="Opens"><input type="time" value={business.openingTime} onChange={event => setBusiness(current => ({ ...current, openingTime: event.target.value }))} /></Field><Field label="Closes"><input type="time" value={business.closingTime} onChange={event => setBusiness(current => ({ ...current, closingTime: event.target.value }))} /></Field></div><Field label="Agent code" hint="Optional · exactly 10 digits"><input inputMode="numeric" maxLength="10" value={business.agentCode} onChange={event => setBusiness(current => ({ ...current, agentCode: event.target.value.replace(/\D/g, '').slice(0, 10) }))} placeholder="Optional agent code" /></Field><Field label="Salon photos" hint="Optional · up to 4 · take one now or pick from your gallery"><div className="registration-photos">{photos.map((photo, index) => <div className="registration-photo" key={photo.preview}><img src={photo.preview} alt={`Salon photo ${index + 1}`} /><button type="button" onClick={() => removeRegistrationPhoto(index)} aria-label={`Remove salon photo ${index + 1}`}><X size={13} /></button></div>)}{photos.length < 4 && <ImageSourcePicker className="registration-photo-add" multiple title="Add salon photos" onFiles={addRegistrationPhotos}><Camera size={18} /><span>{photos.length ? 'Add more' : 'Add photo'}</span></ImageSourcePicker>}</div></Field><Button type="submit" loading={busy}>Create my salon <ChevronRight size={17} /></Button></form>}</div></div>;
}
function Brand({ light = false }) {
  return (
    <div className={cx('brand', light && 'brand-light')}>
      {/* The 2026 logo is the "m" monogram on its own (no lettered wordmark in
          the artwork), so the name is set as text beside it. The wordmark drops
          away below 1024px — the same breakpoint that decides whether the
          sidebar or the phone top bar is on screen — because "m + My Naai" does
          not fit a 320px bar next to the actions. The alt-free images plus the
          screen-reader span keep one accessible name either way. */}
      <img className="brand-mark" src="/assets/brand/mynaai-mark.png" alt="" decoding="async" />
      <span className="brand-copy" aria-hidden="true">
        <span className="brand-word">My Naai</span>
        {/* The app lockup carries the tagline under the name. It is only drawn
            on phones (.mobile-shell-bar, below 1024px) where the wordmark
            itself comes back, so the desktop bar stays a single line. */}
        <span className="brand-tagline">Look Good · Feel Great</span>
      </span>
      <span className="sr-only">My Naai</span>
    </div>
  );
}

function AppShell({ session, route, navigate, onLogout, onLogoutToLogin, onSessionUpdate }) {
  const isSalon = session.role === 'SALON';
  const nav = isSalon ? SALON_NAV : USER_NAV;
  const primaryRoutes = nav.map(item => item.name);
  const utilityRoutes = ['detail', 'salon', 'services', 'schedule', 'notifications', 'delay', 'about', 'faq', 'terms', 'salonAbout', 'salonFaq', 'salonTerms', 'subscription', 'editProfile', 'bookingRequest'];
  const showBottomNav = primaryRoutes.includes(route.name);
  const [toast, setToast] = useState(null);
  const notify = useCallback((type, message) => { setToast({ type, message }); window.clearTimeout(notify.timer); notify.timer = window.setTimeout(() => setToast(null), 4000); }, []);
  // A new booking request is the one alert that asks for a decision, so it is
  // the one alert drawn as a card with buttons (and a countdown) instead of a
  // toast that disappears. See src/components/BookingRequestAlert.jsx.
  const [bookingAlert, setBookingAlert] = useState(null);
  // Booking request ids this shell has already surfaced (push, relay or poll).
  const seenRequestIds = useRef(new Set());
  const bookingAlertRef = useRef(null);
  useEffect(() => { bookingAlertRef.current = bookingAlert; }, [bookingAlert]);
  const dismissBookingAlert = useCallback(() => setBookingAlert(null), []);
  const resolveBookingAlert = useCallback(() => {
    setBookingAlert(null);
    navigate('queue');
  }, [navigate]);
  // Never lock based on a stored session's expiry date. Check the current
  // subscription with the API before rendering partner screens.
  // 'expired' no longer means "paywall": it means the plan has lapsed, and only
  // the three plan features (Customer queue, Booking requests, Booking history)
  // are closed. Every other tab stays usable — see RESTRICTED_SALON_ROUTES.
  const [subscriptionGate, setSubscriptionGate] = useState(() =>
    !isSalon || session.isNewSalon ? 'active' : 'checking'
  );
  // The plan record the gate last read. The booking gate needs more than
  // "active": a free plan is a trial that the owner starts from the activation
  // page, while a paid plan is live the moment it is bought.
  const [bookingPlan, setBookingPlan] = useState(() => getSubscriptionState(getSalonSubscriptionProfile(session)).plan || null);
  const [trialStarted, setTrialStarted] = useState(() => isSalon && isBookingReady(session.userId));
  // "Start free trial" is a first-run screen: offered once per salon, remembered
  // on this device, and never again on a later login. `offerDue` keeps the page
  // on screen for the whole of that first session (the storage write below is
  // what stops the next one), so navigating away and back does not lose it
  // mid-flow while a fresh login can never be greeted by it.
  const [offerDue, setOfferDue] = useState(() => isSalon && !wasTrialOffered(session.userId));
  const routeName = useRef(route.name);
  useEffect(() => { routeName.current = route.name; }, [route.name]);
  // Keep the latest session available to the device-token sync effect.
  const sessionRef = useRef(session);
  useEffect(() => { sessionRef.current = session; }, [session]);

  // A salon subscription is checked before any partner screen is mounted. This
  // prevents a stale queue/account route from flashing or being usable while the
  // server already considers the plan expired. Customer sessions never enter
  // this gate.
  useEffect(() => {
    if (!isSalon || session.isNewSalon) {
      setSubscriptionGate('active');
      return undefined;
    }
    // Cached expiry is only a provisional lock. Always recheck the server:
    // a payment made on another device can have renewed this salon already.
    let cancelled = false;
    let expiryTimer;
    setSubscriptionGate('checking');
    const scheduleExpiry = plan => {
      const expiryTime = plan?.expiryDate ? new Date(plan.expiryDate).getTime() : NaN;
      if (!Number.isFinite(expiryTime)) return;
      const delay = expiryTime - Date.now();
      if (delay <= 0) {
        setSubscriptionGate('expired');
        return;
      }
      expiryTimer = window.setTimeout(() => {
        if (!cancelled) setSubscriptionGate('expired');
      }, delay + 1);
    };

    api.salonProfile({ salonId: session.userId })
      .then(response => {
        if (cancelled) return;
        const profile = salonProfileFromResponse(response);
        const state = getSubscriptionState(profile);
        setBookingPlan(state.plan || null);
        // The subscription record (planStartDate / planEndDate / isPlanActive)
        // is checked BEFORE any stale signal: a response that still carries a
        // PLAN_EXPIRED status from a cached salon document must not force
        // mode=RENEW&forceRenewal=true while the record itself is live.
        if (state.expired || (!state.active && isPlanExpiredResponse(response))) {
          setSubscriptionGate('expired');
          return;
        }
        // Do not schedule a stale expiry when the server explicitly reports
        // an active plan (e.g. just after a renewal). A record flag of
        // `isPlanActive: true` is absolute: no date timer may raise the renewal
        // modal while it is live — the backend flips the flag (or emits
        // PLAN_EXPIRED) when the plan actually ends.
        if (state.plan?.expiryDate && state.plan.isPlanActive !== true && new Date(state.plan.expiryDate).getTime() > Date.now()) scheduleExpiry(state.plan);
        // A profile without subscription fields is treated as unknown rather
        // than expired. The API remains the source of truth for restricted
        // actions and will emit PLAN_EXPIRED if the account is actually blocked.
        setSubscriptionGate('active');
      })
      .catch(error => {
        if (cancelled) return;
        // Same arbiter on the error path: a PLAN_EXPIRED rejection whose body
        // carries a live backend record does not lock the portal, and neither
        // does a failed fetch when the record cached at login (the login
        // response's user.salon.subscription) says the plan is live — a
        // purchase made in the mobile app must survive a web login.
        const errorState = getSubscriptionState(salonProfileFromResponse({ data: error?.data }));
        const cachedState = getSubscriptionState(getSalonSubscriptionProfile(sessionRef.current));
        setBookingPlan(errorState.plan || cachedState.plan || null);
        if (errorState.active || (!errorState.known && cachedState.active)) {
          setSubscriptionGate('active');
          return;
        }
        setSubscriptionGate(isPlanExpiredResponse(error) || errorState.expired ? 'expired' : 'active');
      });

    return () => {
      cancelled = true;
      if (expiryTimer) window.clearTimeout(expiryTimer);
    };
  }, [isSalon, session.isNewSalon, session.userId]);

  // A server-side PLAN_EXPIRED response can arrive after the initial check (for
  // example exactly at midnight). It now only marks the plan as lapsed: the two
  // plan tabs close (with the renew-or-shop modal) and every other screen keeps
  // working, so nothing is force-redirected to the renewal UI.
  // The salon's subscription record stays the arbiter: a PLAN_EXPIRED signal
  // emitted from a stale copy of the salon document (before `renew-salon-plan`
  // rewrote planStartDate / planEndDate / isPlanActive) must not close a partner
  // whose record says the plan is live.
  const forceSalonRenewal = useCallback(() => {
    const lockNow = () => { setSubscriptionGate('expired'); };
    // The backend record (isPlanActive / planStartDate / planEndDate) is the
    // arbiter wherever it appears: the get-salon response, a PLAN_EXPIRED
    // rejection body, or the copy cached at login from the login response.
    const releaseIfRecordActive = (state, cachedState) => {
      if (state.active || (!state.known && cachedState?.active)) {
        // The record says the plan is live — swallow the stale signal and
        // re-arm the one-shot alert latch so a genuine later expiry is still
        // delivered.
        resetPlanExpiredAlert();
        return true;
      }
      return false;
    };
    const cachedState = getSubscriptionState(getSalonSubscriptionProfile(sessionRef.current));
    if (!session.userId) {
      lockNow();
      return;
    }
    api.salonProfile({ salonId: session.userId })
      .then(response => {
        if (!releaseIfRecordActive(getSubscriptionState(salonProfileFromResponse(response)), cachedState)) lockNow();
      })
      .catch(error => {
        // The fetch was rejected — but the rejection body can still carry the
        // backend record, and the login-time copy always does. Never lock a
        // partner whose record says the plan is live (e.g. bought in the
        // mobile app) because this one call failed.
        if (!releaseIfRecordActive(getSubscriptionState(salonProfileFromResponse({ data: error?.data })), cachedState)) lockNow();
      });
  }, [navigate, route.name, route.params, session.userId]);

  useEffect(() => {
    if (!isSalon) return undefined;
    const onPlanExpired = () => forceSalonRenewal();
    window.addEventListener('mynaai:plan-expired', onPlanExpired);
    return () => window.removeEventListener('mynaai:plan-expired', onPlanExpired);
  }, [forceSalonRenewal, isSalon]);

  // Navigation is no longer guarded by the plan. An expired plan closes two
  // routes, and the modal that closes them opens on arrival — the list of
  // routes is decided in one place (`isRestrictedByPlan`), so a tab added later
  // cannot be locked by accident and a hash link cannot slip past the gate.
  const safeNavigate = useCallback((screen, params = {}, options = {}) => {
    navigate(screen, params, options);
  }, [navigate]);

  // Foreground web push: FCM hands these messages to the page instead of the OS,
  // so My Naai renders the notification itself, toasts it, and only auto-navigates
  // for time-critical actions (a salon booking request, a delay proposal). An
  // informational message must never yank a customer out of the booking flow.
  // When the subscription is locked, actionable navigation is suppressed — the
  // salon must renew first, even if a booking request arrives.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe = () => { };
    setupPush({
      onMessage: payload => {
        if (cancelled) return;
        const message = normalizePushPayload(payload);
        recordForegroundMessage(message);
        // A foreground FCM message is the page's acknowledgement to the
        // service worker. Without this handshake Safari/iPadOS can suspend
        // onMessage and the worker has no way to know whether it is safe to
        // suppress the system notification fallback.
        try {
          const alertId = alertIdentity(message.data, message.type);
          const ack = { type: 'MYNAAI_PUSH_ACK', alertId };
          if (navigator.serviceWorker?.controller) navigator.serviceWorker.controller.postMessage(ack);
          else navigator.serviceWorker?.ready?.then(registration => registration.active?.postMessage(ack)).catch(() => { });
        } catch { /* notification delivery continues even without SW control */ }
        // An FCM message handed to this page is a live delivery: the arrival
        // stamp is now. The id is what makes a single alert ring once even when
        // the worker's broadcast and this handler both see it, and it is what
        // lets a second delivery of the same alert (a restored tab, a repeated
        // message) be recognised as one alert instead of a new one — see
        // claimAlertDelivery in src/lib/buzzer.js.
        const alertId = alertIdentity(message.data, message.type);
        const arrivedAt = Date.now();
        const actionable = isActionableNotification(message.type, session.role);
        // The arrival gate first, before anything is shown: a repeated or stale
        // delivery of one alert is not a new alert, and handling it again would
        // be a second banner, a second toast and a second navigation.
        if (!claimAlertDelivery({ alertId, sentAt: arrivedAt })) return;
        // …and then every notification makes a sound — not only the ones with
        // buttons. The buzzer picks its own sound from the type (the piercing
        // one for a booking request, the softer one for everything else), and
        // when this page cannot make a sound at all — audio never unlocked, a
        // muted tab — the device still does: the notification raised below
        // carries the system alert sound. The ring is therefore never allowed to
        // decide whether the alert is *shown*.
        playBuzzer({ type: message.type, alertId, sentAt: arrivedAt, claimed: true });
        // Notifications navigate normally whatever the plan says: a lapsed plan
        // closes the queue and the history, not the shop order or the booking
        // request this banner is about. A link to a closed tab lands on the
        // renew-or-shop modal, which is the honest answer to that tap.
        displayNotification({
          title: message.title,
          body: message.body,
          data: message.data,
          // If this browser cannot attach a service-worker notification click,
          // the Notification API fallback still opens the same route.
          onClick: () => {
            const next = getNotificationRoute(message.data, session.role);
            if (next.name && next.name !== routeName.current) safeNavigate(next.name, next.params);
          },
        });
        notify('info', `${message.title}${message.body && message.body !== message.title ? ` — ${message.body}` : ''}`);
        // The Notifications tab refreshes its list on this, so a request that
        // arrives while the salon is looking at it appears with its countdown
        // and Accept / Reject / Delay buttons without a pull-to-refresh.
        try { window.dispatchEvent(new CustomEvent('mynaai:notification', { detail: { type: message.type, data: message.data } })); } catch { /* ignore */ }
        // A new booking request gets the actionable card: the mobile app's 60
        // seconds, the three answers, on whatever screen the salon is on. While
        // the plan is locked the card stays away — renewal is the only action
        // that screen allows, and the OS notification above still says a request
        // came in.
        if (String(session.role).toUpperCase() === 'SALON' && message.type === 'BOOKING_REQUEST') seenRequestIds.current.add(String(message.data.bookingRequestId || message.data.bookingId || ''));
        if (String(session.role).toUpperCase() === 'SALON' && message.type === 'BOOKING_REQUEST' && !isOnBookingRequestScreen(message.data.bookingRequestId)) {
          setBookingAlert({ data: message.data, sentAt: arrivedAt });
        }
        // Time-critical notification: the buzzer + vibration were already
        // sounded above, at the instant this message arrived — never here, where
        // it would be a second ring for the same alert. Informational messages
        // stay silent by design.
        if (!actionable) return;
        // On the Notifications tab the request is already in front of the salon
        // with its own Accept / Reject / Delay buttons (and the alert card is
        // docked below); yanking them to another screen would only lose the
        // list they were reading.
        if (routeName.current === 'notifications' && String(session.role).toUpperCase() === 'SALON' && message.type === 'BOOKING_REQUEST') return;
        const next = getNotificationRoute(message.data, session.role);
        if (!next.name || next.name === routeName.current) return;
        safeNavigate(next.name, next.params);
      },
    }).then(result => {
      if (cancelled) result?.unsubscribe?.();
      else unsubscribe = result?.unsubscribe || (() => { });
    }).catch(pushError => {
      if (!cancelled) console.debug(getErrorMessage(pushError, 'Live browser notifications are unavailable.'));
    });
    return () => { cancelled = true; unsubscribe(); };
  }, [safeNavigate, notify, session.role, session.userId]);

  // The server can only notify a token it knows. Sign-in sends one, but a token
  // allowed or rotated AFTER sign-in — the common web case — never reached the
  // API before, which is the "permission granted, no notification" report.
  useEffect(() => keepDeviceTokenSynced(sessionRef.current), [session.role, session.userId]);
  // Never sign the salon out in the middle of answering a booking request.
  const answeringRequest = Boolean(bookingAlert) || route.name === 'bookingRequest';
  useEffect(() => { holdRelogin(answeringRequest); return () => holdRelogin(false); }, [answeringRequest]);

  // A booking request that arrived while this app was in the background never
  // reached the handler above — Firebase hands a foreground message only to a
  // visible page. The worker rings the hidden tabs itself, with an arrival
  // envelope (alertId + sentAt), and that same message is what raises the
  // actionable card here: the salon switches back to the app and finds the
  // request waiting with whatever is left of its minute.
  useEffect(() => {
    if (String(session.role).toUpperCase() !== 'SALON') return undefined;
    const onDelivery = payload => {
      const data = payload?.data || {};
      const type = String(payload?.notificationType || data.type || '').toUpperCase();
      if (type !== 'BOOKING_REQUEST') return;
      const sentAt = Number(payload?.sentAt) || 0;
      // Only a live alert opens the card. A relay delivered late — a queued
      // channel message, a tab that was still loading — is not news any more.
      if (!sentAt || Date.now() - sentAt > BOOKING_ALERT_WINDOW_MS) return;
      seenRequestIds.current.add(String(data.bookingRequestId || data.bookingId || ''));
      if (isOnBookingRequestScreen(data.bookingRequestId)) return;
      setBookingAlert({ data, sentAt });
    };
    const onMessage = event => { if (event?.data?.type === 'MYNAAI_PLAY_BUZZER') onDelivery(event.data); };
    try { navigator.serviceWorker?.addEventListener('message', onMessage); } catch { /* no service worker */ }
    let channel = null;
    try {
      channel = new BroadcastChannel('mynaai-notifications');
      channel.addEventListener('message', onMessage);
    } catch { /* BroadcastChannel unsupported */ }
    return () => {
      try { navigator.serviceWorker?.removeEventListener('message', onMessage); } catch { /* ignore */ }
      try { channel?.close(); } catch { /* ignore */ }
    };
  }, [session.role]);

  // Belt and braces: the card above is raised by a push message. When that
  // message never reaches the page — a suspended tab, a throttled background
  // worker, a browser that drops foreground messages — the request still sits
  // in the salon's notification list. Poll that list while the app is visible
  // and raise the SAME card for a request that is still inside its minute and
  // has not already been handled here. It is a safety net, not the main path,
  // so it runs every 15 s, only for salons. A lapsed plan does not stop it: a
  // booking request still needs an answer.
  useEffect(() => {
    if (!isSalon || !session.userId) return undefined;
    let cancelled = false;
    let timer = 0;
    const check = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      if (bookingAlertRef.current) return; // one card at a time; the open one is the freshest
      try {
        const response = await api.salonNotificationList({ salonId: session.userId, page: 1 });
        const items = Array.isArray(response?.data) ? response.data : (response?.data?.notifications || response?.data?.notificationList || response?.data?.list || response?.data?.items || []);
        for (const item of items) {
          const type = String(item?.type || item?.notificationType || '').toUpperCase();
          if (type !== 'BOOKING_REQUEST') continue;
          // Already answered (from another device, or the request screen)?
          const status = String(item.status || item.bookingStatus || item.requestStatus || '').toUpperCase();
          if (status && !['PENDING', 'REQUESTED', 'NEW', 'OPEN'].includes(status)) continue;
          const id = String(item.bookingRequestId || item.bookingId || item.booking_request_id || '');
          if (!id || seenRequestIds.current.has(id)) continue;
          const created = item.createdAt || item.created_at || item.timestamp || item.sentAt;
          let createdMs = created ? new Date(created).getTime() : 0;
          if (createdMs > 0 && createdMs < 1e12) createdMs *= 1000;
          if (!createdMs || Date.now() - createdMs > BOOKING_ALERT_WINDOW_MS) { seenRequestIds.current.add(id); continue; }
          seenRequestIds.current.add(id);
          if (routeName.current === 'notifications' || isOnBookingRequestScreen(id)) continue;
          if (!claimAlertDelivery({ alertId: `BOOKING_REQUEST:${id}`, sentAt: createdMs })) continue;
          playBuzzer({ type: 'BOOKING_REQUEST', alertId: `BOOKING_REQUEST:${id}`, sentAt: createdMs, claimed: true });
          setBookingAlert({ data: { ...item, type: 'BOOKING_REQUEST', bookingRequestId: id }, sentAt: createdMs });
          break;
        }
      } catch { /* the push path is still the main one */ }
    };
    const schedule = () => { timer = window.setInterval(check, 15000); };
    check();
    schedule();
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { cancelled = true; window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [isSalon, session.userId]);

  // Keep this callback independent of `session`: account and subscription
  // loaders depend on its identity and would refetch on every session write.
  const handleSessionUpdate = useCallback((user = {}, sessionPatch = {}) => {
    onSessionUpdate?.(user, sessionPatch);
    if (!isSalon) return;
    // Only the incoming update may change the gate. Merging stored profile
    // dates here can relock a salon immediately after a successful payment.
    // The subscription record (planStartDate / planEndDate / isPlanActive —
    // read through the same user.salon merge the account screens use) decides
    // before the cached `subscriptionExpired` flag: that flag is written by
    // this app and can survive in the session across a renewal made on another
    // device or in the mobile app.
    const explicitlyExpired = flagIsTrue(user?.subscriptionExpired) || flagIsTrue(sessionPatch?.subscriptionExpired);
    const explicitlyActive = flagIsFalse(user?.subscriptionExpired) || flagIsFalse(sessionPatch?.subscriptionExpired);
    const nextState = getSubscriptionState(getSalonSubscriptionProfile({ user }));
    if (nextState.expired) setSubscriptionGate('expired');
    else if (nextState.active) setSubscriptionGate('active');
    else if (explicitlyActive) setSubscriptionGate('active');
    else if (explicitlyExpired) setSubscriptionGate('expired');
  }, [isSalon, onSessionUpdate]);

  // Re-read the trial flag when the salon changes (another partner signs in on
  // the same device) — the flag is per salon, never global.
  useEffect(() => { setTrialStarted(isSalon ? isBookingReady(session.userId) : false); }, [isSalon, session.userId]);

  const isPlanExpired = isSalon && subscriptionGate === 'expired';
  // Booking readiness, in the client's terms: a paid plan is live on its own, the
  // free plan is a trial the owner starts from the activation page, and a plan
  // record we cannot read is left to the paywall gate above.
  const isBookingReadyForSalon = isSalon && salonBookingReady({ plan: bookingPlan, expired: isPlanExpired, ready: trialStarted });
  const startFreeTrial = useCallback(() => {
    if (!isSalon) return;
    // Record the start first, and open the booking tabs immediately: the owner
    // must not wait on the network, and an offline tap still has to lead
    // somewhere honest. The backend call below is the durable copy of the same
    // decision, not a gate on this screen.
    markBookingReady(session.userId);
    markTrialOffered(session.userId);
    setTrialStarted(true);
    setOfferDue(false);
    notify?.('success', 'Your free trial has started — your salon can take online bookings.');
    navigate('queue', {}, { replace: true });
    // Ask the server to start the trial too, so the salon becomes bookable for
    // CUSTOMERS and not just in this browser. Allowed to fail: the route ships
    // with the backend patch, and until then the local record above is what the
    // owner sees (the booking tabs are already open by the time this settles).
    Promise.resolve()
      .then(() => api.startBookingTrial?.())
      .catch(error => console.debug(getErrorMessage(error, 'Could not record the trial start on the server yet.')));
  }, [isSalon, navigate, notify, session.userId]);
  // A partner who signs out from the app chrome is usually coming straight back
  // (renewing, switching device, fixing a login), so their sign-out lands on the
  // LOGIN page with the Salon partner role already selected instead of on the
  // public home page. Customers keep the plain sign-out.
  const signOut = isSalon && onLogoutToLogin ? onLogoutToLogin : onLogout;
  const isCheckingSubscription = isSalon && !session.isNewSalon && subscriptionGate === 'checking';
  const isSubscriptionGateScreen = isCheckingSubscription;
  // The three booking tabs. An expired plan closes them behind the renewal
  // notice; a salon whose trial has not started opens the activation page here
  // instead. Everything else — profile, shop, shop orders, notifications,
  // account — is never gated.
  const planBlocksRoute = isPlanExpired && RESTRICTED_SALON_ROUTES.has(route.name);
  const bookingActivationRoute = isSalon && offerDue && !isPlanExpired && !isBookingReadyForSalon && RESTRICTED_SALON_ROUTES.has(route.name);
  // Consume the offer only when it is actually on screen — a partner who never
  // opens a booking tab keeps it for the first time they do — and clear it when
  // another salon signs in on this device (the flag is per salon, never global).
  useEffect(() => {
    if (!isSalon || !session.userId) {
      setOfferDue(false);
      return;
    }
    if (bookingActivationRoute) markTrialOffered(session.userId);
    else setOfferDue(!wasTrialOffered(session.userId));
  }, [isSalon, session.userId, bookingActivationRoute]);
  // The tabs carry the lock only while they are actually closed: an expired
  // plan, or the one-time trial offer that is sitting in front of them.
  const bookingMutedRoutes = isSalon && (isPlanExpired || (offerDue && !isBookingReadyForSalon)) ? RESTRICTED_SALON_ROUTES : null;
  const render = () => {
    const navForScreens = navigate;
    const props = { session, navigate: navForScreens, notify, onSessionUpdate: handleSessionUpdate };
    if (isSalon && session.isNewSalon && route.name !== 'editProfile') return <EditSalonProfileScreen {...props} params={{ ...(route.params || {}), isOnboarding: 'true' }} onLogout={signOut} />;
    // ── The Naai Shop, for BOTH roles ───────────────────────────────────────
    // One set of screens, one UI: the catalog, product page, cart, checkout and
    // order history are the same components either way, and the only thing that
    // changes is the wording/persistence chosen from the session inside them
    // (`shopCopy`, `shopStorageOwnerId`). This block MUST run before the role
    // split: it used to live inside the customer branch only, so a salon
    // partner who tapped Shop matched no salon branch and fell through to the
    // final `return <SalonQueueScreen/>` — the tab opened the customer queue.
    const shopScreen = renderShopRoute(route, props);
    if (shopScreen) return shopScreen;
    if (!isSalon) {
      if (route.name === 'home') return <HomeScreen {...props} />;
      // `params.tab` lets another screen open the request history directly
      // ("Request sent" → "Watch the request"), which is where the countdown is.
      if (route.name === 'bookings') return <BookingsScreen {...props} params={route.params} />;
      // if (route.name === 'products') return <ProductsScreen {...props} />; // retired tab
      if (route.name === 'account') return <AccountScreen {...props} onLogout={onLogout} />;
      if (route.name === 'detail' || route.name === 'salon') return <SalonDetailScreen {...props} params={route.params} />;
      if (route.name === 'services') return <ServicesScreen {...props} params={route.params} />;
      if (route.name === 'schedule') return <ScheduleScreen {...props} params={route.params} />;
      if (route.name === 'notifications') return <NotificationsScreen {...props} />;
      if (route.name === 'delay') return <DelayRequestScreen {...props} params={route.params} />;
      // Inside the signed-in shell the info pages keep an in-app back control;
      // the website versions (GuestShell) render without one.
      if (['about', 'faq', 'terms', 'privacy', 'contact'].includes(route.name)) return <InfoScreen type={route.name} navigate={navForScreens} showBack />;
      return <HomeScreen {...props} />;
    }
    if (route.name === 'queue') return <SalonQueueScreen {...props} />;
    // The leads tab: booking REQUESTS (accept / reject / auto-cancelled), never
    // the bookings the queue works from — different table, different screen.
    if (route.name === 'bookingRequests') return <SalonLeadsScreen {...props} />;
    if (route.name === 'history') return <SalonHistoryScreen {...props} />;
    // if (route.name === 'salonProducts') return <SalonProductsScreen {...props} />; // retired tab
    // `signOut` (not `onLogout`): a partner signing out here is usually coming
    // straight back, so the account screen must land where the sidebar and the
    // phone menu already land — the salon login with the role preselected.
    if (route.name === 'account') return <SalonAccountScreen {...props} onLogout={signOut} onStartTrial={startFreeTrial} trialActive={isBookingReadyForSalon} />;
    if (route.name === 'notifications') return <NotificationsScreen {...props} />;
    if (route.name === 'editProfile') return <EditSalonProfileScreen {...props} params={route.params} onLogout={onLogout} />;
    // The menu on its own: the salon account's "Edit services" button opens this
    // instead of the whole profile editor, so a partner changing a price never
    // re-saves the address, the photos, the hours or the team.
    if (route.name === 'editServices') return <EditSalonServicesScreen {...props} />;
    if (route.name === 'bookingRequest') return <BookingRequestScreen {...props} params={route.params} />;
    if (route.name === 'subscription') return <SubscriptionScreen {...props} params={route.params} />;
    if (route.name === 'salonAbout') return <PartnerInfo type="about" navigate={navForScreens} />;
    if (route.name === 'salonFaq') return <PartnerInfo type="faq" navigate={navForScreens} />;
    if (route.name === 'salonTerms') return <PartnerInfo type="terms" navigate={navForScreens} />;
    return <SalonQueueScreen {...props} />;
  };
  // An expired plan no longer replaces the portal. The gated tab's own screen is
  // never mounted (its API answers PLAN_EXPIRED), so the shop is drawn behind the
  // modal instead: Cancel already has somewhere to land, and a partner who opened
  // the app straight onto the queue sees a usable page under the notice.
  const content = isCheckingSubscription
    ? <SubscriptionGateLoading />
    : bookingActivationRoute
      ? <BookingActivationScreen onStart={startFreeTrial} onOpenShop={() => navigate('shop')} />
      : planBlocksRoute
        ? <ShopScreen session={session} navigate={navigate} notify={notify} onSessionUpdate={handleSessionUpdate} />
        : render();
  const shellNavigate = navigate;
  const renewSubscription = () => navigate('subscription', { mode: 'RENEW' });
  const cancelToShop = () => navigate('shop');
  // Everything below is the APP, not the website: the screens shared with the
  // public site (home, salon page, About/FAQ/Terms/Privacy, Contact) drop their
  // marketing footer and review carousel here. See SurfaceProvider in Shared.jsx.
  return <SurfaceProvider value="app"><div className={cx('app-shell', isSalon && 'salon-shell', isSubscriptionGateScreen && 'subscription-gate-shell', !showBottomNav && 'utility-shell')}>
    {!isSubscriptionGateScreen && <Sidebar session={session} nav={nav} route={route} navigate={shellNavigate} onLogout={signOut} lockedRoutes={bookingMutedRoutes} />}
    <main className="workspace">
      {!isSubscriptionGateScreen && <MobileShellBar
        session={session}
        nav={nav}
        route={route}
        navigate={shellNavigate}
        onLogout={signOut}
        withTabs={showBottomNav}
      />}
      <div className={cx('workspace-content', (isSubscriptionGateScreen || utilityRoutes.includes(route.name)) && 'utility-content', isSubscriptionGateScreen && 'subscription-gate-content')}>
        {content}
      </div>
    </main>
    {!isSubscriptionGateScreen && showBottomNav && <MobileNav nav={nav} route={route} navigate={shellNavigate} lockedRoutes={bookingMutedRoutes} />}
    <div className="alert-dock">
      {toast && <div className={cx('toast', `toast-${toast.type || 'info'}`)} role="status"><span className="toast-mark">{toast.type === 'error' ? '!' : '✓'}</span><span>{toast.message}</span><button onClick={() => setToast(null)} aria-label="Dismiss"><X size={15} /></button></div>}
      {isSalon && <SubscriptionEndedModal open={planBlocksRoute} onRenew={renewSubscription} onCancel={cancelToShop} />}
      {isSalon && bookingAlert && <BookingRequestAlert key={`${bookingAlert.data?.bookingRequestId || ''}:${bookingAlert.sentAt}`} alert={bookingAlert} notify={notify} navigate={shellNavigate} onDone={resolveBookingAlert} onDismiss={dismissBookingAlert} />}
    </div>
  </div></SurfaceProvider>;
}

// The one moment My Naai shows a splash before its shell: an *installed* app
// starting with no session of its own, while it looks for the account the
// browser (or the previous container) already signed in. It resolves in
// milliseconds; without it the user sees a login form, taps nothing, and is let
// into the app a moment later — which reads as "it logged me out".
// Is the salon already looking at this very request? The request screen shows
// the same details, the same countdown and the same three answers, so a card on
// top of it would be a second copy of one alert — and answering the card would
// also navigate away from the screen the owner deliberately opened.
function isOnBookingRequestScreen(bookingRequestId) {
  if (typeof window === 'undefined') return false;
  try {
    if (!window.location.pathname.endsWith('/bookingRequest')) return false;
    const showing = new URLSearchParams(window.location.search).get('bookingRequestId') || '';
    return !showing || !bookingRequestId || showing === String(bookingRequestId);
  } catch {
    return false;
  }
}

function SessionRestoreSplash() {
  return <div className="subscription-gate-loading" role="status" aria-live="polite">
    <div className="subscription-gate-mark"><Sparkles size={22} /></div>
    <h1>Welcome back to My Naai</h1>
    <p>Checking the account already signed in on this device…</p>
    <Spinner label="Restoring your session…" />
  </div>;
}

function SubscriptionGateLoading() {
  return <div className="subscription-gate-loading" role="status" aria-live="polite"><div className="subscription-gate-mark"><Store size={22} /></div><h1>Checking your salon subscription</h1><p>One moment while we verify access to your salon dashboard.</p><Spinner label="Checking subscription…" /></div>;
}

function Sidebar({ session, nav, route, navigate, onLogout, lockedRoutes = null }) {
  const isSalon = session.role === 'SALON';
  const confirm = useConfirm();
  const signOut = async () => { if (await confirm(LOGOUT_CONFIRM)) onLogout?.(); };
  return <aside className="sidebar"><Brand /><div className="sidebar-role"><span className="role-mark">{isSalon ? <Store size={15} /> : <Scissors size={15} />}</span><span><small>Signed in as</small><strong>{isSalon ? 'Salon partner' : 'Customer'}</strong></span></div><nav className="sidebar-nav"><button className={route.name === 'notifications' ? 'active' : ''} onClick={() => navigate('notifications')}><Bell size={18} /><span>Notifications</span>{route.name === 'notifications' && <i />}</button>{nav.map(item => <button key={item.name} className={cx(route.name === item.name ? 'active' : '', lockedRoutes?.has(item.name) && 'plan-locked')} onClick={() => navigate(item.name)} aria-label={lockedRoutes?.has(item.name) ? `${item.label} — inactive` : undefined}><item.icon size={18} /><span>{item.label}</span>{route.name === item.name && <i />}</button>)}</nav><div className="sidebar-bottom"><InstallControl variant="sidebar" /><div className="sidebar-tip"><Sparkles size={16} /><p>{isSalon ? 'Keep your profile fresh to stand out nearby.' : 'Your next great look is closer than you think.'}</p></div><button className="sidebar-logout" onClick={signOut}><LogOut size={16} /> Sign out</button></div></aside>;
}

// The in-app top bar for phones and tablets (the sidebar takes over at 1024px).
//
// It used to be a brand + a bell and nothing else, which left two holes:
//   1. No menu. Below 1024px there is no sidebar, and the bottom nav only
//      renders on the four primary routes — so every utility screen (salon
//      detail, schedule, notifications, subscription, the profile editor…) had
//      NO navigation at all on an iPad. The hamburger fixes that: every route,
//      Sign out and Install now live one tap away at every width.
//   2. The bell had no real hit area and no accessible state.
// `.mobile-menu-button` existed in the stylesheet for this control but was
// never rendered — this is that button, finally wired up.
function MobileShellBar({ session, nav, route, navigate, onLogout, withTabs = false }) {
  const isSalon = session.role === 'SALON';
  // The app's top bar carries the Male / Female pill on the home screen (the
  // search field below it is full width). The same store drives the list, so
  // the two controls are two views of one choice.
  const [gender, setGender] = useSalonGender();
  const showsGender = !isSalon && route.name === 'home';
  const [menuOpen, setMenuOpen] = useState(false);
  const barRef = useRef(null);
  const confirm = useConfirm();
  // Close on navigation (including browser back/forward), on Escape and on any
  // tap outside the bar — a drawer that outlives its tap is a trap.
  useEffect(() => { setMenuOpen(false); }, [route.name, route.params?.salonId]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = event => { if (event.key === 'Escape') setMenuOpen(false); };
    const onPointerDown = event => { if (!barRef.current?.contains(event.target)) setMenuOpen(false); };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => { document.removeEventListener('keydown', onKeyDown); document.removeEventListener('pointerdown', onPointerDown); };
  }, [menuOpen]);
  const go = name => { setMenuOpen(false); navigate(name); };
  const signOut = async () => { setMenuOpen(false); if (await confirm(LOGOUT_CONFIRM)) onLogout?.(); };
  const notificationsActive = route.name === 'notifications';
  return <div className={cx('mobile-shell-bar', menuOpen && 'menu-open', withTabs && 'bar-with-tabs')} ref={barRef}>
    <Brand />
    {/* Phone only: the app's pill sits between the wordmark and the bell. From
        640px up it is hidden here and the website's own "SALONS FOR" switch
        beside the search field is the one you see. */}
    {showsGender && <div className="bar-gender"><GenderToggle value={gender} onChange={setGender} labelled /></div>}
    <div className="mobile-shell-actions">
      <button
        className={cx('notification-button', notificationsActive && 'active')}
        aria-label="Notifications"
        aria-current={notificationsActive ? 'page' : undefined}
        onClick={() => go('notifications')}
      >
        <Bell size={18} />
        <span className="notification-ping" />
      </button>
      <button
        type="button"
        className="mobile-menu-button"
        aria-expanded={menuOpen}
        aria-controls="app-shell-menu"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        onClick={() => setMenuOpen(open => !open)}
      >
        {menuOpen ? <X size={19} /> : <Menu size={19} />}
      </button>
    </div>
    <nav className="mobile-shell-menu" id="app-shell-menu" aria-label="App navigation">
      <span className="mobile-shell-menu-role">{isSalon ? <Store size={14} /> : <Scissors size={14} />}{isSalon ? 'Salon partner' : 'Customer'}</span>
      {nav.map(item => (
        <button key={item.name} className={cx(route.name === item.name && 'active')} aria-current={route.name === item.name ? 'page' : undefined} onClick={() => go(item.name)}>
          <item.icon size={18} /><span>{item.label}</span>
        </button>
      ))}
      <button className={cx(notificationsActive && 'active')} aria-current={notificationsActive ? 'page' : undefined} onClick={() => go('notifications')}>
        <Bell size={18} /><span>Notifications</span>
      </button>
      <InstallControl variant="menu" className="mobile-shell-menu-install" onActivate={() => setMenuOpen(false)} />
      <button className="mobile-shell-menu-logout" onClick={signOut}><LogOut size={18} /><span>Sign out</span></button>
    </nav>
  </div>;
}

// Bottom-bar labels are SHORT versions of the sidebar labels, not string
// surgery on them. The old code did `.replace('Customer ', '').replace('My ', '')`
// on the nav label, which chopped the capital off the front of the word and
// shipped a lowercase "bookings" / "queue" sitting next to "Discover",
// "Shop" and "Account" — visible on every phone and tablet. Each nav entry
// now carries its own `short` label and the bar just renders it.
// The column count follows the nav's length: four tabs on both sides now that the
// old Products tab is gone (Discover, Shop, Bookings, Account for customers;
// Queue, History, Shop, Account for partners).
// The floating bottom bar is MEASURED, not assumed.
//
// Its height is not a constant: it depends on the device's text size, the number
// of tabs, the length of the labels and the safe-area inset. Every clearance in
// the stylesheet (`--nav-clear`: page padding, sticky action bars, the shop cart
// bar) hangs off `--nav-height`, and a guessed value left the last card of the
// home, bookings and booking-request lists tucked under the bar on phones that
// render type a little larger. Reporting the real height keeps every list's last
// row visible, at any text size.
function useReportNavHeight(ref) {
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof document === 'undefined') return undefined;
    const root = document.documentElement;
    const report = () => {
      const height = Math.round(node.getBoundingClientRect().height || 0);
      if (height > 0) root.style.setProperty('--nav-height', `${height}px`);
    };
    report();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(report);
      observer.observe(node);
      return () => { observer.disconnect(); root.style.removeProperty('--nav-height'); };
    }
    window.addEventListener('resize', report);
    window.addEventListener('orientationchange', report);
    return () => {
      window.removeEventListener('resize', report);
      window.removeEventListener('orientationchange', report);
      root.style.removeProperty('--nav-height');
    };
  }, [ref]);
}

function MobileNav({ nav, route, navigate, lockedRoutes = null }) {
  const navRef = useRef(null);
  useReportNavHeight(navRef);
  return <nav className="mobile-nav" ref={navRef} style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>{nav.map(item => <button key={item.name} className={cx(route.name === item.name ? 'active' : '', lockedRoutes?.has(item.name) && 'plan-locked')} aria-current={route.name === item.name ? 'page' : undefined} onClick={() => navigate(item.name)}><item.icon size={20} /><span>{item.short || item.label}</span></button>)}</nav>; }

function PartnerInfo({ type, navigate }) { const content = type === 'about' ? SALON_ABOUT_CONTENT : type === 'faq' ? SALON_FAQ_CONTENT : SALON_TERMS_CONTENT; return <div className="screen info-screen"><div className="page-header"><div className="page-header-leading"><button className="icon-btn ghost" onClick={() => navigate(-1)} aria-label="Go back"><ChevronRight size={19} className="rotate-180" /></button><div><span className="eyebrow">{content.eyebrow}</span><h1>{content.title}</h1></div></div></div><div className="info-intro"><Sparkles size={18} /><p>{content.intro || 'Everything you need to know about partnering with My Naai.'}</p></div><div className="info-sections">{content.sections.map(section => <section key={section.title}><h2>{section.title}</h2><p>{section.text}</p></section>)}</div><div className="info-contact"><span className="info-contact-icon"><HelpCircle size={18} /></span><div><strong>Need more help?</strong><p>Call our partner team on 8380017393</p></div><button onClick={() => window.open('tel:8380017393')}><ChevronRight size={17} /></button></div></div>; }
