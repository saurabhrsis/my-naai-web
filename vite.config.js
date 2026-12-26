import { defineConfig, loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { alertConfigWarningMessage, missingAlertVariables } from './buildConfigCheck.js';
import react from '@vitejs/plugin-react';
import { isVersionableModuleId, versionDevSpecifiers as versionDevSpecifiersTo } from './devModuleVersioning.js';

// Development-only salon fixtures.
//
// The public salon list is served by backend.mynaai.in, which a sandbox or an
// offline laptop cannot reach — the home page then correctly shows its "could
// not reach the salon network" state, which makes the discovery list,
// the salon cards and the paging footer impossible to review in a preview.
//
// Start the dev server with MYNAAI_DEV_MOCK_API=1 to serve a pageable 57-salon
// fixture for the three salon endpoints instead. It is `apply: 'serve'` plus an
// env flag, so it never runs in a build, never runs by default, and is not part
// of the deployable app.
const AREAS = ['Dharampeth', 'Sitabuldi', 'Sadar', 'Ramdaspeth', 'Manish Nagar', 'Wardha Road', 'Hingna Road', 'Civil Lines', 'Pratap Nagar', 'Gokulpeth', 'Bajaj Nagar', 'Dhantoli'];
const NAMES = ['Golden Scissors', 'Urban Cut Studio', 'The Grooming Room', 'Blush Beauty Lounge', 'Trim & Co.', 'Style Republic', 'The Barber Shop', 'Glow Unisex Salon', 'Shear Genius', 'Mirror Mirror Salon', 'Velvet Touch', 'Sharp Cuts Family Salon'];
const SERVICES = [
  { serviceId: 's1', serviceName: 'Haircut', price: 150, durationMinutes: 30 },
  { serviceId: 's2', serviceName: 'Beard Trim', price: 80, durationMinutes: 15 },
  { serviceId: 's3', serviceName: 'Hair Spa', price: 499, durationMinutes: 45 },
  { serviceId: 's4', serviceName: 'Head Massage', price: 249, durationMinutes: 20 },
];

function salonFixture(index) {
  const name = `${NAMES[index % NAMES.length]}${index >= NAMES.length ? ` ${Math.floor(index / NAMES.length) + 1}` : ''}`;
  const area = AREAS[index % AREAS.length];
  const genderType = ['UNISEX', 'MALE', 'FEMALE'][index % 3];
  return {
    salonId: `mock-salon-${index}`,
    salonName: name,
    genderType,
    address: `${area}, Nagpur`,
    addressLine1: `${10 + index} ${area} Main Road`,
    city: 'Nagpur',
    state: 'Maharashtra',
    pincode: '440010',
    phoneNumber: `98765${String(10000 + index).slice(-5)}`,
    ownerName: 'Ramesh Kumar',
    latitude: 21.1458 + index * 0.004,
    longitude: 79.0882 + index * 0.003,
    distance: Number((0.4 + index * 0.35).toFixed(2)),
    isOpen: index % 5 !== 3,
    waitTime: index % 5 === 3 ? 'Come back later' : ['5–10 min', '10–15 min', '20–30 min'][index % 3],
    imageUrl: '',
    imagesArray: [],
    businessHours: [{ openingTime: '09:00:00', closingTime: '21:00:00', holidayDays: ['1'] }],
    services: SERVICES,
    barbers: [
      { barberId: `b-${index}-1`, fullName: 'Amit Jichkar', isAvailable: true, ratingAverage: 4.8 },
      { barberId: `b-${index}-2`, fullName: 'Rahul Wankhede', isAvailable: index % 4 !== 0, ratingAverage: 4.5 },
    ],
  };
}

const SALON_FIXTURES = Array.from({ length: 57 }, (item, index) => salonFixture(index));

// The Naai Shop catalog under the same env flag: the products endpoint the
// shop screen reads, with the category/gender facets the shop filters use.
const SHOP_PRODUCT_FIXTURES = [
  { productId: 'shop-1', productName: 'Keratin Repair Shampoo 200ml', price: 499, mrp: 649, rating: 4.8, isAvailable: true, productImage: '/assets/dev/sample-product-square.jpg, /assets/dev/sample-product-portrait.jpg', category: 'hair-care', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-2', productName: 'Matte Clay Pomade 90g', price: 599, mrp: 749, rating: 4.6, isAvailable: true, productImage: '/assets/dev/sample-product-portrait.jpg', category: 'hair-care', gender: 'MALE', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-3', productName: 'Beard Oil 30ml', price: 299, mrp: 399, rating: 4.7, isAvailable: true, productImage: '', category: 'beard-grooming', gender: 'MALE', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-4', productName: 'Beard Trimmer Pro', price: 1899, mrp: 2499, rating: 4.4, isAvailable: true, productImage: '', category: 'tools-equipment', gender: 'MALE', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-5', productName: 'Hair Clipper 2200', price: 2499, mrp: 2999, rating: 4.5, isAvailable: true, productImage: '', category: 'tools-equipment', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-6', productName: 'Argan Hair Serum 100ml', price: 449, mrp: 599, rating: 4.3, isAvailable: true, productImage: '', category: 'hair-care', gender: 'FEMALE', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-7', productName: 'Henna Hair Colour Pack', price: 349, mrp: 449, rating: 4.2, isAvailable: true, productImage: '', category: 'hair-colour', gender: 'FEMALE', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-8', productName: 'Sandalwood Perfume 50ml', price: 799, mrp: 999, rating: 4.6, isAvailable: true, productImage: '', category: 'fragrance', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-9', productName: 'Face Cleanser for Oily Skin 150ml', price: 399, mrp: 499, rating: 4.1, isAvailable: true, productImage: '', category: 'skin-face', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-10', productName: 'Hair Spa Ritual Kit', price: 1299, mrp: 1599, rating: 4.9, isAvailable: true, productImage: '', category: 'kits-sets', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-11', productName: 'Salon Cape & Apron Set', price: 899, mrp: 1199, rating: 4.0, isAvailable: true, productImage: '', category: 'tools-equipment', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
  { productId: 'shop-12', productName: 'Castor Hair Oil 200ml', price: 249, mrp: 329, rating: 4.4, isAvailable: false, productImage: '', category: 'hair-care', gender: 'UNISEX', salon: { salonName: 'My Naai Supplies', genderType: 'UNISEX' } },
];

// A complete demo salon so a partner can sign in OFFLINE (any number, any
// OTP) and walk the whole portal — queue, shop, checkout, orders — without
// the real backend. Active plan on purpose: an expired plan would paywall the
// shell before the shop is ever reachable.
const DEV_SALON = {
  salonId: 'dev-salon-1',
  salonName: 'Golden Scissors',
  genderType: 'UNISEX',
  ownerName: 'Ramesh Kumar',
  phoneNumber: '9876543210',
  addressLine1: '10 Dharampeth Main Road',
  address: 'Dharampeth, Nagpur',
  city: 'Nagpur',
  state: 'Maharashtra',
  pincode: '440010',
  latitude: 21.1458,
  longitude: 79.0882,
  isOpen: true,
  imageUrl: '',
  imagesArray: [],
  profileCompleted: true,
  planType: 'quarterly',
  planStartDate: '2026-10-01',
  planEndDate: '2027-01-01',
  isPlanActive: true,
  businessHours: [{ openingTime: '09:00:00', closingTime: '21:00:00', holidayDays: ['1'] }],
  services: SERVICES,
  barbers: [
    { barberId: 'dev-barber-1', fullName: 'Amit Jichkar', isAvailable: true, ratingAverage: 4.8 },
    { barberId: 'dev-barber-2', fullName: 'Rahul Wankhede', isAvailable: true, ratingAverage: 4.5 },
  ],
};

// Everything the signed-in shell reads on boot, answered from the fixtures so
// no request leaks to the (unreachable-in-sandbox) production API. The real
// endpoints are untouched in production builds — `apply: 'serve'` plus the
// env flag keep this strictly a local-preview aid.
// Requests a customer sends in this preview, kept so the Bookings → Requests
// tab shows the line the flow just handed them to.
const DEV_SENT_REQUESTS = [];
const DEV_MOCK_ENDPOINTS = {
  '/api/salons/send-otp': { status: 'SUCCESS', message: 'OTP sent (dev fixture)' },
  '/api/salons/login': {
    status: 'SUCCESS',
    data: { token: 'dev-salon-token', userId: 'dev-salon-1', profileCompleted: true, salon: DEV_SALON },
  },
  '/api/salons/get-salon': { status: 'SUCCESS', data: DEV_SALON },
  '/api/salons/open-close': { status: 'SUCCESS' },
  '/api/users/send-otp': { status: 'SUCCESS', message: 'OTP sent (dev fixture)' },
  '/api/users/verify-otp': body => ({
    status: 'SUCCESS',
    isUserExist: true,
    data: { token: 'dev-user-token', userId: 'dev-user-1', fullName: 'Demo Customer', phoneNumber: body?.phoneNumber || '9876500000' },
  }),
  '/api/users/profile': { status: 'SUCCESS', data: { userId: 'dev-user-1', fullName: 'Demo Customer', phoneNumber: '9876500000' } },
  '/api/users/update': { status: 'SUCCESS' },
  '/api/booking/get-booking-list': { status: 'SUCCESS', data: { bookings: [] } },
  '/api/booking/get-list': { status: 'SUCCESS', data: { bookings: [] } },
  // Customer history, with the three shapes the row has to cope with: a
  // registered customer with a number, a walk-in whose number was typed in, and a
  // walk-in with the `0000000000` placeholder the API sends when there is none —
  // which the screen must not print.
  '/api/booking/get-completed-bookings': {
    status: 'SUCCESS',
    data: {
      bookings: [
        { bookingId: 'dev-history-1', bookingDate: new Date().toISOString(), bookingTime: '11:30:00', userName: 'Amit Jichkar', userPhone: '9876543210', barberName: 'Amit Jichkar', services: 'Haircut, Beard trim', totalAmount: 450 },
        { bookingId: 'dev-history-2', bookingDate: new Date(Date.now() - 86400000).toISOString(), bookingTime: '18:00:00', userName: 'Neha Deshmukh', userPhone: '9123456780', barberName: 'Rahul Wankhede', services: 'Hair spa', totalAmount: 900 },
        { bookingId: 'dev-history-3', bookingDate: new Date(Date.now() - 2 * 86400000).toISOString(), bookingTime: '10:00:00', userName: 'Walk-in guest', userPhone: '0000000000', barberName: 'Amit Jichkar', services: 'Shaving', totalAmount: 40 },
      ],
    },
  },
  '/api/products/list': { status: 'SUCCESS', data: { products: SHOP_PRODUCT_FIXTURES.slice(0, 4) } },
  // The bill rules the shop quotes from, on both doors (the website reads the
  // public one). Without this a preview shows the built-in defaults instead.
  '/api/shop-settings/get': { status: 'SUCCESS', data: { freeDeliveryAbove: 499, deliveryFee: 49, discountPercent: 0, codThreshold: 0, codCharges: 0 } },
  '/api/shop-public/settings/get': { status: 'SUCCESS', data: { freeDeliveryAbove: 499, deliveryFee: 49, discountPercent: 0, codThreshold: 0, codCharges: 0 } },
  // The salon's leads tab (booking REQUESTS). One live request, one accepted,
  // one rejected and one the window closed on — enough to show every state of
  // the screen, including the "auto-cancelled" bucket.
  '/api/bookingRequest/salon/list': body => {
    const now = Date.now();
    const mins = value => new Date(now - value * 60000).toISOString();
    const requests = [
      { bookingRequestId: 'dev-req-1', customerName: 'Rohit Deshmukh', customerPhone: '9876500001', bookingDate: new Date(now + 86400000).toISOString().slice(0, 10), bookingTime: '18:30:00', status: 'PENDING', createdAt: new Date(now - 15000).toISOString(), services: [{ serviceId: 's1', serviceName: 'Haircut', price: 300 }, { serviceId: 's2', serviceName: 'Beard trim', price: 150 }] },
      { bookingRequestId: 'dev-req-2', customerName: 'Sana Khan', bookingDate: new Date(now + 86400000).toISOString().slice(0, 10), bookingTime: '12:00:00', status: 'ACCEPTED', createdAt: mins(40), services: [{ serviceId: 's3', serviceName: 'Hair spa', price: 900 }] },
      { bookingRequestId: 'dev-req-3', customerName: 'Amit Rane', bookingDate: new Date(now + 172800000).toISOString().slice(0, 10), bookingTime: '16:00:00', status: 'REJECTED', createdAt: mins(90), services: [{ serviceId: 's4', serviceName: 'Fade cut', price: 250 }] },
      { bookingRequestId: 'dev-req-4', customerName: 'Neha Patil', bookingDate: new Date(now + 86400000).toISOString().slice(0, 10), bookingTime: '19:00:00', status: 'PENDING', createdAt: mins(25), services: [{ serviceId: 's5', serviceName: 'Global colour', price: 2400 }] },
    ];
    const wanted = String(body?.status || 'ALL').toUpperCase();
    const filtered = wanted === 'ALL' ? requests : requests.filter(item => item.status === wanted);
    return { status: 'SUCCESS', data: { requests: filtered, pagination: { page: 1, limit: 20, totalPages: 1, totalRequests: filtered.length } } };
  },
  // The partner price list, exactly the shape `POST /api/salons/plans/list`
  // answers with once the backend patch is deployed — including a free trial of
  // 90 days and a plan taken off sale, so the subscription screen can be reviewed
  // against a backend that owns the numbers instead of against the seed.
  '/api/salons/plans/list': {
    status: 'SUCCESS',
    data: {
      plans: [
        { id: 'monthly', title: 'Monthly Plan', label: 'Monthly Plan', price: 199, days: 30, duration: '1 Month (30 Days)', note: 'Flexible month-to-month growth', badge: '', sortOrder: 0, isActive: true, isFree: false },
        { id: 'trial_2_months', title: 'Introductory', label: 'Introductory', price: 299, days: 60, duration: '2 Months (60 Days)', note: 'A gentle start for new partners', badge: '', sortOrder: 1, isActive: true, isFree: false },
        { id: 'quarterly', title: 'Quarterly Plan', label: 'Quarterly Plan', price: 499, days: 90, duration: '3 Months (90 Days)', note: 'Best value for busy salons', badge: 'BEST VALUE', best: true, isRecommended: true, sortOrder: 2, isActive: true, isFree: false },
      ],
      freeTrial: { id: 'Free', title: 'Free trial', label: 'Free trial', price: 0, days: 90, duration: '3 Months (90 Days)', note: 'Start your salon journey at no cost', badge: 'DEFAULT', isFree: true },
      currency: 'INR',
      source: 'fixture',
    },
  },
  // The CUSTOMER's side of the same table: their own requests, with the same
  // four states the salon sees — one still inside its five minutes (so the
  // countdown runs), one accepted, one declined, one that ran out unanswered.
  '/api/bookingRequest/user/list': () => {
    const now = Date.now();
    const mins = value => new Date(now - value * 60000).toISOString();
    const day = offset => new Date(now + offset * 86400000).toISOString().slice(0, 10);
    const requests = [
      ...DEV_SENT_REQUESTS,
      { bookingRequestId: 'dev-me-1', salonName: 'Golden Scissors', salonCity: 'Nagpur', bookingDate: day(1), bookingTime: '18:30:00', status: 'PENDING', createdAt: new Date(now - 45000).toISOString(), services: [{ serviceId: 's1', serviceName: 'Haircut', price: 300 }, { serviceId: 's2', serviceName: 'Beard trim', price: 150 }] },
      { bookingRequestId: 'dev-me-2', salonName: 'Urban Cut Studio', salonCity: 'Nagpur', bookingDate: day(1), bookingTime: '12:00:00', status: 'ACCEPTED', createdAt: mins(90), services: [{ serviceId: 's3', serviceName: 'Hair spa', price: 900 }] },
      { bookingRequestId: 'dev-me-3', salonName: 'Trim & Co.', salonCity: 'Nagpur', bookingDate: day(2), bookingTime: '16:00:00', status: 'REJECTED', createdAt: mins(240), services: [{ serviceId: 's4', serviceName: 'Fade cut', price: 250 }] },
      { bookingRequestId: 'dev-me-4', salonName: 'Glow Unisex Salon', salonCity: 'Nagpur', bookingDate: day(1), bookingTime: '19:00:00', status: 'PENDING', createdAt: mins(25), services: [{ serviceId: 's5', serviceName: 'Global colour', price: 2400 }] },
    ];
    return { status: 'SUCCESS', message: 'Booking requests fetched successfully', data: { requests, pagination: { page: 1, limit: 20, totalPages: 1, totalRequests: requests.length } } };
  },
  // Sending a request from the booking flow. It must land the customer on the
  // Requests tab, so the preview has to accept the call and then show it there.
  '/api/bookingRequest/create-booking-request': body => {
    const salon = [...SALON_FIXTURES, DEV_SALON].find(item => item.salonId === body?.salonId) || DEV_SALON;
    const request = {
      bookingRequestId: `dev-sent-${DEV_SENT_REQUESTS.length + 1}`,
      salonName: salon.salonName,
      salonCity: salon.city,
      bookingDate: body?.bookingDate,
      bookingTime: body?.bookingTime,
      status: 'PENDING',
      createdAt: new Date().toISOString(),
      services: (body?.services || []).map((serviceId, index) => ({
        serviceId,
        serviceName: (salon.services || [])[index]?.serviceName || 'Service',
        price: (salon.services || [])[index]?.price || 0,
      })),
    };
    DEV_SENT_REQUESTS.unshift(request);
    return { status: 'SUCCESS', message: 'Booking request sent (dev fixture)', data: { bookingRequestId: request.bookingRequestId } };
  },
  '/api/bookingRequest/owner-action': { status: 'SUCCESS' },
  '/api/notifications/register-device': { status: 'SUCCESS' },
  '/api/notifications/test-push': { status: 'SUCCESS' },
  '/api/notifications/get-salon-notification-list': { status: 'SUCCESS', data: { notifications: [] } },
  '/api/notifications/get-user-notification-list': { status: 'SUCCESS', data: { notifications: [] } },
  '/api/notifications/get-salon-notification-count': { status: 'SUCCESS', data: { count: 0 } },
  '/api/notifications/get-user-notification-count': { status: 'SUCCESS', data: { count: 0 } },
  '/api/advertisement/get-advertisement': { status: 'SUCCESS', data: { advertisements: [] } },
};

const readBody = req => new Promise(resolve => {
  let raw = '';
  req.on('data', chunk => { raw += chunk; });
  req.on('end', () => {
    try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); }
  });
  req.on('error', () => resolve({}));
});

const sendJson = (res, payload) => {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
};

// Dev-only: never let the browser or a preview proxy cache Vite's transformed
// modules. A cached transform of one file (say an older shopCatalog.js)
// served next to a newer importer (SalonScreens.jsx) is exactly the
// "module does not provide an export named …" blank page. no-store is the
// strong directive — no-cache only means "revalidate", which a wedged
// in-flight reload can skip.
// A version token per dev-server process. Every module URL the browser is
// asked to load carries it (?v=…), so a cache layer (browser, preview proxy)
// that kept an entry from a PREVIOUS server process can never match — the
// URL itself changed. This is what a deploy's content hash does for the
// production build; in dev we just regenerate it on every restart.
const DEV_URL_VERSION = Date.now().toString(36);
// The rewrite itself lives in ./devModuleVersioning.js so it can be unit-tested
// (and so the reason it must cover RELATIVE specifiers is written down there).
// Skipping relative imports is what duplicated `ConfirmDialog.jsx` in the dev
// module graph and silently turned every in-app confirmation — the salon's
// Logout included — into a no-op.
function versionDevSpecifiers(code) {
  return versionDevSpecifiersTo(code, DEV_URL_VERSION);
}

function devNoStorePlugin() {
  return {
    name: 'mynaai-dev-no-store',
    apply: 'serve',
    // Rewrite every module specifier in the transformed ESM (and in the final
    // HTML) so the whole dev module graph sits on fresh URLs.
    transform(code, id) {
      if (typeof code !== 'string' || !id || id.startsWith('\0')) return null;
      if (!isVersionableModuleId(id)) return null;
      return versionDevSpecifiers(code);
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => versionDevSpecifiers(html),
    },
    configureServer(server) {
      // Diagnostic: the preview proxy keeps serving stale copies of the old
      // (unversioned) module URLs. Log every request for a version-less
      // /src/* path and for / so we can see exactly when the proxy/browser
      // asks the origin for them, and with which revalidation headers.
      server.middlewares.use((req, res, next) => {
        const url = String(req.url || '');
        const [rawPath, query] = url.split('?');
        if (rawPath === '/' || (!query && rawPath.startsWith('/src/'))) {
          const inm = req.headers['if-none-match'];
          const ims = req.headers['if-modified-since'];
          console.log(
            `[mynaai-dev-req] ${req.method} ${url.length > 140 ? url.slice(0, 140) + '…' : url}` +
              (inm ? ` if-none-match=${String(inm).slice(0, 48)}` : '') +
              (ims ? ' if-modified-since=yes' : ''),
          );
        }
        next();
      });
      // Upgrade trap: the stale cached page still requests the OLD
      // unversioned module URLs. Whenever one of those requests actually
      // reaches the origin (proxy revalidation/expiry), answer with a 302
      // to the current process's versioned URL — so even a stale HTML copy
      // converges onto the fresh module graph. Versioned, /@ and html-proxy
      // URLs pass through untouched.
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || req.headers.upgrade) return next();
        const [rawPath, query] = String(req.url || '').split('?');
        if (!query && rawPath.startsWith('/src/')) {
          res.statusCode = 302;
          res.setHeader('Location', `${rawPath}?v=${DEV_URL_VERSION}`);
          res.setHeader('Cache-Control', 'no-store');
          res.end();
          return;
        }
        next();
      });
      server.middlewares.use((req, res, next) => {
        const path = String(req.url || '').split('?')[0];
        const shouldNoStore =
          path.startsWith('/src') ||
          path.startsWith('/@') ||
          path === '/' ||
          path === '/index.html';
        if (shouldNoStore) {
          // Vite sets Cache-Control: no-cache on its own (after this hook
          // runs), so re-assert no-store right before the response is
          // flushed — res.end is the last safe moment to set a header.
          const originalEnd = res.end.bind(res);
          res.end = (...endArgs) => {
            try {
              res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            } catch { /* headers already sent */ }
            return originalEnd(...endArgs);
          };
        }
        next();
      });
    },
  };
}

function devSalonFixturePlugin() {
  return {
    name: 'mynaai-dev-salon-fixture',
    apply: 'serve',
    configureServer(server) {
      if (process.env.MYNAAI_DEV_MOCK_API !== '1') return;
      server.middlewares.use(async (req, res, next) => {
        const path = String(req.url || '').split('?')[0];
        const isList = path === '/api/salons/salon-list' || path === '/api/salons/salon-list-public';
        const isDetail = path === '/api/salons/get-salon-by-id';
        // The shop browses the company catalog (shop_products); the legacy
        // endpoint still answers the app's customer marketplace. The server
        // cart/order endpoints are intentionally NOT mocked: the sync layer
        // degrades to the local copy (exactly as it would offline).
        const isShopProducts = path === '/api/shop-products/list'
          || path === '/api/shop-public/products/list'
          || path === '/api/products/get-all-salons-products-list';
        if (isShopProducts) return sendJson(res, { status: 'SUCCESS', data: { products: SHOP_PRODUCT_FIXTURES } });
        const mock = DEV_MOCK_ENDPOINTS[path];
        if (mock) {
          const body = req.method === 'POST' ? await readBody(req) : {};
          return sendJson(res, typeof mock === 'function' ? mock(body) : mock);
        }
        if (!isList && !isDetail) return next();
        const body = req.method === 'POST' ? await readBody(req) : {};
        if (isDetail) {
          const salon = SALON_FIXTURES.find(item => item.salonId === body.salonId);
          return sendJson(res, salon ? { status: 'SUCCESS', data: salon } : { status: 'FAILED', message: 'Salon not found' });
        }
        const query = String(body.searchString || '').trim().toLowerCase();
        const gender = String(body.genderType || '').toUpperCase();
        const matching = SALON_FIXTURES.filter(salon => (
          (!query || `${salon.salonName} ${salon.address}`.toLowerCase().includes(query))
          && (!gender || salon.genderType === gender || salon.genderType === 'UNISEX')
        ));
        const page = Math.max(1, Number(body.page) || 1);
        const pageSize = 20;
        const start = (page - 1) * pageSize;
        const salons = matching.slice(start, start + pageSize);
        console.log(`[dev salon fixture] ${path} page ${page} → ${salons.length}/${matching.length}`);
        return sendJson(res, {
          status: 'SUCCESS',
          data: { salons, totalCount: matching.length, hasMore: start + salons.length < matching.length, page },
        });
      });
    },
  };
}

// A deploy that forgets the alert settings is invisible in the app until a
// customer tries to sign in: without a Firebase web config the build cannot
// mint a device token, and an API that requires one refuses every login. Say so
// in the build log, where the person deploying is actually looking.
//
// The values are gathered from the three places they can really come from —
// the shell, the `.env` files, and a runtime-config.json shipped with the public
// folder — because `process.env` alone is empty for a project that keeps its
// keys in `.env`. That mistake made this warning cry wolf on correctly
// configured builds (reported with the exact .env in hand); the gathering and
// the rule now live in buildConfigCheck.js, with tests.
function alertConfigWarningPlugin() {
  let missing = [];
  return {
    name: 'mynaai-alert-config-warning',
    apply: 'build',
    configResolved(config) {
      let fileValues = {};
      try {
        // The same loader Vite uses for the bundle, with no prefix filter so
        // VITE_* names come back as written in the file.
        fileValues = loadEnv(config.mode, config.envDir || process.cwd(), '');
      } catch { /* no .env files at all: fall through to the other sources */ }
      let runtimeConfig = null;
      try {
        runtimeConfig = JSON.parse(readFileSync(path.join(config.publicDir || 'public', 'runtime-config.json'), 'utf8'));
      } catch { /* the normal case for a build-time deployment */ }
      missing = missingAlertVariables({ env: process.env, fileValues, runtimeConfig });
    },
    buildStart() {
      const message = alertConfigWarningMessage(missing);
      if (message) { this.warn(message); return; }
      // Say it out loud when it IS configured. Without this line the only signal
      // is the absence of a warning, which is how a false alarm went unnoticed.
      this.info?.('Booking alerts are configured — this build carries the Firebase web config.');
    },
  };
}

export default defineConfig({
  plugins: [react(), devNoStorePlugin(), devSalonFixturePlugin(), alertConfigWarningPlugin()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    proxy: {
      '/api': { target: 'https://backend.mynaai.in', changeOrigin: true, secure: false },
      '/getfiles': { target: 'https://backend.mynaai.in', changeOrigin: true, secure: false },
      '/getFiles': { target: 'https://backend.mynaai.in', changeOrigin: true, secure: false },
      '/socket.io': { target: 'https://backend.mynaai.in', changeOrigin: true, secure: false, ws: true },
    },
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
  },
});
