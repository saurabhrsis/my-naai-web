# Naai Shop — the storefront for partners and customers

A Blinkit/Zepto-style shop over the **admin-curated catalog** (`shop_products`),
sold to two audiences from one set of screens:

- **Salon partners** buy grooming stock for their chairs (the original B2B shop).
- **Customers** buy the same products for themselves, from the customer app or
  from the public website — no partner account needed to browse.

Both get add-to-cart, a Blinkit-style ADD → quantity stepper, a floating
"N items · ₹X → View cart" bar, checkout with **Online (Razorpay) or Cash on
Delivery**, a **My orders** list with a live status tracker, and **cancel
order** before dispatch.

Where the buyer is a salon, the parcel goes to the salon and the order is a
stock purchase; where the buyer is a customer, it goes to their delivery
address. The screens say whichever is true (`src/lib/shopBuyer.js`), and the
two carts never mix: salon carts keep the bare account id, customers are
namespaced under `user:<userId>`.

## Where it lives

| Piece | File |
| --- | --- |
| Shop tab — salon nav (3rd) and customer nav (2nd), plus the public website nav/footer | `src/App.jsx` (`SALON_NAV`, `USER_NAV`, `siteLinks`, routes `shop`, `shopProduct`, `shopCart`, `shopCheckout`, `shopOrders`, `shopOrder`) |
| Who is buying + role-aware wording (`shopAudience`, `buyerName`, `shopCopy`, `shopStorageOwnerId`) | `src/lib/shopBuyer.js` |
| Catalog + filters UI | `src/components/ShopScreen.jsx` |
| Product details page (tap a card) | `src/components/ShopScreen.jsx` (`ShopProductDetailScreen`, route `shopProduct?productId=`) |
| Cart + checkout + success | `src/components/ShopCartCheckout.jsx` |
| My orders + order detail/tracker | `src/components/ShopOrders.jsx` |
| Category / gender / price / sort rules | `src/lib/shopCatalog.js` |
| Cart, bill math, order lifecycle, timeline | `src/lib/shopOrders.js` |
| Server sync (cart + orders per account) | `src/lib/shopServerSync.js` |
| Order-less Razorpay checkout | `src/lib/razorpay.js` (`openRazorpayOrderlessCheckout`, `getRazorpayKeyId`) |
| Design tokens + all `.shop-*` styles | `src/styles.css` (bottom section) |
| Product editor (category/gender + **multiple image uploads**) | `src/components/SalonScreens.jsx` (`SalonProductsScreen`) — **unlinked**: the old Partner Products tab was retired in favour of the shop tab, the screen is kept in the codebase but no longer routed |
| Multi-image parsing (`productImage` comma list → ordered array) | `src/lib/shopCatalog.js` (`parseProductImages`) |

## Flow

```
Shop tab ── search / Category · For · Price selects (one compact strip)
   │  header: My cart (N) · My orders
   │  tap a card ──────────────► Product details page ── ADD → stepper
   │                                        │  photo gallery (cover + thumbs,
   │  ADD → stepper (per product,           │  multiple admin-uploaded photos),
   │  persisted to the cart)                │  price + MRP + % off, seller, tags,
   │                                        │  delivery facts, description,
   │                                        │  "You may also like", cart bar
   ▼
"3 items · ₹897 + delivery at checkout → View cart" floating bar
   ▼
Cart ── Blinkit-style rows: quantity stepper (minus at 1 removes the
           line), per-line totals, free-delivery progress note, bill (item
           total, MRP savings + "you saved" line, delivery marked
           "At checkout"), items-total footer bar
   ▼
Checkout ── delivery address (prefilled from the salon profile, editable;
           state is picked from the Indian state list, and a legacy value
           such as “MH” is mapped onto “Maharashtra”),
           plus the delivery-location map — a tap drops the pin anywhere
           (`LocationPicker`; it starts at the buyer's own location), so the
           point fulfilment navigates to is chosen, not only auto-detected
           └── the FULL bill: delivery fee, COD charges, "To pay"
           └── Pay online (Razorpay, UPI/cards/netbanking)
           └── Cash on delivery ── confirmation box: amount, "Go back" /
               "Place order" (no order is written until it is confirmed)
   ▼
Order placed ── success card with order id + delivery address
   ▼
My orders ── Active / All / Delivered / Cancelled tabs
   ▼
Order detail ── 4-step tracker (Placed → Packed → Out for delivery → Delivered),
                items, address, payment (id, refund state), Cancel order
```

- **Delivery fee / free threshold / discount % / COD rules:** admin-managed
  in the **Shop Settings** tab (the backend's `shop_settings` row — see
  "Admin-managed bill rules" below); the defaults are ₹49, FREE above ₹499,
  no discount, COD unlimited, no COD surcharge. The web fetches the same row
  once per session and the backend **recomputes the bill server-side** at
  order time, so display and charge always match.
- **Timeline:** server-tracked orders follow the salon status track (see
  below); local-only orders fall back to a deterministic timeline from
  `placedAt` — packed after 30 min, out for delivery after 3 h, delivered at
  26 h. The tracker re-renders every 30 s while open.
- **No invented arrival time.** The portal used to print
  `Arriving by Tomorrow, 08:51 pm` on the success card, the order cards and the
  tracker — a clock time calculated as `placedAt + 26 h`, which read as a
  delivery promise nobody had made. Those lines are gone: the success card
  names the delivery address, the order cards and tracker show the live status
  label only, and `formatEta` was removed from `shopOrders.js` so no screen
  can reintroduce a derived arrival clock.
- **Cash on delivery is confirmed first.** Tapping *Place order* with COD
  selected opens the app's own confirmation sheet — "Place this order with cash
  on delivery?" with the exact amount to be collected in cash, a *Go back*
  (keeps the cart and address untouched, writes nothing) and a *Place order*
  that creates the order. The sheet is asked before the button enters its
  loading state, and it also runs for a COD order placed from the checkout
  screen opened by a deep link.
- **Header layout:** on the shop grid the *My cart* / *My orders* shortcuts sit
  on the heading's line and are vertically centred with "Naai Shop" at every
  width (the subtitle runs on its own row underneath). Phones use icon-only
  buttons with the cart count as a badge, so the heading keeps its full width.
  *My orders* has no subtitle — title and Refresh share one row.
- **Cancellation:** server-tracked orders cancel while the salon track is
  `PENDING` / `CONFIRMED` / `PROCESSING` (parcel not yet out for delivery);
  local-only orders while *placed* or *packed*. A paid order that is
  cancelled flips its payment to **Refund requested** (refund to source in
  5–7 working days, per the copy shown).

## Filters

The grid keeps the same **vertical product card at every width — two per row
on phones** (square photo, two-line name, price/MRP, full-width ADD ↔ stepper),
then 3-up from 640px and 5-up from 1024px. Phones previously collapsed to one
full-width horizontal list row per product; the two-up portrait card is the
client-specified mobile layout.

**The card's category line is an app label**, not fine print: `.shop-card-salon`
sits on the mini type step (`--text-micro`: 11 → 12 → 13 → 13 with the device)
in **Medium**, because that is how the app sets a label — the same weight it
sets a name in. It was the last piece of type on the card that had left the
ladder (a hard 10px in Regular). Caps, the one ellipsised line and the muted
colour are unchanged. ("Product card, category font need same as app.")

**The card's selling price is 12px, at every width.** `.shop-card-price-row
strong` was 16px — the loudest type on the card, against the category's 11px
label. It came down to the category's token, and then the client set the number
itself: **12px**, one rung above the label and fixed (no breakpoint re-sizes
it). Only the weight is unchanged: the price stays **600**, the category stays
500, and the struck MRP beside it stays on the label step in the muted grey.
("In product card, make Price font Size Same as Category font Size in product
card. boldness need same as now." → "make price, 12 Px, selling price.")

The whole filter area is one compact strip of **three labelled selects**
(Category · For · Price) — no chip rows and no sort control, so the grid
starts high on the screen and the space stays free for products. Default
order is always *popular* (rating, high to low). The shop header also carries
a **My cart** shortcut (with the live item count) beside **My orders**.

- **Category:** All + Hair care · Beard & grooming · Skin & face · Fragrance ·
  Hair colour · Tools & equipment · Kits & sets (+ any category the backend
  sends that is not in the fixed list).
- **For:** All / Men / Women / Unisex.
- **Price:** Any price · Under ₹500 · ₹500–₹1,000 · ₹1,000+.
- **Search** across name, salon and description.

Delivery facts (the free-delivery threshold, order-by) come from the
admin-managed `shop_settings` row (default free above ₹499), so the shop no
longer renders a delivery banner — only the details-page delivery card still
states the fee/free rule, and it reads it live from the same settings the
backend bills against.

**The cart never quotes a delivery charge.** `ShopBillCard` has two stages:
`cart` bills the products only (item total, order discount, MRP savings) and
marks the delivery row **At checkout**; `checkout` adds the delivery fee, the
COD charge and the real **To pay**. The floating cart bar and the cart footer
quote the same product value (`subtotal`). Adding a delivery fee the moment an
item was added is what made a ₹99 product read “₹199” in the cart strip — a
price that moves when the shopper has not agreed to anything yet cannot be
trusted, and the fee genuinely depends on details checkout collects (address,
payment method, free-delivery threshold).

All filtering is client-side over the catalog (`applyShopFilters` in
`shopCatalog.js` — pure, fully unit-tested). The catalog endpoint
(`POST /api/shop-products/list`) does not accept these
facets, so the portal classifies each product:

1. an explicit `category` / `gender` field on the product record, if the
   company admin set one when creating the shop product
   (`POST /api/shop-products/admin-create`);
2. otherwise keyword inference from the product name (ordered rules, e.g.
   "beard" → beard-grooming, "clipper/razor" → tools & equipment);
3. otherwise unisex (there is no selling salon to borrow a gender from —
   the catalog is company-wide).

So the shop is useful on day one with the existing API and becomes exact the
moment the backend starts persisting the facets.

## Product details page

Tapping a card's image or name opens the **`shopProduct`** route (deep-linkable
as `shopProduct?productId=`) instead of an inline sheet:

- **Hero image** (contain, 4:3) with the % off badge and an out-of-stock veil;
- **Tags** — category, gender, in/out of stock — then the product name, the
  seller line (`Sold by <salon>` when the product is salon-listed, otherwise
  `Supplied by My Naai`) and the price row with struck-through MRP + rating.
  The name is the client's own value ("the product name on the product details
  screen is 18px with font weight 400 (regular), in white"): a flat **18px** at
  every width, in **Regular** (`--weight-body`, 400) — not the 600 an `<h2>`
  inherits, and not the Medium the app's labels use — in the reading white. It
  is declared exactly once, so no breakpoint re-types it. The card's name stays
  its own compact 13px Medium step, one rung below; the cart's is the body step
  in Regular;
- **Every other line on the page is on that ladder too** ("Product details page,
  make Like app same font Size and font, font Color Same for everything"):
  tags and the rating chip on `--text-micro`, the seller line and the About /
  Delivery copy on `--text-fine`, the section headings (`h3`) and the struck MRP
  on `--text-body`, the price left as the page's one big number (24px). Family
  is the app's Poppins (`--font-sans`, the three `@fontsource` weights), and the
  colours are the four app steps: white for the name, the price and the
  headings; `--muted-light` body grey for the tags and the card copy; `--dim`
  label grey for the seller and the MRP; gold for the two card icons and the
  rating star. No breakpoint re-types the page;
- **Large ADD control** (the Blinkit-style in-page button, 44 px), then an
  **About this product** card (description, with a fallback line when the
  backend sends none) and — deliberately **after the description**, so the
  terms are read with the product they belong to — the **Delivery card**:
  *Next-day delivery to your salon · FREE on this item* (FREE only when the
  item clears the free-delivery threshold, otherwise *free above ₹X*),
  *Cash on delivery available · online payment via UPI, cards & netbanking*
  (the COD half drops out when the item is above the admin's COD limit, so
  the page never promises a payment the checkout will refuse), and
  *Free cancellation until the order goes out for delivery*. Every line is
  driven by the admin-managed shop settings (below), not by constants;
- **Photo gallery** — products can carry multiple admin-uploaded photos
  (the editor joins them into the single `productImage` field with commas,
  the same file-path pattern the home-screen salon photos use; `getFileUrl`
  normalises each one at render time). The details page shows the cover big
  with a thumbnail strip; the card and cart use the first photo as the cover
  (the admin catalog card shows a "+N more" badge);
- **"You may also like"** — same category, available, self excluded, by rating
  (max 6), each card tappable to another details page;
- the floating **"N items · ₹X → View cart"** bar follows you, so a product
  added from the page lands in the same persistent cart as the grid.

Unknown ids render a graceful "Product not available" state (the catalog can
shrink under a bookmarked link); out-of-stock products render full details
with the control replaced by an "Out of stock" chip.

## Cart & orders: server-side, per account

The shop's cart and order history live **in the backend, keyed to the salon
account** (`shop_carts` / `shop_orders` tables — see the Naai Shop section of
the `my_naai_backend` README), so an item added on the web shows up when the
same salon logs into the mobile app, and the order history follows the
account, not the browser.

**Two separate product tables on the backend.** The salons' customer-facing
products (`products`, edited by each salon, browsed by the app's customers
under `/api/products/*`) are NOT the shop catalog. The shop browses the
**company's** `shop_products` table via `POST /api/shop-products/list`
(`api.shopProductList`) — no `salonId` anywhere in it.

Because two lists in one app was confusing (and edits in the partner list never
reached the storefront), the old **Products** tab is retired on both the
customer and the partner dashboard. The Naai Shop tab is the only product
surface now; the legacy screens are still in the source but unlinked, and the
old `/products` URL folds onto `/shop` (`SEGMENT_TO_ROUTE` in
`src/lib/routes.js`).

**The catalog is also open to the public website.** A visitor with no token
reads `POST|GET /api/shop-public/products/list` (and `/settings/get` for the
bill rules) — the same handlers as the partner route, mounted without the auth
chain, cached for a minute and rate-limited per IP. The web app asks that door
first while nobody is signed in and falls back to `/api/shop-products/list`, so
a deployment that has not shipped the public mount yet still shows the catalog;
a signed-in account does the reverse. Contract and rollout:
[`SHOP-CUSTOMERS.md`](SHOP-CUSTOMERS.md).

**How the client stays in sync** (`src/lib/shopServerSync.js`):

- the localStorage copy (`mynaaiShopCart:<salonId>`,
  `mynaaiShopOrders:<salonId>`) is the in-session + offline + guest cache and
  updates instantly on every action;
- on mount, a signed-in account **pulls** the server cart (and order list) —
  the server copy wins and is persisted back into the local cache;
- every add / set-qty / remove / clear is pushed **fire-and-forget** at
  `POST /api/shop-cart/*` — a failed push never breaks the session (the local
  copy survives, the next mount re-syncs);
- at checkout the order is placed **through the backend**. `placeOrder`
  generates the `MN…` id locally, and that id is immediately
  **registered** on the server (`POST /api/shop-orders/create`) with the same
  identity. `/api/shop-orders/create` is what makes the order real (the
  `shop_orders` row the admin dashboard and the distributor work from), so the
  success card waits for its answer:
  - **accepted** → the local copy is marked `syncState: 'synced'`, the server
    amounts/payment/status are merged in, the cart (local + server) is
    cleared and the success card shows the order;
  - **cash on delivery rejected** → nothing is placed. The local draft is
    deleted, the cart and address stay exactly as they were, and the checkout
    shows the backend's message with *Try again*;
  - **online payment taken but registration failed** (network/5xx) → the order
    is never thrown away: it is kept with `syncState: 'pending'`, queued in
    `mynaaiShopPendingOrders` and retried by `flushPendingOrders()` on the next
    visit to *My orders*;
- the request body is built **from the API contract**, never from the local
  order: `{ orderId, items[{productId,name,price,qty,…}], address{name,phone,
  line1,city,state,pincode}, payment{method,status,paymentId,amount} }`. Joi
  rejects unknown keys, and one stray key fails the whole order — the delivery
  pin (`address.latitude/longitude`) is added only when it exists and the
  registration is repeated without it if an older backend answers "not
  allowed", so a pin can never cost the salon its order. A line whose
  `productId` is not a catalog UUID is refused before the call with a message
  naming the product;
- **My orders never dresses up a draft as a real order**: anything without a
  server confirmation shows a *Not confirmed* chip, a warning that nobody will
  deliver it, and *Send to My Naai* / *Remove* actions;
- guests (no session token) never touch the network and keep the pure
  localStorage behaviour. A visitor on the public website may browse the whole
  catalog and open any product page, but the first **ADD** asks for a sign-in
  (and returns them to the product): a cart belongs to an account, which is
  what makes it follow the person into the app — online payments stay
  order-less (Razorpay Checkout
  key + amount), and the `razorpay_payment_id` the client stores on the order
  is what the backend's signed webhook flips to PAID.

> **Backend requirement (open).** `createShopOrderSchema` in the backend
> validates the address object strictly, so a delivery pin
> (`address.latitude` / `address.longitude`) is rejected as an unknown key and
> the order is stored without it. The checkout therefore sends the pin only
> when it exists and falls back to a pin-less body on "not allowed", which is
> why a COD order now always lands in `shop_orders`. To store the pin on the
> order, the backend has to add the two optional coordinates to that schema
> (`latitude: Joi.number().min(-90).max(90)`,
> `longitude: Joi.number().min(-180).max(180)`) and persist them on the order
> snapshot; the client needs no change once it does.

**Two status tracks.** The order carries an INTERNAL track (what the company
admin and the assigned **distributor** see:
`PENDING_ASSIGNMENT → AWAITING_ACCEPTANCE → ASSIGNED → PICKED → SHIPPED →
DELIVERED`, moved through `admin-assign-distributor`,
`distributor-accept`/`distributor-reject` (a rejection with a reason sends
the order back to `PENDING_ASSIGNMENT` for re-assignment),
`distributor-update-status` (the distributor advances PICKED → SHIPPED →
DELIVERED themselves, next-step-only) and `admin-update-status`) and a
SALON track (what the buying salon sees). The
salon responses only ever carry the salon track as `status`; the internal
track and the distributor never cross to the client. Every admin/distributor
action is appended to `shop_order_events` (the complete record shown on the
admin dashboard: who, what, before/after status, reason). The 4-step tracker
maps the salon track onto it:

| salon track  | tracker step        |
| ------------ | ------------------- |
| `PENDING`    | Order placed        |
| `CONFIRMED`  | Packing your order  |
| `PROCESSING` | Out for delivery    |
| `SHIPPED`    | Out for delivery    |
| `DELIVERED`  | Delivered           |
| `CANCELLED`  | Cancelled           |

An order fetched from the server carries its raw value as
`order.serverStatus`; the tracker and the cancel gate use it when present,
and fall back to the deterministic `placedAt` timeline for local-only orders
(offline placements, guests).

**Admin-managed bill rules (`shop_settings`).** The delivery fee, the
free-delivery threshold, an order-wide discount %, the COD limit and the COD
surcharge are no longer constants — the company admin edits the five values
in the **Shop Settings** tab of the admin panel (single row on the backend,
`POST /api/shop-settings/admin-update`, self-seeding with the historic
₹49 / free-above-₹499 / no-discount / no-limits defaults). The web shop
fetches the same row once per session (`api.shopSettingsGet` →
`useShopSettings`, `src/lib/shopSettings.js`) and threads it through
`cartTotals(lines, settings, { method })` — so the product page, the cart
bill, the checkout bill (which adds the COD charges while COD is selected)
and the "add ₹X more for FREE delivery" progress bar all agree with each
other and with the server: `createOrder` **recomputes the bill from the
lines + settings** and ignores any client amounts, and it rejects a COD
order whose item total is above the COD limit with a friendly 400 (the
checkout greys the COD radio with the reason, so the customer sees it up
front). The free-delivery threshold applies to the after-discount subtotal,
so a discount can push an order below the free line — and the progress bar
runs on that same subtotal. If the settings fetch fails (offline, or a
deployment ahead of the backend), the shop falls back to the same defaults
the server seeds, so the displayed bill still matches the billed bill.
Order records keep the frozen amounts (item total, discount, delivery fee,
COD charges, total), so a later settings change never rewrites history.

**Cancellation** is server-authoritative for server-tracked orders
(`POST /api/shop-orders/cancel` — free while the parcel has not left the
depot, i.e. until the salon track passes `PROCESSING`); the local timeline
gate applies to local-only orders. A paid order that is cancelled is flagged
**Refund requested** (refund to source in 5–7 working days, per the copy
shown).

## Previewing offline

The production API is not reachable in every sandbox, so `vite.config.js`
ships a dev-only fixture (behind `MYNAAI_DEV_MOCK_API=1`, `apply: 'serve'` —
never in a build, never on by default) that also answers the shop endpoints
and a demo salon login: sign in as **Salon partner** with *any* 10-digit
number and *any* 6-digit OTP to walk the whole shop flow:

```bash
MYNAAI_DEV_MOCK_API=1 npm run dev
```
