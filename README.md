# MyNaai web portal

A mobile-first, responsive PWA for the MyNaai customer and salon partner experiences. The portal mirrors the REST contract used by `rightserveinfotechsystems/my_naai_app` and defaults to the production API at `https://backend.mynaai.in`.

## Run locally

```bash
npm install
npm run dev
```

Build a production bundle with `npm run build` and serve the generated `dist` directory from a host that supports SPA fallbacks and HTTPS for installable PWA behaviour.

## Run the tests

```bash
npm test
```

A Vitest (+ jsdom) suite covers the notification routing/buzzer/token logic and the in-app confirmation dialog (including a guard that fails if a native `window.confirm`/`alert`/`prompt` call comes back). The full mobile→web parity map and what was and wasn't testable here are in [`docs/TESTING-AND-PARITY.md`](docs/TESTING-AND-PARITY.md).

## Naai Shop (storefront for partners and customers)

The **admin-curated catalog** (`shop_products`) is on sale to two audiences
from one set of screens — a Blinkit/Zepto-style store with search and a compact
**Category · For · Price** filter strip, ADD → quantity stepper, a full
**product details page** (photo gallery for multi-image products, price + MRP
savings, seller, delivery facts, same-category suggestions), a "My cart (N)"
shortcut beside "My orders", a floating "N items · ₹X → View cart" bar, cart
with bill details, checkout with **Online (Razorpay) or Cash on Delivery**, a
**My orders** list with a live 4-step status tracker (Placed → Packed → Out for
delivery → Delivered), and **cancel order** before dispatch.

- **Salon partners** buy stock for their chairs: **Shop** tab in the partner
  portal; the parcel goes to the salon.
- **Customers** buy for themselves: **Shop** tab in the customer app plus
  **Naai Shop** / **My shop orders** rows on the account screen; the parcel goes
  to their delivery address.
- **Visitors** get the storefront on the public website — `/shop`,
  `/shopProduct?productId=…`, `/shopCart`, the navbar's **Shop** link, the
  footer link and a **Shop now** band on the home page. Browsing **and filling a
  cart** are free: the account is asked for when they press **Proceed to
  checkout**, where a small dialog explains what it buys (a phone the delivery
  partner can call, a trackable order, My orders later) and one OTP sign-in
  carries the cart onto the account. Order history is never public — My orders
  only exists for a signed-in account.

Those public reads are the open `/api/shop-public/products/list` and
`/api/shop-public/settings/get` (no token, cached, rate-limited), with a
fallback to the partner catalog endpoint so either deployment order works.
Search, the category / gender / price facets and pagination are sent to the API
on every browse (`patches/backend-shop-catalog-filters.patch`); until that patch
is deployed the shop reads the catalog and filters locally instead.

Delivery rules (fee, free-delivery threshold, discounts, COD limit and charges)
come from the admin's shop settings and are applied on the checkout page only.
Orders are **real backend records** (`shop_orders`) created through
`POST /api/shop-orders/create`; the salon/customer cart is mirrored to
`shop_carts` so it follows the account. Full design and the two status tracks:
[`docs/SHOP-FLOW.md`](docs/SHOP-FLOW.md). Selling to customers needs a small
backend change (buyer resolved from the token instead of assuming a salon) —
contract, migration and rollout order in
[`docs/SHOP-CUSTOMERS.md`](docs/SHOP-CUSTOMERS.md); the ready code, as a patch
for each repo, in [`patches/`](patches/README.md).

To preview the whole flow without the production API (demo salon login with
any number + any OTP, fixture catalog):

```bash
MYNAAI_DEV_MOCK_API=1 npm run dev
```

## Distributor location, KM and nearest-first dispatch

Shop orders are delivered by **distributors**, and the admin assigns the parcel
to the partner closest to the delivery point. The coordinates that make that
possible now live in three places, described end to end in
[`docs/DISTRIBUTOR-LOCATION.md`](docs/DISTRIBUTOR-LOCATION.md):

- the **salon portal** (this repo) captures and shows the delivery point — a map
  card at checkout, on the shop order, and on the salon account screen;
- the **admin panel** pins each distributor on a map while adding them, shows a
  **Distance** column and sorts nearest first, and shows the KM next to every
  candidate in the *Assign distributor* drawer;
- the **backend** stores `distributors.latitude/longitude` and a delivery-point
  snapshot per order, and returns `distanceKm` on both.

Distances are great-circle kilometres from one shared implementation
(`src/lib/geo.js` here), rendered on a **free** map stack: Leaflet +
OpenStreetMap in the admin/distributor surfaces, an OSM embed in this portal
plus a small hand-rolled tile map (`src/lib/tileMap.js`, `LocationPicker`) where
a partner or a customer has to **drop a pin** — no API key, no billing account,
no map SDK in the PWA bundle. The admin panel and backend changes are shipped
as ready-to-apply patches in [`patches/`](patches):

```bash
git am patches/backend-distributor-location.patch      # my_naai_backend
git am patches/admin-panel-distributor-location.patch  # my-naai-frontend (+ npm install for leaflet)
```

## Environment

Create `.env.local` when pointing to another environment:

```bash
VITE_API_BASE_URL=https://your-api.example.com
VITE_RAZORPAY_KEY_ID=rzp_live_your_public_key_id
```

`VITE_RAZORPAY_KEY_ID` is a public Razorpay key ID, never a secret. The Razorpay checkout script is loaded in `index.html`; payment order creation and subscription completion still go through the existing MyNaai APIs.

For browser push, create a Firebase Web app and add its public config plus the Web Push certificate key to `.env.local` (the complete list is in `.env.example`):

```bash
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_VAPID_KEY=...
```

Enable the **Web Push certificates** API in Firebase Cloud Messaging and copy the public VAPID key. Booking alerts are a headline feature, so the login page offers them as the first one-tap action and the browser token is sent to the API as `deviceToken` on verification/onboarding. Alerts never gate sign-in: a visitor who declines, or whose browser has blocked the permission, still logs in, and if the API ever insists on a device token the app answers with a short one-tap sheet and retries the same request by itself. Without these values the alerts UI hides itself entirely and OTP sign-in proceeds without a token.

## API compatibility

`src/lib/api.js` preserves the mobile app's endpoint names and payload conventions, including OTP login, salon discovery, bookings, queue actions, services, products, notifications, image upload and subscription flows. Auth state uses the same storage keys (`mynaai`, `mynaaiUser`, `userType`, `isLoggedIn`, and `isNewSalon`) so a migrated web session follows the same shape. The browser FCM token is kept in `FCM_TOKEN` and removed on logout.

Response and session interpretation is shared rather than inlined per screen: `src/lib/flags.js` (`flagIsTrue` / `flagIsFalse`) reads the API's boolean-like fields (`true`, `"true"`, `1`, `"yes"` …) and treats an absent flag as *neither*, so a payload that omits `profileCompleted` cannot be read as "incomplete"; `src/lib/salonProfile.js` owns the incomplete-profile gate (`salonProfileNeedsCompletion`, `hasCoordinate`) and the cached-subscription reads (`getSalonSubscriptionProfile`, `getSalonSubscriptionState`) used by both the auth flow and the partner screens; and `src/lib/api.js` exports `isPlanExpiredResponse` / `isUnknownSalonResponse` so `PLAN_EXPIRED` and "no salon on this number" are classified once, in the module that already parses those payloads. Routing itself is hash-based: `navigate()` writes `#/<screen>?<query>` and `getRouteFromHash()` in `src/App.jsx` parses it back on first paint, on back/forward, and when another tab changes the stored session, falling back to the role's home screen for an unknown or wrong-role hash so a stale deep link can never render an empty shell.

The complete portal behavior and operational notes are in [`docs/MY-NAAI-WEB-PORTAL.md`](docs/MY-NAAI-WEB-PORTAL.md). The look — black, one gold (`#F1B96C`), Poppins 600/400, outlined buttons and no page subtitles — is defined and pinned in [`docs/THEME.md`](docs/THEME.md). Firebase setup, browser token generation and notification payload processing are documented in [`docs/FIREBASE-WEB-PUSH.md`](docs/FIREBASE-WEB-PUSH.md).

## PWA

- Startup is intentionally immediate: session state is restored synchronously from local storage instead of showing a timed splash screen.
- `public/manifest.webmanifest` defines the installable app shell and uses the MyNaai logo.
- `public/sw.js` caches the shell and falls back to the cached app when offline.
- **Installed-PWA layout.** An installed app draws edge to edge, so the device status bar sits on top of the page (iPhone with `black-translucent` — Safari and Chrome on iOS both use WKWebView — and Android with Chrome's edge-to-edge rendering). `index.html` keeps `viewport-fit=cover`, `src/styles.css` exposes `--safe-top/right/bottom/left` from `env(safe-area-inset-*)`, and every surface touching a screen edge is padded with them, so the app name and notification bell are no longer cut in half at the top and the bottom tab bar clears the gesture bar. The mobile header is sticky and painted with the app background, so scrolled content never shows through the status bar strip. `theme-color`/manifest colours match `--black`, and `apple-mobile-web-app-title` gives the iPhone Home Screen icon the name "My Naai" instead of a truncated `<title>`. In a plain browser tab every inset is `0px`, so nothing moves.
- **Product cards stay vertical on phones — two per row.** The Naai Shop and the customer product shelf render the same portrait card at every width: a square photo, a two-line name, price/MRP and a full-width ADD ↔ stepper. Phones used to switch the shop to one full-width horizontal list row per product (a fixed 104px thumbnail on the left), which read like a settings list and showed half the catalog per screen. Two columns now fit a 320px phone without clipping the stepper or the price row.
- **The 2026 logo is the gold "mn" monogram, and it is used everywhere in the same colour.** `public/assets/brand/mynaai-mark.png` is the supplied artwork, extracted to **gold on transparent** (`#F2B96B`, trimmed to the mark); `mynaai-logo.png` is the same art under the second name `scripts/brand-icons.sh` takes. Nothing recolours it: the tab icons, the app icons, the maskable icon, the apple-touch icon, the link preview, Razorpay's checkout tile and the in-app header are all cut from that one file by the script.
- **The notification is not a dark tile.** Its **large** icon is `public/icons/notification-192.png` — the gold mark on transparency at 92% — which is what the banner draws in colour; a plated 192 read as a dark square with a small mark at 64dp. Only the status-bar **badge** is monochrome (`badge-96.png`), because Android throws away every colour channel in the small notification icon and draws a tinted silhouette, and no web API can set that tint. That badge is solid white at full opacity: it used to be white at ~93% alpha, which the phone composited to a grey ghost — the literal dull icon in the bar.
- **Small sizes are framed looser, not tighter.** At 16–32px the counters between the monogram's two arches are a couple of pixels wide, so art that fills the plate closes them and the mark becomes a block: the 16px favicon carries the mark at 62% of the tile and the 32px one at 68%. `src/brandIcons.test.js` pins the gold in every icon, the solid-white badge, the transparent notification icon (against the plated app icon) and the maskable art inside Android's 80% safe circle.
- **Image frames and defaults that hold up on any device.** Salon cards, product tiles, the detail hero and barber slots each use one `aspect-ratio` frame (with a pixel-height fallback) instead of per-breakpoint pixel heights, so a photo is cropped the same way at 320 px and at 1600 px. Missing photos fall back to on-brand artwork — the My Naai monogram for salons, `product-placeholder.svg` for catalog items and `person-placeholder.svg` for specialists — letterboxed by `.image-fallback-tile` on a branded gradient, because the old stock-picture defaults looked like wrong data and a square logo stretched into a wide frame looked broken.
- **Mobile-first responsive pass (navbar, cards, carousel, footer, salon paging).** The public site bar is now a single non-wrapping row whose route links fold into a hamburger dropdown below 1024px (closing on navigation, Escape and outside taps), so the **Login** pill and install icon stay on screen at 320px instead of being pushed past the right edge; the bar only ever shows the mark, the pills and the toggle on a phone. On phones the salon card's **Book now** is a compact 32px card action again (the old ≤520px override had grown it to a full-width 38px banner), the review carousel wraps **circularly** — the active review is index state, so Next on the last review lands on the first and Previous on the first jumps to the last, with dots for position on every width, one review per phone screen, two on tablets (640px+) and three on laptops (900px+). Each card is set out as person (gold initials tile, name, role) → rating → quote, since a name that trailed the quote read as a grey wall of text on a full-width phone card. The footer puts **Explore** and **Salon partners** side by side below 560px, and salon discovery pages past its first 20 records: the grid auto-loads the next page as you scroll (with a **Load more salons** button as the explicit fallback), shows `N of M places` when the API reports a total, de-duplicates by salon id so an API that ignores `page` cannot loop, and ends with an honest "that's every salon" line.
- **One width scale for phones, tablets, iPads and laptops.** Tablets (760–1023px) used to render with **no navigation chrome at all** — `.mobile-shell-bar` and `.mobile-nav` were hidden at 760px, three breakpoints before the 1024px sidebar existed; the phone chrome now survives until the sidebar takes over (bottom nav centred as a 620px pill from 760px), and the public navbar's route links stay folded into the dropdown below 1024px. Tiers are explicit: <560px phones (stacked footer blocks, one review per screen, full-width Send message), 560–759px small tablets, 760–1023px tablets (two-column salon/product/plan grids, phone chrome), 1024–1599px laptops (sidebar at 240px then 274px, three salon columns, larger headings/promo band) and 1600px+ (four columns on the 1460px rail). Support email is `mynaai.in@gmail.com` everywhere it appears.
- **Responsive and browser-compatibility pass.** `--viewport-height` (`100vh`, then `100svh`) gives older iOS Safari/Chrome full-height screens; `-webkit-backdrop-filter` pairs with `backdrop-filter` on every blurred surface for Safari; plan-card and time-slot grids fall back to two readable columns at 320 px; a `@media (pointer: coarse)` rule keeps focused inputs at 16 px so iOS Safari never zooms the page mid-form; the profile editor's sticky action bar and the subscription gate carry the remaining safe-area insets.

- **Confirmations are the app's own sheet.** `src/components/ConfirmDialog.jsx` (`<ConfirmProvider>` + `useConfirm()`, promise-based) backs logout, cancelling a booking, marking a service done, deleting a product/service/specialist and replacing the service list with the type defaults. Native `window.confirm` is unstyled, ignores the safe areas, prefixes the message with the site origin, and is suppressed in some installed-PWA contexts (where it returns `false` and the button looks dead), so it is not used anywhere. The sheet is a bottom sheet on phones and a centred card on larger screens, closes as "cancel" on Escape/backdrop/Cancel, focuses the safe action for destructive prompts, traps Tab, restores focus and scroll-locks the page behind it. Booking-request and delay responses stay single-tap on purpose: they are already explicit choices and the request timer runs five minutes.
- `public/firebase-messaging-sw.js` receives Firebase background messages and maps notification clicks to the matching hash route (`#/bookings`, `#/delay`, or `#/bookingRequest`). Its `notificationclick` listener is registered before `firebase.messaging()` because the SDK's own click handler calls `stopImmediatePropagation()` and opens only `fcmOptions.link`, which made alert-bearing messages un-clickable; the worker also unwraps the SDK's `data.FCM_MSG` and skips its own `showNotification()` when the payload already carried a `notification` block, so each message produces exactly one clickable alert.
- Foreground Firebase messages use the same route mapping without reloading the app.
- Both Account screens carry a collapsible **Alerts & permissions** card: one row for booking alerts and one for location, each with a live state and a single **Turn on** / **How to allow** action, plus a **Support report** button that copies the nine web-push checks (HTTPS, browser APIs, Firebase web config, permission, messaging client, service worker, push subscription, masked FCM token, last foreground message). "Notifications are not working" is therefore both fixable in one tap and pinnable to a specific layer when support needs the detail.
- Salon booking requests offer +10/+20 minute time updates; the mobile-compatible owner-action API sends the delay notification to the customer.
- **The Customer queue card is built for one-handed use on a phone.** Every queued booking shows the customer, the appointment date and time, the services, the specialist and a tap-to-call number, with **Update time** and **Done** on their own full-width row underneath. The card stacks in that order at every width — earlier, the two buttons shared the customer name's flex row and a `width: 100%` mobile override squeezed the name, the date and the time out of sight on an iPhone. Detail type is 11–13.5px rather than the old 9px, a long name wraps instead of vanishing behind an ellipsis, and both actions get a 46px tap target (iOS guidance is 44px). A chip beside the time says what a scroll cannot: `Due now`, `In 1h 20m`, `Overdue by 25 min`, `Slot passed`, and the card's left accent takes the same colour, so the customer already waiting is findable without reading a word. `src/lib/bookingTime.js` owns that maths (local wall-clock, same as the reschedule flow), and the chips re-evaluate every minute while the screen is open.

- **The Customer queue can reschedule an accepted booking.** Each queue card has **Update time** next to **Done**, for when a salon is running late *or* is free early. The salon either **shifts by minutes** (−30…+90 in one tap, or any value from −120 to +240) or **picks the exact time** on a clock, whichever matches how it is thinking; either way an optional note goes to the customer and the salon sees the resolved clock time — `6:30 PM → 6:50 PM · 20 minutes later` — before sending. Times are parsed as local wall-clock, hour/date rollover is handled, a midnight cross is called out and a time in the past is refused. Sending is the whole flow: the salon sets the time and the booking moves — the customer is notified (in-app + push) to come earlier or later, and accepts nothing, because the appointment is already theirs. A drop-in Express + Sequelize controller for that endpoint ships in [`backend/salonUpdateBookingTime.js`](backend/salonUpdateBookingTime.js).
- Foreground push is rendered by the app (browser notification + toast) and only time-critical types auto-navigate, so an informational message cannot pull a customer out of the booking flow.
- Time-critical alerts (a salon booking request, a delay proposal) replay the **exact MyNaai buzzer** the mobile app uses (the `buzzer` / `buzzer_old` WAV sounds in `public/assets/audio`), and pulse the device. The buzzer is decoded through the Web Audio API and unlocked + preloaded on the first user gesture because browsers block audio before an interaction; the foreground notification and the service worker also pass a best-effort `sound` URL and a `vibrate` pattern so supporting browsers can sound/vibrate the alert when the tab is hidden. **You do not need to set a `sound` field on the backend for the web buzzer** — the client owns it. When the PWA is installed and closed, browsers (especially Android Chrome) play the OS notification sound, not a custom file, so the reliable buzz is the Web Audio one that plays whenever the app is open (`src/lib/buzzer.js`).
- **Android, backgrounded tab:** Chrome resumes a hidden tab's audio clock, so the buzz lands at the moment the notification arrives even with the app behind other apps. On iOS that same request stays pending until the app is brought forward, which is why it is abandoned instead of played late — the alert's own sound and vibration cover that window. When the PWA is closed on either platform, the OS plays the notification sound: a web page cannot synthesize a custom tone from a closed service worker, so the phone's alert *is* the buzzer there.
- **The buzzer is testable before signing in.** `/salon-partner` (and the login page) carries the same **Test booking buzzer** the salon sees after sign-in: one tap plays the real WAV plus the alert a booking request produces, so a tester can prove the device — iPhone included, where a notification permission is only ever granted to an app that is actually running. After sign-in, **Alerts & permissions → Send test alert** pushes a real test notification through the backend to this device's own token, which is the only check that covers the closed/background case (it needs the optional `POST /api/notifications/test-push` endpoint; the card says so in plain words if the server does not have it).
- **The buzzer sounds when the notification arrives, never when the app is opened.** A backgrounded phone suspends the AudioContext, and audio scheduled into a suspended context is flushed the moment the app comes back — which is exactly how a late alarm *rang on app open*. Nothing is queued any more: the buzzer plays only when the audio clock is running at that instant (or resumes within the same foreground moment), pending bursts are cancelled when the page goes to the background, the HTMLAudio fallback is one attempt on a visible page instead of a retry chain, unlocking audio is silent (muted element, never the real file), and a push is turned into sound in exactly one place — `src/lib/buzzer.js` — so one booking request can no longer buzz two or three times. While the page genuinely cannot sound anything, the worker's own notification (sound + `vibrate`) is the alert.
- **Booking-request action buttons.** A `BOOKING_REQUEST` notification carries **Accept / Reject / Delay** action buttons, mirroring the mobile app. Clicking Accept or Reject calls the owner-action API directly from the service worker (the session token is mirrored into IndexedDB by `src/lib/api.js` so it works even when the PWA is closed) and closes the alert; Delay opens the request screen with the delay modal. Browsers cap notification actions at two (Chrome), so Accept + Reject are the visible buttons and Delay stays reachable by tapping the notification body — and every action is also available in the **Booking request** screen as a fallback for browsers that do not render action buttons.
- **Booking-request response timer.** A booking-request alert must be answered within **five minutes** (`BOOKING_ACTION_WINDOW_MINUTES` in `src/lib/bookingLeads.js`; the card also honours the server's `expiresAt` when it is earlier), like the mobile app's Notifee chronometer. The web Notification API cannot render a live countdown, so the timer lives in the **Booking request** screen (`Respond in m:ss`), turns red in the final 15 seconds, and auto-closes the browser notification when it expires (the worker's `message` handler clears it by tag). If unsupported action buttons can't be used, the screen's Accept / Reject / Update-time buttons take over.
- Customer discovery sends browser latitude/longitude to `userSalonList`, sorts known distances nearest-first (while keeping the API list when location is unavailable), and offers a location retry. Unknown/API placeholder distances stay hidden; genuinely calculated near-zero distances render as `< 0.1 km`.
- The customer booking time picker shows only future, unbooked slots that do not overlap existing bookings and can fit the selected service duration before closing; an empty day directs the customer to choose another day.
- An incomplete salon login is locked to the full profile editor until the mobile-compatible `edit-salon-profile` body succeeds with valid contact, address, coordinates, hours, services and specialists. Every editor section is collapsed by default with its sub heading, live summary and a `N required` chip visible; required fields carry a red `*`; a failed save opens and scrolls to the offending section.
- Saving a new/incomplete profile continues to the payment screen (20-day free onboarding plan first); saving a routine edit — or any profile that already has an active plan — returns to the salon account screen instead of asking for a second payment.
- **Subscription plans** are ₹199 / 1 month, ₹299 / 2 months and ₹499 / 3 months, and a renewal costs the same as a new purchase (one price list in `src/lib/planDetails.js`).
- Razorpay Checkout reports every outcome explicitly: cancellation, gateway/bank failure (retry inside the sheet), a UPI app hand-off on mobile (Google Pay, PhonePe, Paytm, BHIM) with *Confirming your payment…* on return, redirect returns read from the URL, and a recovery card with the order ID plus support number if the tab was killed mid-payment. The gateway is loaded before the order is created, the order is read out of whatever response shape the backend returns, the registration flow authorizes the order with its temporary token, and the sheet is always closed when a payment ends.
- **The ad band shows every promotion whole, and uses the laptop's width.** `object-fit: cover` in a fixed-height strip cropped a third of each ad on desktop only. The carousel now measures the artwork once it loads and drives the frame from that real ratio (clamped to a sane banner range) with `object-fit: contain`, so nothing is cut on any screen; a blurred copy of the same image fills whatever the height cap leaves over on an unusual shape. From 1024px (guest shell) / 1200px (signed-in shell, which keeps its sidebar) the promo moves **beside the search row** and the band drops its reserved blank space, so the distance between the filters and the salon list is roughly halved on a laptop instead of a full-width strip pushing the list down the page.
- **A granted permission is never presented as an error.** Answering the browser's popup with **Allow** finishes the row: minting the device token is our half of the job, so if the worker or the network is slow the token is retried quietly in the background (`lib/push.js`, with a stale push subscription from an older release rebuilt instead of failing forever), every surface hears about it through the `mynaai:push-token` event, and the sheet that does appear says **Alerts are allowed — finishing setup** and names the real cause (no internet, a rejected VAPID key, a worker that will not start) instead of sending somebody who already allowed alerts back through browser settings. The Support report carries the same reason.
- **Permissions are one tap and never block.** The login page shows two labelled rows — **Notification permission** (button: **Allow notifications**) and the optional **Salons near me** — and each opens the browser's own popup inside that tap (gesture-safe, so Safari actually shows it). The notification row is shown even on a build where booking alerts are not configured yet: the permission is still what the visitor can give, and the button still opens the browser prompt. Nothing fires on a random tap: a surprise prompt is what made people hit Block, and a blocked permission can never be re-asked from JavaScript. A blocked browser still signs in; the row becomes **Fix alerts**, which opens a sheet with three short steps for the browser actually in use, an "I allowed it — Try again" that re-reads the *live* permission, and a reload escape hatch.
- **A tap that gets no popup says why.** Two browsers answer "Allow" with silence, and both used to leave the visitor staring at a button that looked dead. On an **iPhone/iPad tab** there is no web-notification permission to ask for at all — iOS grants it only to an app that was added to the Home Screen — so the login card now gives the Home Screen step instead of spending the tap on a request iOS refuses without showing anything (a location popup at the same moment does appear, which is why "location asked but notifications did not" is an iPhone report; the installed Home Screen app still asks normally). On **Chromium's quieter-messaging UI** (and the auto-block Chrome applies to sites people rarely accept) `requestPermission()` resolves with no prompt and no denial, so the card now names the switch: the bell (or lock) icon next to the address bar → Notifications → Allow. `hiddenPromptHint()` owns that copy per browser and stays silent on iPhone, where the Home Screen rule is the real answer. A **denied** setting (no code can ever re-prompt it) now also names the Android app-level switch on Android — `Settings → Apps → Chrome/Samsung Internet → Notifications → On` — because on Android 13+ and OEM builds the site setting stays stuck at Blocked while the browser app's own notifications are off, which is the "Allow does nothing on Android" report.
- **The sign-in taps ask for alerts on every browser, not just on some.** `prepareDeviceToken()` (behind **Continue with OTP**, **Verify code** and **Create my account**) began with `!promptsAvailable('notifications')`, which the Permissions-Policy trap had answering `false` on every Chromium browser — so on Android (and desktop Chrome, Edge, Brave, Opera, Samsung Internet) the sign-in taps never called `Notification.requestPermission()` and never minted a device token; only the small **Allow notifications** row, the buzzer test and the alerts sheet still asked. With `promptsAvailable()` fixed, that gate no longer fires on an ordinary page, and the tests pin it: a Chrome-shaped policy object on a normal page must still ask from the Continue tap, skip the preview copy and mint the token.
- **The alerts ask is on the page people land on, and every browser gets a real answer.** `mynaai.in` used to offer only the *location* ask on the home page, so a visitor who saw the location popup had no way at all to trigger the notification one — on any device. The discovery band now carries a labelled **Turn on** row beside the location row (`alerts-invite-notice`): nothing is asked until the tap, the tap calls `Notification.requestPermission()` synchronously (gesture-safe), the row retires itself on **Allow**, and **Not now** is remembered so it never nags. When a popup genuinely cannot exist the same tap explains the real cause instead of doing nothing, through one shared rule (`canAskForAlerts()` / `alertsPromptFallback()` in `src/lib/permissions.js`): an **app WebView** (WhatsApp, Instagram, Facebook, LinkedIn, the Google app, plain Android WebView — `detectInAppBrowser()`) is told to open mynaai.in in Chrome or Safari, because those surfaces prompt for location but can never prompt for notifications; an **iPhone tab** gets the Home Screen step; a **cross-origin frame** gets the "open its own tab" line, and a browser whose prompt Chromium hid gets the address-bar bell. The login card, the buzzer test card, the permission sheet and the support report all answer the same way, so no surface can send someone to browser settings that are not the problem.
- **A live page is never mistaken for a preview.** `notifications` is not a Permissions Policy directive (whatwg/notifications#177), so Chromium answers `featurePolicy.allowsFeature('notifications') === false` on *every* page — including an ordinary `mynaai.in` tab — and the old gate read that as "embedded preview", showing “This preview cannot show the notifications prompt. Try the live site.” to visitors who were already on the live site and silently skipping the device-token mint during sign-in. `frameAllowsFeature()` now only treats a `false` as a block when the browser's own `features()` list knows the name; for unknown names the frame is the answer, and the notification ask follows the honest rule — a **cross-origin** frame cannot request it (`isCrossOriginEmbeddedFrame()`, detected by the parent document being unreadable), while a same-origin frame or a normal tab prompts like any page. Geolocation, a real directive, keeps answering through `allowsFeature('geolocation')`, so a frame delegated `allow="geolocation"` prompts instead of being written off as embedded.
- **The buzzer is explained per device, and testable.** Alerts are only useful if they are *heard*, so the sheet names what actually blocks sound on that phone — Android needs `Settings → Apps → Chrome/Samsung Internet → Notifications` on (the site setting stays Blocked while it is off) and the phone off silent, iPhone's silent switch mutes the buzzer, desktop is volume — and the **Alerts & permissions** card has a **Test buzzer** button that fires the same notification plus sound a booking request produces. iPhone is covered in all its browsers: Chrome/Firefox/Edge on iOS cannot receive web notifications at all, so those users are routed to Safari → Add to Home Screen instead of a popup iOS would never show.
- **A blocked location is fixed, not re-tapped.** Every "Allow location" surface (home **Use my location**, the salon address editor, salon signup) reads the live permission first: never-asked opens the browser prompt, already-blocked opens the same three-step sheet, and granted just takes a fresh fix — which is passed straight into the salon list so the distances appear immediately. `requestLocation()` retries once with a longer timeout, because a cold laptop fix (wi-fi positioning, no GPS) often exceeds the first window. Location also stays a soft ask: **Not now** is remembered and the app never nags.
- The install action appears during onboarding/authentication and in the desktop workspace sidebar when the browser exposes the install prompt.
