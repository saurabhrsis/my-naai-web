# The theme: black, one gold, Poppins, one flat gold primary

The client's reference is a true-black app with a single accent. This document is
what that means in `src/styles.css` — the tokens, the type scale, the button
language, and the two rules that decide what a page may and may not say. It is
pinned by `src/styles.theme.test.jsx`, so the sheet cannot quietly drift back to
three golds and four weights.

![theme reference](theme-reference.jpeg)

## 1. Colour

These twelve values are the client's list, and they are the same twelve in the
mobile app — "use exactly the same colours as the mobile app… do not add any
other colour to the website or the app". The app's table, as supplied:

| Name | Value | Use |
| --- | --- | --- |
| Black (page, card, panel) | `#000000` | page background, salon card, search box, panels |
| Card raised | `#0A0A0A` | image placeholders, avatars, skeletons |
| Line / border | `rgba(255,255,255,0.10)` | card and field borders, dividers |
| Gold | `#F1B96C` | buttons, accents, icons, active tab |
| Gold soft | `#F8CD94` | hover on gold, type badge text, completed status |
| Gold wash | `rgba(241,185,108,0.12)` | chips, selected states, highlights |
| Muted | `#9AA1A3` | secondary text, placeholders |
| Muted light | `#C6CBCC` | secondary body text, field labels |
| White | `#FFFFFF` | main text (default text colour) |
| Red | `#F27B74` | errors, closed status |
| Green | `#6ED19E` | open status, success |
| Product tile | `#F4F4F4` | light frame behind product photos |

In `src/styles.css` those are the tokens, one per value:

| Token | Value | Used for |
| --- | --- | --- |
| `--black` | `#000000` | the page. Not "very dark grey" — black |
| `--panel` / `--card` | `#000000` | panels, cards, fields: the page black, separated by the hairline and nothing else |
| `--card-raised` | `#0a0a0a` | image placeholders, avatars, skeletons (a card inside a card, a hovered row) |
| `--line` | `rgba(255, 255, 255, 0.10)` | a border that separates, not one that decorates |
| `--gold` | **`#f1b96c`** | the one accent: the primary button, active tab, eyebrow, prices |
| `--gold-soft` | `#f8cd94` | hover of a gold thing |
| `--gold-wash` | `rgba(241, 185, 108, 0.12)` | chips and highlights |
| `--muted` / `--muted-light` | `#9aa1a3` / `#c6cbcc` | secondary type |
| `--white` | `#ffffff` | type |
| `--red` / `--green` | `#f27b74` / `#6ed19e` | a form error and a success dot ("Open now") — **never a surface**; an informational row is a gold wash (`--gold-wash`) under a gold hairline |
| `--product-tile` | `#f4f4f4` | the light frame behind a product photo — the one light surface, and it is a photo's frame, not a panel |

Alpha values are those colours thinned, never new colours: a 30% gold hairline
(`--line-strong`) is the same gold. The only white alpha in the whole file is the
10% of `--line`: a white thinned any further is grey, and grey is not a
surface. `--yellow` and the shop's emerald are gone; a warning is gold, a status
is green.

Four rules:

1. **One gold.** No second accent, no orange, no "gold" sampled from a
   screenshot. Tints of `#f1b96c` are the only variation allowed.
2. **Type is white.** Grey is for a line that is not the point (a timestamp, a
   helper); body copy and labels are white. The salon's name on its own details
   page sits one notch under the page-title step (18px on a phone, 22px from
   640px up): "slightly decrease the salon name in Salon details page".
3. **Black everywhere, never grey.** "Use Black Color everywhere, not grey —
   every page, every card." Every panel, card, field, chip, badge, hover and
   pressed state is the page black (`#000000`) or the app's raised black
   (`#0a0a0a`), separated by a hairline — never a grey fill, never a white wash
   laid over the black, never a grey edge. A hover is a gold wash; an indicator
   that has to be seen (a carousel dot, a sheet grip, a switch track, a
   scrollbar thumb) is gold; a loader shimmers in gold. The one light surface is
   `--product-tile`: the frame a product photo sits on, "product images, white
   background like old". The salon card is flat black like every other card and
   carries no shadow of its own, so it matches the app's card exactly.
4. **The logo is not a CSS colour.** The supplied artwork is drawn in `#F2B96B`
   and `src/brandIcons.test.js` pins that file byte-for-byte. Never recolour,
   lighten, silhouette or re-cut the mark to match a token.

`index.html` and `public/manifest.webmanifest` carry `#000000` as
`theme-color` / `background_color` so the status bar and the installed app's
splash agree with the page.

The second half of the client's reference — the profile screen, which is where
the button language and the "no subtitle" rule are clearest:

![theme reference, profile](theme-reference-profile.jpeg)

## 2. Type

Poppins, **self-hosted** through `@fontsource/poppins` (imported in
`src/main.jsx`), never a font CDN: this is an installed PWA and it must render
its own type offline, on the first paint, without a third-party request. Three
weights ship — the same three the mobile app registers: `400`, `500`, `600`.
Nothing else may be asked for, because a weight that is not shipped is a weight
the browser fakes by smearing the nearest one.

| Role | Token | Weight | Where |
| --- | --- | --- | --- |
| Heading | `--weight-heading` | **600** | `h1`–`h6`, page titles, section heads, a price, a badge, a button label, `<strong>` |
| Medium | `--weight-medium` | **500** | the name of a thing (product, salon, service, specialist), **the value in a label/value row** (an address, a phone number, a count, opening hours, a plan date), a field label, the value inside an input, a secondary action such as *Book now* or *each* |
| Body | `--weight-body` | **400** | everything that is read rather than scanned: sentences, descriptions, list rows and their values, meta, captions, tabs |
| Subheading | `--weight-subheading` | **400** | the secondary line, `small`, a timestamp, a "why am I here" note |

**Regular is the default; SemiBold is the exception.** The client's note was
"we don't need to make all fonts bold … compare Flipkart": a commerce screen
reads as headings at 600, names and labels at 500, content at 400 — never
everything at 600. So a card name is 500 and the ten words under it are 400; a
price is 600 and "each" is 400; a form's label is 500 and the value the customer
typed is 500. If a whole paragraph is 600, it is a mistake, and `<strong>` inside
body copy is the only way to lift a phrase.

The bottom tab bar is deliberately the exception: both states are 400 and only
the colour changes, exactly as in the app.

### A label/value pair is not two headings

The screen that broke this rule was the salon page: *Address* (11/600 uppercase)
sat above the whole address in 12/600, *Working hours* above the hours in 600,
and every service name beside its price in 600 — so the page had one weight and
nothing stood out. The rule now, checked across every guest, customer and salon
screen:

* the **label** is 600, because it is scanned (`ADDRESS`, `WORKING HOURS`);
* the **value** beside it is 500, because it is read (the address itself, the
  hours, a count, a specialist's name, a service's name);
* a **price** stays 600 — it is the one thing on the row being compared;
* a `<strong>` inside a sentence stays 600, but a `<strong>` wrapped around a
  whole value is a 500 in disguise.

`styles.typeHierarchy.test.js` lists every value selector, so a new screen has
to argue with that file before setting its data in 600. The salon page also
carries its name once — in the page header — instead of again in the hero 40px
below it.

**The ladder is the app's ladder.** On a phone the theme snaps every size to one
of six steps, so a web screen and an app screen are set from the same sheet:

| Step | Used for |
| --- | --- |
| **24 / 600** | a page headline (tracking `-1px`, matching the app) |
| **20 / 600** | a section heading, a page title inside the bars |
| **16 / 500** | card and product names, the value inside an input, a price at 600 |
| **14 / 400** | body copy, a primary button label at 600 |
| **12 / 400** | labels, field labels (500), meta, secondary actions |
| **11 / 400** | captions, tabs, badges, MRP, fine print |

Desktop may still interpolate between those steps with `clamp()`; the phone does
not, and the phone block at the end of `src/styles.css` has the last word.
Poppins is a geometric face, so tracking is gentle (`-.02em` on large headings,
not the `-.04em` the old Roboto sheet used).

`--font-sans` keeps `'Roboto Local'` in the stack as the fallback, so a browser
that cannot load the woff2 still sets something legible rather than a system
serif.

## 3. Buttons

One filled control per screen: the **primary** action is a flat gold block with
black words, exactly as in the app.

| Class | Fill | Border | Label |
| --- | --- | --- | --- |
| `.btn-primary` | `var(--gold)` (flat) | gold | `var(--black)` |
| `.btn-secondary` | transparent | white 24% | white |
| `.btn-success` / `.btn-danger` | transparent | green / red | same colour |
| `.btn:disabled`, a closed salon's CTA | transparent | gold | gold |

No gradient and no gloss on the gold: "flat fill #F1B96C with text #000000,
remove the gradient" is the client's instruction, and the salon card's Book now,
the shop's ADD and every `.btn-primary` follow it. Hover moves the fill to
`--gold-soft`; it never re-introduces a gradient.

Everything that is not the primary action keeps the outline — including a
disabled or closed action, which must read as "not now" rather than as a filled
slab. A shared screenshot of the app is the reason: the app's screens each have
exactly one gold block on them.

### The action at the foot of a flow

"Continue button, Confirm Booking Button, Select service continue button, make
all Same and also decrease the width of button." They were three different
controls — 11px type on a 42px pill in the sticky bars, 14px on a 44px pill in
the review sheet, and a 100%-wide block on the shop checkout. One rule now draws
all of them (`.sticky-continue .btn`, `.schedule-total .btn`,
`.booking-review-actions .btn:not(.btn-secondary)`, `.shop-proceed-button`):

* **14px SemiBold on a 44px pill**, radius 999, flat gold with black words.
* **Narrower than the bar**: the pill is sized by its own label, centred, with a
  208px floor so "Book salon" still reads as a button and not as a chip. It is
  never `width: 100%` — that is what made the same action look like a different
  control on each screen.
* On a phone the sticky bar **stacks** (label, then the centred pill). At
  ≥640px it is one row with the label on the left and the pill on the right.

## 3a. Selects

"In some device select is not showing correctly." A native `<select>` hands its
menu to the platform, and on some Androids that popup is narrow enough to wrap
every long option ("Andhra / Pradesh", "Chhattisg / arh"). `SelectField` therefore
draws its own: a `.select-trigger` on the field's black box, and a
`.select-menu` panel positioned from the trigger's rect — `position: fixed`,
`white-space: nowrap` on every option, width from the longest label, clamped to
the viewport, and flipped above the trigger when there is no room below. The
value still lives in a hidden `.select-native` `<select>`, so a form, an autofill
rule or a password manager reads it exactly as before. Keyboard: arrows move,
Enter chooses, Escape closes; a tap outside or a page scroll closes it too.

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
    <Button>Primary — flat gold</Button>
    <Button variant="secondary">Secondary — white outline</Button>
  </div>
</div>
```

* No `subtitle=` — the prop no longer exists.
* Use the tokens (`var(--gold)`, `var(--card)`, `var(--muted)`), never a hex.
* Use `600` for a heading, a price, a badge or a button label, `500` for the
  name of a thing, a label or an input value, and `400` for everything that is
  read as a sentence. Never all three in one block.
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
* One filled control per screen: the primary action (Book Now, Edit Profile) is
  the flat gold block with black words; Logout, View All and everything else are
  outlined, `var(--line)` for the rest.
* `styles.phoneApp.test.js` pins the block and `HomePhoneLayout.test.jsx` pins
  the ordering, the four-card cap and the tiles' actions — run both after
  touching the phone home.

### The bottom bar

One black bar, the same `var(--black)` as the salon card, and **never wider than
the card at every size**: `left`/`right: max(32px, var(--safe-left|right))` on a
phone — 32px in from each edge (the card's gutter is 15px), so the dock sits
inside the cards' edges, 326px against the card's 360px at a 390px viewport
("decrease the width of the navigation bar"); the same 32px at ≤380px, where the
card keeps its 15px gutter. `44px` between 640 and 759px, where the salon band
adds its own padding and the cards start at 30. The bar follows the card, never
the viewport — at a viewport gutter it was the widest thing on the screen,
hanging a gutter's width outside every card above it.

A label's clip is horizontal only. `.mobile-nav button > span` carries
`padding-bottom: 2px` and the matching `margin-bottom: -2px`: a 12px line box is
shorter than an 11px Poppins line with a descender, so `overflow: hidden` for
the ellipsis was also cutting the bottom of "Login"'s g. The padding widens the
clip box by the descender, the negative margin keeps the bar exactly 64px.
No grey, no white tint, no blur, no sheen — "no need to gryish color. need black
only". The tabs are Instagram-style: a flat 21px icon over a label, with no
circle or chip behind the icon. The selected tab is a gold icon (a soft
`drop-shadow`, not a glow box) plus a gold label; **exactly one tab is gold — the
page you are on**. The guest bar used to keep the Login tab's icon gold with its
glow on every page (a muted label beside it), which read as "the profile icon is
always active"; the call to sign in is the gold Login pill in the header, not a
permanently lit tab.

## 7. The premium layer

The theme decides *what* a surface is. The premium layer at the bottom of
`src/styles.css` decides how it **feels**, using four tokens and nothing else:

| Token | What it is |
| --- | --- |
| `--shadow-1 / -2 / -3` | the three depths: a card at rest, a card under the pointer, a sheet or the bottom bar. Pure black, very soft, and nothing else — no inner light |
| `--glow-gold` / `--glow-gold-strong` | the glow cast by the thing you are meant to press — and by nothing else |
| `--ease` | one curve (`cubic-bezier(.22,.9,.24,1)`) for everything that moves |

Three ideas, in order of how much they matter:

1. **Light from above.** The shell paints a gold bloom behind the header and
   photos get a scrim (`.salon-card-image-wrap::after`) so a chip on them always
   reads. Nothing paints a white light on a surface: white at 5% over black *is*
   grey, which is why the old `--sheen` is gone rather than dimmed. The chips are
   lifted to `z-index: 1` to stay above that scrim.
2. **Quiet depth.** Shadows are black and low-contrast; nothing floats in a grey
   halo. Hover lifts a card 2px on a real pointer only (`@media (hover: hover)`),
   so a phone never leaves a card stuck in its hover state.
3. **Gold as jewellery.** Gold is the primary button's flat fill, the bell, the
   active tab and the rating — never a large background.

Two practical rules:

* **Surfaces are the page black.** A card, a panel and a field are all
  `var(--black)`; what separates them is `--line`, never a lighter fill and never
  a gradient of white. A hand-picked grey next to `#f1b96c` reads as cheap in the
  same way a second gold does.
* **Motion is opt-out.** A screen fades in with `opacity` only (a transform
  would trap `position: fixed` sheets inside it), and
  `@media (prefers-reduced-motion: reduce)` switches every animation and
  transition off.

`src/styles.premium.test.js` pins all of it: the tokens, the bloom, the black-only
shadows, the scrim order, the flat gold primary, the glass bars, the
opacity-only fade, the reduced-motion block — and that the palette and the three
type weights are still the theme's. `src/styles.noGrey.test.js` is the harder
lock: no `rgba(255, 255, 255, …)` in the stylesheet except the 10% `--line`, no
surface, edge or shadow painted with a colour outside the twelve, and no grey in
the components either.

## 8. Applying the same theme to the admin panel

The admin panel is a separate repository (`my-naai-frontend`, delivered as
`patches/admin-panel-*.patch`). It already lost its page subtitles in
`admin-panel-8`. Its palette, fonts and button treatment are its own until the
same tokens are ported there — this document covers the customer and salon app
in this repository.
