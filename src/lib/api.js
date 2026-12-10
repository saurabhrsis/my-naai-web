import {
  SESSION_TOKEN_KEY,
  clearStoredSession,
  setNotificationApiBase,
  writeNotificationAuth as writeNotificationAuthMirror,
} from './session';

// The web client intentionally keeps the same REST contract as the React Native app.
// Set VITE_API_BASE_URL for a staging API; production defaults to the mobile app's API.
const configuredApiUrl = import.meta.env.VITE_API_BASE_URL;
// Vite proxies API calls in local development so the portal can use the mobile
// backend without a browser CORS hop. Production can point this at the same API
// directly (or set VITE_API_BASE_URL to the deployed reverse proxy).
export const API_BASE_URL = (configuredApiUrl || (import.meta.env.DEV ? '' : 'https://backend.mynaai.in')).replace(/\/$/, '');

const TOKEN_KEY = SESSION_TOKEN_KEY;

// Mirrors the mobile Axios interceptor's `isPlanAlertShown` guard. A busy salon
// can make several API requests at once; one response should produce one global
// paywall event, not a stack of redirects. It is reset after logout or a
// successful renewal.
let isPlanAlertShown = false;
export function resetPlanExpiredAlert() {
  isPlanAlertShown = false;
}

// The session itself — the token, the role, the profile, and the copies that
// survive installing the app — lives in ./session. Two facts from there matter
// here: the token can be read synchronously from localStorage (what `request()`
// needs for its Authorization header), and a browser that refuses to store it
// (Safari private mode, storage full) must never make sign-in itself fail.
//
// Tell the session store which API this build talks to, so the token it mirrors
// into IndexedDB for the notification worker carries the right server.
setNotificationApiBase(API_BASE_URL);

export async function writeNotificationAuth(token, apiBaseUrl = API_BASE_URL) {
  return writeNotificationAuthMirror(token, apiBaseUrl);
}

export function getToken() {
  try {
    const stored = localStorage.getItem(TOKEN_KEY);
    if (!stored) return '';
    try {
      const parsed = JSON.parse(stored);
      return parsed?.token || '';
    } catch {
      // Some older builds wrote the bare token string.
      return stored;
    }
  } catch {
    // Storage blocked: the caller simply makes an unauthenticated request and
    // the session store still knows about the account.
    return '';
  }
}

export function setToken(token) {
  if (!token) return;
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token }));
  } catch (error) {
    // Never let a storage refusal break sign-in — see ./session for the mirror.
    console.debug('My Naai could not save the access token to this browser\'s storage.', error);
  }
  writeNotificationAuth(token);
}

export function clearSession() {
  resetPlanExpiredAlert();
  // The whole session goes, everywhere it was mirrored: localStorage, the
  // IndexedDB copy the notification worker reads, and the CacheStorage copy an
  // installed app restores from. Anything less leaves a signed-in ghost behind.
  //
  // `clearStoredSession` writes the synchronous signed-out tombstone and drops
  // the local keys immediately, then deletes the two async mirrors. The promise
  // is returned so a logout can wait for the mirrors before it stops caring;
  // the tombstone is what makes that wait optional rather than load-bearing.
  const cleared = clearStoredSession();
  try { localStorage.removeItem('FCM_TOKEN'); } catch { /* storage blocked */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('mynaai:session-expired'));
  return cleared;
}

export function getServerUrl() {
  return API_BASE_URL;
}

// Uploads are reachable on the backend *only* under its `/getFiles` route, in
// that exact casing (the mobile app registers the route as `/getFiles`, and a
// case-sensitive router will not answer `/getfiles`). Stored paths are messy —
// `/public/uploads/x.jpg`, `public/uploads/x.jpg`, an absolute backend URL, or
// an already-prefixed `/getFiles/...` — so every one of them is normalised here.
// Missing prefix was why ad images requested
// `https://backend.mynaai.in/public/uploads/x.jpg` and never loaded.
export const FILES_ROUTE_PREFIX = '/getFiles';
const BACKEND_HOST = /(?:^|\.)mynaai\.in$/i;

function withFilesPrefix(relativePath) {
  const relative = relativePath.replace(/^\/+/, '').replace(/^getfiles\/+/i, '');
  if (!relative) return '';
  return `${API_BASE_URL}${FILES_ROUTE_PREFIX}/${relative}`;
}

// Rewrite a full URL that already points at our backend but skipped the route,
// so images stored as absolute URLs still resolve. Other hosts (a CDN, Razorpay)
// are left exactly as they are.
function repairBackendFileUrl(value) {
  try {
    const url = new URL(value);
    if (!BACKEND_HOST.test(url.hostname)) return value;
    if (url.pathname.toLowerCase().startsWith(`${FILES_ROUTE_PREFIX.toLowerCase()}/`)) return value;
    return `${url.origin}${FILES_ROUTE_PREFIX}/${url.pathname.replace(/^\/+/, '')}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}

export function getFileUrl(path) {
  if (!path) return '';
  if (typeof path !== 'string') return '';
  const value = path.trim();
  if (!value) return '';
  if (/^(https?:|data:|blob:)/i.test(value)) return repairBackendFileUrl(value);
  if (value.startsWith('/assets/')) return value;
  return withFilesPrefix(value);
}

function queryString(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  const value = query.toString();
  return value ? `?${value}` : '';
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function isPlanExpiredPayload(data, httpStatus) {
  const candidates = [
    data?.status,
    data?.error,
    data?.code,
    data?.errorCode,
    data?.data?.status,
    data?.data?.error,
    data?.data?.code,
    data?.data?.errorCode,
    httpStatus,
  ];
  return candidates.some(value => String(value || '').toUpperCase() === 'PLAN_EXPIRED');
}

// Public form of the PLAN_EXPIRED check for callers that hold either a response
// payload or a thrown ApiError. `request()` already fires the global
// `mynaai:plan-expired` event for any response; the salon shell additionally
// needs to classify the value it was handed so a rejected profile preflight can
// be treated as authoritative ("plan expired") instead of falling back to the
// generic "send this partner to onboarding" path.
export function isPlanExpiredResponse(value) {
  if (!value) return false;
  if (value instanceof ApiError) return isPlanExpiredPayload(value.data, value.status);
  if (value instanceof Error) return false;
  return isPlanExpiredPayload(value, value.status);
}

// The salon login endpoints only know salons that already exist. When the number
// belongs to a partner who registered as an owner but has no salon record yet,
// `/api/salons/send-otp` and `/api/salons/login` answer with a "not found /
// not registered" style failure, and the portal must retry against the owner
// registration endpoints instead. Anything else (a bad OTP, a network failure, a
// 500) must NOT be reinterpreted as "unknown salon", or a partner with a real
// salon would be pushed into re-registering.
const UNKNOWN_SALON_CODES = ['SALON_NOT_FOUND', 'SALON_NOT_REGISTERED', 'SALON_DOES_NOT_EXIST', 'SALON_UNAVAILABLE', 'NOT_FOUND', 'NOT_REGISTERED'];
// A message is only trusted when it is actually about the salon or the partner
// account. A bare "not found" is not enough: "OTP not found" must not send an
// existing partner down the registration path.
const UNKNOWN_SALON_MESSAGE = /\b(salon|partner|account|business)\b[^.]{0,60}?\b(not\s+(found|registered|exist|existing)|does\s*n[o']?t\s+exist|unregistered|unavailable)\b|\b(not\s+found|not\s+registered|unregistered|no)\s+(salon|partner)\b/i;

export function isUnknownSalonResponse(value) {
  if (!value) return false;
  const payload = value instanceof Error ? value.data : value;
  const codes = [
    payload?.status,
    payload?.error,
    payload?.code,
    payload?.errorCode,
    payload?.data?.status,
    payload?.data?.error,
    payload?.data?.code,
    payload?.data?.errorCode,
  ];
  if (codes.some(code => UNKNOWN_SALON_CODES.includes(String(code || '').toUpperCase()))) return true;
  // A bare 404 with no machine-readable code is still an unknown salon, but only
  // for a thrown API error — a 404 payload without a status field is not enough
  // to redirect a partner into registration.
  if (value instanceof ApiError && value.status === 404) return true;
  const message = value?.message || payload?.message || payload?.error;
  return typeof message === 'string' && UNKNOWN_SALON_MESSAGE.test(message);
}

function dispatchPlanExpired(data, httpStatus) {
  if (typeof window === 'undefined' || isPlanAlertShown || !isPlanExpiredPayload(data, httpStatus)) return;
  isPlanAlertShown = true;
  window.dispatchEvent(new CustomEvent('mynaai:plan-expired', {
    detail: { data, httpStatus },
  }));
}

// No API call may spin forever. A booking-request Accept that never answers
// (a dropped mobile connection, a proxy that swallowed the request) used to
// leave the button on its loader indefinitely — the salon could neither retry
// nor tell whether the customer had been answered. Every request now gives up
// after this long and surfaces a retryable error instead.
export const REQUEST_TIMEOUT_MS = 25000;

function withTimeout(signal, timeoutMs) {
  if (typeof AbortController === 'undefined') return { signal, clear: () => {} };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const forward = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forward, { once: true });
  }
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', forward);
    },
  };
}

async function request(path, { method = 'GET', body, params, headers = {}, auth = true, signal, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const requestHeaders = { ...headers };
  if (!isFormData && body !== undefined && !requestHeaders['Content-Type']) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  const token = getToken();
  const hasAuthorizationHeader = Object.keys(requestHeaders).some(key => key.toLowerCase() === 'authorization');
  if (auth && token && !hasAuthorizationHeader) requestHeaders.Authorization = `Bearer ${token}`;
  // The token this request actually carried ('' for anonymous calls). Only a
  // rejection of THIS token may ever clear the session.
  const sentToken = requestHeaders.Authorization ? String(requestHeaders.Authorization).replace(/^Bearer\s+/i, '') : '';

  const guard = withTimeout(signal, timeoutMs);
  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}${queryString(params)}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : isFormData || typeof body === 'string' ? body : JSON.stringify(body),
      signal: guard.signal,
    });
  } catch (error) {
    guard.clear();
    const callerAborted = Boolean(signal?.aborted);
    if (!callerAborted && (error?.name === 'AbortError' || guard.signal?.aborted)) {
      throw new ApiError('The server took too long to respond. Check your connection and try again.', 0, null);
    }
    if (error?.name === 'TypeError') {
      throw new ApiError('Could not reach My Naai. Check your internet connection and try again.', 0, null);
    }
    throw error;
  }
  guard.clear();

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  // This is the web equivalent of the mobile Axios response interceptor:
  // inspect every API response, including non-2xx responses, and notify the
  // mounted salon shell once so it can hard-reset to the renewal screen.
  dispatchPlanExpired(data, response.status);

  if (!response.ok) {
    const message = data?.message || data?.error || `Request failed (${response.status})`;
    // Only wipe the session when the backend rejected the exact token this
    // request carried. An anonymous call (no token sent) or a stale in-flight
    // call from a previous login (the stored token has already moved on)
    // must never clear a live or newer session.
    if (data?.status === 'JWT_FAILED' && sentToken && getToken() === sentToken) clearSession();
    throw new ApiError(message, response.status, data);
  }
  if (data?.status === 'JWT_FAILED' && sentToken && getToken() === sentToken) {
    clearSession();
    throw new ApiError(data?.message || 'Your session has expired.', response.status, data);
  }
  return data;
}

const post = (path, body, options = {}) => request(path, { ...options, method: 'POST', body });
const get = (path, options = {}) => request(path, { ...options, method: 'GET' });
const put = (path, body, options = {}) => request(path, { ...options, method: 'PUT', body });
const del = (path, options = {}) => request(path, { ...options, method: 'DELETE' });

export const api = {
  // User API — endpoint names mirror src/services/communication.js in my_naai_app.
  sendRegisterOtp: userData => post('/api/users/send-otp-register', userData, { auth: false }),
  createUser: userData => post('/api/users/create', userData, { auth: false }),
  userOnBoard: userData => post('/api/users/onboard', userData, { auth: false }),
  userLogin: payload => post('/api/users/send-otp', payload, { auth: false }),
  verifyLogin: payload => post('/api/users/verify-otp', payload, { auth: false }),
  userProfile: ({ userId }) => get('/api/users/profile', { params: { userId } }),
  updateProfile: payload => post('/api/users/update', payload),
  userSalonList: payload => post('/api/salons/salon-list', payload),
  // Same payload, no bearer token required — the public twin for guests
  // browsing before login (request() simply sends no Authorization header).
  userSalonListPublic: payload => post('/api/salons/salon-list-public', payload),
  bookedSalonList: ({ userId }) => post('/api/booking/get-list', { userId }),
  userAds: () => get('/api/advertisement/get-advertisement'),
  toggleSaveSalon: payload => post('/api/users/toggle-saved-salon', payload),
  saveSalon: payload => post('/api/users/save-salon', payload),
  removeSalon: payload => post('/api/users/remove-salon', payload),
  userProductList: payload => post('/api/products/get-all-salons-products-list', payload),
  // Naai Shop (salons buying company stock) — server-side catalog, cart and
  // order record. The catalog is company-wide (table `shop_products`, no
  // salonId); the cart and orders belong to the calling account, so the same
  // salon sees the same cart and history on the web and in the app. The
  // response's `status` on shop orders is the SALON-facing track (the
  // internal fulfilment track + distributor never cross to the client).
  shopProductList: payload => post('/api/shop-products/list', payload),
  // The public storefront's own read-only door: no token, no role, cached at
  // the edge. The website uses it while nobody is signed in (and falls back to
  // it if the signed-in catalog ever rejects an anonymous browse), so the shop
  // never depends on the partner endpoints staying open.
  shopProductListPublic: payload => post('/api/shop-public/products/list', payload),
  shopCartGet: () => post('/api/shop-cart/get', {}),
  shopCartAdd: payload => post('/api/shop-cart/add', payload),
  shopCartSetQty: payload => post('/api/shop-cart/set-qty', payload),
  shopCartRemove: payload => post('/api/shop-cart/remove', payload),
  shopCartClear: () => post('/api/shop-cart/clear', {}),
  shopOrderCreate: payload => post('/api/shop-orders/create', payload),
  shopOrderList: payload => post('/api/shop-orders/list', payload),
  shopOrderGetById: payload => post('/api/shop-orders/get-by-id', payload),
  shopOrderCancel: payload => post('/api/shop-orders/cancel', payload),
  // Public read of the admin-managed shop rules (delivery charges, free
  // threshold, discount %, COD limit + charges) — the shop screens use it to
  // bill and phrase delivery exactly as the server will.
  shopSettingsGet: () => post('/api/shop-settings/get', {}),
  shopSettingsGetPublic: () => post('/api/shop-public/settings/get', {}),
  // Legacy mobile helpers choose the endpoint from the authenticated role.
  // Keep the explicit customer alias below for screens that must not depend on
  // ambient storage (this is also present in communication.js).
  userNotificationList: payload => {
    const role = String(payload?.userType || localStorage.getItem('userType') || '').toUpperCase();
    return post(role === 'SALON' ? '/api/notifications/get-salon-notification-list' : '/api/notifications/get-user-notification-list', payload);
  },
  userNotificationListUser: payload => post('/api/notifications/get-user-notification-list', payload),
  userNotificationCount: payload => {
    const role = String(payload?.userType || localStorage.getItem('userType') || '').toUpperCase();
    return get(role === 'SALON' ? '/api/notifications/get-notification-count' : '/api/notifications/get-user-notification-count', { params: payload });
  },

  // Booking API.
  salonByIdInfo: ({ salonId }) => post('/api/salons/get-salon-by-id', { salonId }),
  bookSalonService: payload => post('/api/booking/book', payload),
  createBookingRequest: payload => post('/api/bookingRequest/create-booking-request', payload),
  getBookingRequestById: bookingRequestId => get(`/api/bookingRequest/get-bookingRequest-by-id/${bookingRequestId}/`),
  bookingRequestCancel: bookingRequestId => post(`/api/booking/booking-request-cancel/${bookingRequestId}`, {}),
  customerDelayResponse: (bookingRequestId, payload) => post(`/api/bookingRequest/customer-delay-response/${bookingRequestId}/`, payload),
  bookingRequestOwnerAction: (bookingRequestId, payload) => post(`/api/bookingRequest/owner-action/${bookingRequestId}/`, payload),
  // The mobile owner-action contract also dispatches the customer delay notification.
  salonDelayBooking: (bookingRequestId, delayMinutes) => post(`/api/bookingRequest/owner-action/${bookingRequestId}/`, { action: 'DELAY', delayMinutes: String(delayMinutes) }),
  // Salon Queue → "Update time". This is a DIFFERENT flow from the owner-action
  // call above (`salonDelayBooking`), and deliberately a different endpoint:
  //
  //   · `salonDelayBooking` answers a first-time booking REQUEST (accept /
  //     reject / delay) on the booking-request endpoint. A delay there is a
  //     PROPOSAL the customer accepts or declines — DELAY_TIME_PROPOSAL.
  //   · this moves the time of a booking the salon has ALREADY ACCEPTED, from
  //     the queue screen. The booking is confirmed and the salon owns the chair,
  //     so the new time is simply the time: it is written straight away and the
  //     customer is told (BOOKING_TIME_UPDATED). Nothing is accepted here —
  //     only the clock changes — so posting it to owner-action would be refused
  //     ("Booking cannot be actioned") or, worse, answered as if the customer
  //     had just asked for the slot.
  //   · addressed by bookingId, because that is what every queue row carries.
  //
  // The payload is the resolved slot the salon previewed, not just an offset:
  //   time   — the new wall clock ('HH:mm:ss'), which the server stores as-is.
  //   date   — the slot's own day, so a change that crosses midnight is exact.
  //   reason — the salon's optional note, quoted in the customer's message.
  salonUpdateBookingTime: (bookingId, { time, date, reason } = {}) => post(
    `/api/booking/salon/queue/update-time/${bookingId}`,
    {
      time,
      ...(date ? { date } : {}),
      ...(reason ? { reason } : {}),
    },
  ),

  // Salon owner API.
  salonOwnerLogin: payload => post('/api/salons/send-register-otp', payload, { auth: false }),
  // Auth is attached when a session exists and skipped when it does not, so one
  // method serves both the logged-in renewal (where several backend builds
  // reject an unauthenticated order) and the pre-session registration flow.
  // `options.headers` carries the temporary verify-otp-register token.
  createPaymentOrder: (payload, options = {}) => post('/api/salons/create-payment-order', payload, options),
  createSalon: (payload, options = {}) => post('/api/salons/create-salon-with-plan', payload, options),
  renewSalon: payload => post('/api/salons/renew-salon-plan', payload),
  verifySalonOwnerLogin: payload => post('/api/salons/verify-otp-register', payload, { auth: false }),
  salonRequest: payload => post('/api/salonrequest/create-request', payload, { auth: false }),
  SalonLogin: payload => post('/api/salons/send-otp', payload, { auth: false }),
  verifySalonLogin: payload => post('/api/salons/login', payload, { auth: false }),
  customerList: payload => post('/api/booking/get-booking-list', payload),
  // The partner plan list — prices, durations and the free-trial length are the
  // admin panel's data now, not this bundle's constants. Public: the
  // registration screen must show the prices BEFORE anyone has an account.
  salonPlanList: () => post('/api/salons/plans/list', {}, { auth: false }),
  // Start the free booking trial on the server, once, for this salon.
  //
  // The client's rule is that a salon is "ready to receive online bookings only
  // after the salon owner activates the trial" — a booking request must not be
  // creatable against a salon that has only registered. That is a server fact
  // (the customer list and the request endpoint both need to honour it), so the
  // portal asks the backend to start the trial when Start Free Trial is pressed.
  //
  // Until the route is deployed the call can fail: `lib/bookingActivation`
  // carries the local record that opens the booking tabs on this device, and
  // App.startFreeTrial never blocks the owner on this request. See
  // docs/BACKEND-SALON-PLANS-API.md §"Booking activation" for the contract.
  startBookingTrial: () => post('/api/salons/start-booking-trial', {}),
  salonProfile: ({ salonId }) => post('/api/salons/get-salon', { salonId }),
  deleteSalonService: serviceId => post('/api/salons/delete-service', { serviceId }),
  // The whole menu in one request — every service, in order, plus the ids to take
  // off it. Its own endpoint on purpose: the profile editor's save re-sends the
  // address, images, hours and barbers with it, so a partner changing one price
  // had to keep the rest of the profile in sync to change it. The salon is taken
  // from the session token on the server, so no `salonId` is sent.
  salonServicesSave: payload => post('/api/salons/services/save', payload),
  deleteSalonBarber: barberId => del('/api/barbers/delete-barber', { body: { barberId } }),
  editSalonProfile: payload => post('/api/salons/edit-salon-profile', payload),
  updateSalonProfile: payload => post('/api/salons/update-salon', payload),
  SalonOpenClose: payload => post('/api/salons/open-close', payload),
  salonQueueHistory: () => get('/api/booking/get-completed-bookings'),
  bookingDone: payload => post('/api/booking/booking-complete', payload),
  getBarbersList: payload => get('/api/barbers/get-salon-barbers', { params: payload }),
  walkInBooking: payload => post('/api/booking/create-walk-in', payload),
  salonProductList: payload => post('/api/products/list', payload),
  // Product categories — ONE list, owned by the admin panel, read by the shop on
  // both sides (the app/website use the same ids and labels). The public door is
  // the visitor's, and is the same data.
  shopCategoriesList: payload => post('/api/shop-categories/list', payload),
  shopCategoriesListPublic: payload => post('/api/shop-public/categories/list', payload),
  createProductList: payload => post('/api/products/create', payload),
  updateProductList: payload => post('/api/products/update', payload),
  deleteProduct: productId => post('/api/products/delete', { productId }),
  salonNotificationList: payload => post('/api/notifications/get-salon-notification-list', payload),
  // ── The salon's booking-request (lead) list ────────────────────────────────
  // Requests, not bookings: a salon owns a list of leads it accepted, rejected
  // or let expire, and a separate list of bookings it is actually working from
  // (`customerList`, `salonQueueHistory`). The web portal's Requests tab reads
  // this endpoint; a deployment that has not shipped the patch yet answers 404
  // and the tab falls back to the notifications feed (see SalonLeads.jsx).
  salonBookingRequestList: payload => post('/api/bookingRequest/salon/list', payload),
  salonBookingRequestSummary: payload => post('/api/bookingRequest/salon/summary', payload),
  // ── The customer's own request history ────────────────────────────────────
  // The other half of the same table: every request THIS customer sent, newest
  // first, with the answer the salon gave (or the window running out). It is a
  // read-only list — the customer answers nothing here, because there is
  // nothing for them to answer: accept / reject belongs to the salon, and the
  // five-minute deadline to the server. A deployment without the patch answers
  // 404 and the tab says so instead of showing an empty history.
  userBookingRequestList: payload => post('/api/bookingRequest/user/list', payload),
  salonNotificationCount: payload => get('/api/notifications/get-notification-count', { params: payload }),

  // A test alert through the real push path, used by the Alerts & permissions
  // card while signed OUT. The body is the browser's own FCM token, so the alert
  // reaches exactly this device and nothing else. `auth: false` keeps it usable
  // before sign-in; a server without the endpoint simply answers 404, which the
  // card reports in plain words instead of failing silently.
  testPush: payload => post('/api/notifications/test-push', payload, { auth: false }),
  // Keeps the server's copy of this browser's FCM token current for the
  // signed-in account (see src/lib/deviceToken.js and docs/FIREBASE-WEB-PUSH.md
  // §4). Without it a token minted AFTER login — the usual web case — is never
  // known to the server, and "permission granted, no notification" follows.
  registerDevice: payload => post('/api/notifications/register-device', payload),

  uploadImages: formData => post('/api/upload/upload-image', formData, { auth: false }),
  // Friendly aliases for browser code.
  uploadImage: file => {
    const formData = new FormData();
    formData.append('image', file);
    return request('/api/upload/upload-image', { method: 'POST', body: formData, auth: false });
  },
};

export async function tryApi(fn, fallback) {
  try {
    return await fn();
  } catch (error) {
    if (fallback !== undefined) return typeof fallback === 'function' ? fallback(error) : fallback;
    throw error;
  }
}
