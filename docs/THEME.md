# The theme: black, one gold, Poppins, outlined buttons

The client's reference is a true-black app with a single accent. This document is
what that means in `src/styles.css` — the tokens, the type scale, the button
language, and the two rules that decide what a page may and may not say. It is
pinned by `src/styles.theme.test.jsx`, so the sheet cannot quietly drift back to
three golds and four weights.

![theme reference](theme-reference.jpeg)

## 1. Colour

| Token | Value | Used for |
| --- | --- | --- |
| `--black` | `#000000` | the page. Not "very dark grey" — black |
| `--panel` | `#0c0c0c` | inputs, list wells, image placeholders (a step up from the page) |
| `--card` | `#121212` | cards and sheets |
| `--card-raised` | `#1a1a1a` | a card inside a card, a hovered row |
| `--line` | `rgba(255,255,255,.10)` | a border that separates, not one that decorates |
| `--gold` | **`#f1b96c`** | the one accent: primary outlines, active tab, eyebrow, prices |
| `--gold-soft` | `#f8cd94` | hover of a gold thing |
| `--gold-wash` | `rgba(241,185,108,.12)` | the fill a gold outline gets on hover |
| `--white` | `#ffffff` | type |
| `--muted` / `--muted-light` | `#9aa1a3` / `#c6cbcc` | secondary type |

Three rules:

1. **One gold.** No second accent, no orange, no "gold" sampled from a
   screenshot. Tints of `#f1b96c` are the only variation allowed.
2. **Type is white.** Grey is for a line that is not the point (a timestamp, a
   helper); body copy and labels are white.
3. **The logo is not a CSS colour.** The supplied artwork is drawn in `#F2B96B`
   and `src/brandIcons.test.js` pins that file byte-for-byte. Never recolour,
   lighten, silhouette or re-cut the mark to match a token.

`index.html` and `public/manifest.webmanifest` carry `#000000` as
`theme-color` / `background_color` so the status bar and the installed app's
splash agree with the page.

The second half of the client's reference — the profile screen, which is where
the outline-button language and the "no subtitle" rule are clearest:

![theme reference, profile](theme-reference-profile.jpeg)

## 2. Type

Poppins, **self-hosted** through `@fontsource/poppins` (imported in
`src/main.jsx`), never a font CDN: this is an installed PWA and it must render
its own type offline, on the first paint, without a third-party request. Two
weights ship — `400` and `600` — and nothing else may be asked for, because a
weight that is not shipped is a weight the browser fakes by smearing the nearest
one.

| Role | Weight | Where |
| --- | --- | --- |
| Heading | **600** | `h1`–`h6`, page titles, card titles, button labels |
| Body | **600** | body copy, labels, list rows |
| Subheading | **400** | the secondary line: help text under a field, `small`, a caption, a timestamp |

Hierarchy comes from size, colour and space — not from a third weight. Poppins
is a geometric face, so tracking is gentle (`-.02em` on large headings, not the
`-.04em` the old Roboto sheet used).

`--font-sans` keeps `'Roboto Local'` in the stack as the fallback, so a browser
that cannot load the woff2 still sets something legible rather than a system
serif.

## 3. Buttons

Every button is a **border on black**, never a block of colour:

| Class | Outline | Label |
| --- | --- | --- |
| `.btn-primary` | gold | gold |
| `.btn-secondary` | white 24% | white |
| `.btn-success` / `.btn-danger` / `.btn-warning` | green / red / yellow | same colour |

All are `border-radius: 999px`, one border's width of separation from the page,
and a tinted wash on hover instead of a fill. `.icon-btn` follows the same rule:
a gold outline, transparent inside (`.icon-btn.ghost` is the white one).

Why: a filled accent button changes the contrast of the surface behind it, and
in a black theme that reads as a hole in the page. An outline keeps the screen
quiet and still marks the one thing to press.

## 4. No page subtitles

`PageHeader` renders a title, an optional **eyebrow** above it, and the page's
controls. It has no subtitle slot, and every screen's `subtitle=` was removed —
the client asked for the descriptive line under each page title to go,
everywhere.

Where a page needs to say *who* it is about, that goes in the eyebrow:

```jsx
<PageHeader title="Select services" eyebrow={salon.salonName} onBack={…} />
<PageHeader title="Order details" eyebrow={`Order ${order.id} · ${formatDate(order.placedAt)}`} />
```

Anything a person must actually read is body copy in the page itself (an
`EmptyState`, a notice, a card), never a sentence that exists to fill the space
under an `h1`. The two exceptions, both deliberate:

* **Section descriptions** inside the salon profile editor
  (`CollapsibleSection`'s `subtitle`) are field help, not page subtitles — they
  stay.
* **The login card's one-line value proposition** stays: it is the only copy on
  that screen, and it is what tells a partner which door they are at.

## 5. What a new screen should look like

```jsx
<div className="screen">
  <PageHeader title="Booking requests" action={<button className="refresh-text-button">Refresh</button>} />
  <section className="card">…</section>
  <div className="screen-actions">
    <Button>Primary — gold outline</Button>
    <Button variant="secondary">Secondary — white outline</Button>
  </div>
</div>
```

* No `subtitle=` — the prop no longer exists.
* Use the tokens (`var(--gold)`, `var(--card)`, `var(--muted)`), never a hex.
* Use `600` for anything that is read, `400` for anything that is glanced at.
* `min-width: 0` and wrapping labels on anything that sits in a flex row, so a
  long label grows the button instead of spilling out of it (see
  `styles.buttonFit.test.js`).

## 6. The phone view is the mobile app

The client's two app screenshots (`theme-reference.jpeg`, `theme-reference-profile.jpeg`)
are the reference for what a **phone** shows. From 640px up nothing changed —
that is still the website. Below 640px the customer side is the app:

| App screen | Where it lives |
| --- | --- |
| Monogram + "My Naai" + "Look Good · Feel Great", bell | the phone top bar (`.mobile-shell-bar`), so it is there on every tab |
| Male / Female pill above the search box | `.home-search-row` (reordered, `.gender-toggle`) |
| Promo card with dots | the admin's campaign (`.ad-carousel`) when one is live, otherwise the built-in `.home-app-hero` |
| Four category tiles | `.home-app-tiles` — Salon Booking, Grooming (Male), Beauty Care (Female), MyNaai Shop |
| "Top Rated Salons" + View All | `.home-app-section-head`; the list is sorted by rating and capped at four cards (`.salon-grid.is-preview`) until View All |
| Salon card: photo left, rating, name, location, Book Now | `.salon-card` becomes a two-column grid; the open/closed badge and the distance chip stay on the salon's own page |
| Profile: name, phone, Edit Profile, menu rows, Logout | `.customer-profile-card`, `.account-card`, `.customer-logout` |
| Bottom bar: circular icon + label | `.mobile-nav` (Home, Bookings, Shop, Profile — the app's order) |

Rules of thumb for anything new on a phone:

* Put the phone-only markup **inside** the `@media (max-width: 639px)` block in
  `styles.css` (or hide it there and show it on desktop). The app pieces
  (`.home-app-*`) are declared `display: none` once, outside every breakpoint,
  so a laptop never sees them.
* The tab wording is the app's wording: **Home** (not "Discover") and
  **Profile** (not "Account").
* Everything is outlined: gold for the primary action (Book Now, Edit Profile,
  Logout, View All), `var(--line)` for the rest.
* `styles.phoneApp.test.js` pins the block and `HomePhoneLayout.test.jsx` pins
  the ordering, the four-card cap and the tiles' actions — run both after
  touching the phone home.

## 7. The premium layer

The theme decides *what* a surface is. The premium layer at the bottom of
`src/styles.css` decides how it **feels**, using four tokens and nothing else:

| Token | What it is |
| --- | --- |
| `--shadow-1 / -2 / -3` | the three depths: a card at rest, a card under the pointer, a sheet or the bottom bar. Pure black, very soft, each with the same 1px inner top light |
| `--glow-gold` / `--glow-gold-strong` | the glow cast by the thing you are meant to press — and by nothing else |
| `--sheen` | the white light on the top edge of every card, gone by the middle |
| `--ease` | one curve (`cubic-bezier(.22,.9,.24,1)`) for everything that moves |

Three ideas, in order of how much they matter:

1. **Light from above.** The shell paints a gold bloom behind the header, every
   card wears `--sheen` plus the same inner top light, and photos get a scrim
   (`.salon-card-image-wrap::after`) so a chip on them always reads. The chips
   are lifted to `z-index: 1` to stay above that scrim.
2. **Quiet depth.** Shadows are black and low-contrast; nothing floats in a grey
   halo. Hover lifts a card 2px on a real pointer only (`@media (hover: hover)`),
   so a phone never leaves a card stuck in its hover state.
3. **Gold as jewellery.** Gold lights the primary outline, the bell, the active
   tab and the rating — never a large background.

Two practical rules:

* **Surfaces are neutral black.** Every dark surface was re-cut to a neutral
  grey (`#121212`, `#1a1a1a`, `#101514` → `#141414` …). A green- or blue-cast
  grey next to `#f1b96c` reads as cheap in the same way a second gold does —
  add a new surface with `var(--card)` / `var(--panel)`, never a hand-picked
  green-grey.
* **Motion is opt-out.** A screen fades in with `opacity` only (a transform
  would trap `position: fixed` sheets inside it), and
  `@media (prefers-reduced-motion: reduce)` switches every animation and
  transition off.

`src/styles.premium.test.js` pins all of it: the tokens, the bloom, the sheen,
the scrim order, the outlined primary button, the glass bars, the opacity-only
fade, the reduced-motion block — and that the palette and the two type weights
are still the theme's.

## 8. Applying the same theme to the admin panel

The admin panel is a separate repository (`my-naai-frontend`, delivered as
`patches/admin-panel-*.patch`). It already lost its page subtitles in
`admin-panel-8`. Its palette, fonts and button treatment are its own until the
same tokens are ported there — this document covers the customer and salon app
in this repository.
