# The theme: black, one gold, Poppins, one flat gold primary

The client's reference is a true-black app with a single accent. This document is
what that means in `src/styles.css` — the tokens, the type scale, the button
language, and the two rules that decide what a page may and may not say. It is
pinned by `src/styles.theme.test.jsx`, so the sheet cannot quietly drift back to
three golds and four weights.

![theme reference](theme-reference.jpeg)

## 1. Colour

These are the client's colours, and they are the same ones in the mobile app —
"use exactly the same colours as the mobile app… do not add any other colour to
the website or the app". The app's table, as supplied, after the follow-up that
settled it: **"remove all grey colour or other greyish shade, make completely
black"**. So the two greys the table used to carry are gone — a card is the
page black, and a secondary line of type is white. The app's table:

| Name | Value | Use |
| --- | --- | --- |
| Black (page, card, panel) | `#000000` | page background, salon card, search box, panels |
| Card raised | `#000000` | image placeholders, avatars, skeletons — the page black, not a shade of it |
| Line / border | `rgba(255,255,255,0.10)` | **every** decorative edge: fields, dividers, cards (the salon card included), badges, selected tiles, focus states — the app's cart hairline, white at 10% over the black |
| Gold | `#F1B96C` | buttons, accents, icons, active tab |
| Gold soft | `#F8CD94` | hover on gold, type badge text, completed status |
| Gold wash | `rgba(241,185,108,0.12)` | retired as a fill — see "perfectly black" below; the token stays defined for old references |
| Muted | `#FFFFFF` | secondary text, placeholders (white — no line of type is grey) |
| Muted light | `#FFFFFF` | secondary body text, field labels (the same white) |
| White | `#FFFFFF` | main text (default text colour) |
| Red | `#F27B74` | errors, closed status |
| Green | `#6ED19E` | open status, success |
| Product tile | `#F4F4F4` | light frame behind product photos |

In `src/styles.css` those are the tokens, one per value:

| Token | Value | Used for |
| --- | --- | --- |
| `--black` | `#000000` | the page. Not "very dark grey" — black |
| `--panel` / `--card` | `#000000` | panels, cards, fields: the page black, separated by the hairline and nothing else |
| `--card-raised` | `#000000` | image placeholders, avatars, skeletons — a raised tile is the page black; a hover keeps it black and brightens its hairline |
| `--line` | `rgba(255, 255, 255, 0.10)` | **the** hairline: the app's cart edge, and the only decorative border colour in the file — fields, dividers, cards (the salon card included), badges, selected tiles, focus and hover states. "make every decorative border match the My Naai app's cart hairline." It is a 1px line, never a fill |
| `--gold` | **`#f1b96c`** | the one accent: the primary button, active tab, eyebrow, prices |
| `--gold-soft` | `#f8cd94` | hover of a gold thing |
| `--gold-wash` | `rgba(241, 185, 108, 0.12)` | not painted anywhere — gold at 12% over black is brown |
| `--muted` / `--muted-light` | `#ffffff` / `#ffffff` | secondary type — white, because "remove all grey" does not stop at surfaces |
| `--white` | `#ffffff` | type |
| `--red` / `--green` | `#f27b74` / `#6ed19e` | a form error and a success dot ("Open now") — **never a surface**; an informational row is the black under the app hairline |
| `--product-tile` | `#f4f4f4` | the light frame behind a product photo — the one light surface, and it is a photo's frame, not a panel |

### Perfectly black

"Add perfectly black everywhere. install button, login page active, Home pages —
look top greyies or mehandi color, make it better. Client want perfectly black."
Gold laid over black at low opacity is a **brown** — 9% behind a header, 12% in
a chip, 22% on an install button — and that brown is what reads as grey or
mehandi against `#000`. So:

- **No radial-gradient anywhere in the file.** The bloom at the top of
  `.app-shell` / `.guest-shell` and the auth pages, the gold arc rings on the
  home hero, and the old inner-top-light on cards are all gone. A page shell is
  exactly `background: var(--black)`, painted once.
- **No gold fill on any surface.** Hover, active, selected and pressed states
  stay black and say so with a hairline ring (`box-shadow: inset 0 0 0 1px
  var(--line)`) plus gold type. That covers the install (`Add to Home Screen`)
  button, the login role pills, the booking tabs, the gender toggle, the home
  action tiles, the Details action on a booking request.
- **Gold is ink and line only:** type, icons, 1px hairlines, and the flat solid
  fill of a primary button (`--gold` with `--black` words).
- **The six exceptions**, and they are shapes rather than surfaces: `::selection`,
  the scrollbar thumb and its hover, a carousel dot (both dot sets), the
  trust-row bullet, and the `.skeleton` shimmer.

`src/styles.pureBlack.test.js` enforces all four.

Alpha values are those colours thinned, never new colours. There is exactly
**one white alpha in the file** — `--line`, white at 10% — and it is a 1px edge,
never a surface and never an ink: the client asked for the app's cart hairline
everywhere. A white laid over black as a *fill* is still grey and still banned.
`--yellow` and the shop's emerald are gone; a warning is gold, a status is
green.

**One hairline, and it is the app's cart edge.** "Make every decorative border
match the My Naai app's cart hairline." So there is one edge colour and one
only: `--line` = `rgba(255, 255, 255, 0.10)`, the line the app draws round a
cart row. It replaced four earlier edges in a single sweep —

- the gold `--line` (`rgba(241, 185, 108, .18)`) and its brighter sibling
  `--line-strong` (`.38`), both **deleted** rather than aliased so nothing can
  drift back to a gold tint;
- `--line-app`, the white-at-18% salon-card edge, also **deleted** — the salon
  card now wears the same hairline as everything else;
- every literal: gold at six alphas, `var(--gold)` outlines on selected and
  focused controls (fields, the open select, the required marker, date tiles,
  barber / payment / role / tab pills, active cards), white washes at 4–18%,
  and the black rings on badges (`#000`, `var(--card)`, `var(--card-raised)`).

`box-shadow: … 0 0 0 1px/2px <colour>` rings are borders too, and they were
converted with the rest. **Two exceptions, and they are status, not
decoration:** red (`rgba(242, 123, 116, …)`, `--red`) for cancelled, unpaid,
expired, a booked slot and an error; green (`rgba(110, 209, 158, …)`,
`--green`) for confirmed. `border: transparent` is untouched. Radius, width,
size and type never moved — only the colour.

`src/styles.hairline.test.js` enforces it: the token is white at 10%, no border
in the file carries any other colour except the two status hues, the selected
and focused controls draw `var(--line)`, and the shapes the flow tests pin are
unchanged. `src/styles.palette.test.js` and `src/styles.noGrey.test.js` now
know that `--line` is the single permitted white alpha and that `--line-strong`
/ `--line-app` no longer exist.

Four rules:

1. **One gold.** No second accent, no orange, no "gold" sampled from a
   screenshot. Tints of `#f1b96c` are the only variation allowed.
2. **Type is white.** Every line of it — body copy, labels, timestamps,
   placeholders, the "secondary" steps included. "Remove all grey colour or
   other greyish shade" was asked of the whole page, and grey type was the last
   grey left in it. What separates a helper line from the point is size and
   weight, not a paler ink. The salon's name on its own details
   page sits one notch under the page-title step (18px on a phone, 22px from
   640px up): "slightly decrease the salon name in Salon details page".
3. **Black everywhere, never grey.** "Use Black Color everywhere, not grey —
   every page, every card" and then "make completely black like the app". Every
   panel, card, field, chip, badge, hover and pressed state is the page black
   (`#000000`) — there is no raised black either, because a shade of black is a
   grey — separated by the app's one hairline: never a grey fill, never a white
   wash laid over the black, never a second edge colour. A hover keeps the black
   and adds its hairline (`inset 0 0 0 1px var(--line)`); an indicator that has to
   be seen (a carousel dot, a sheet grip, a switch track, a scrollbar thumb) is
   gold; a loader shimmers in gold. The one light surface is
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
| Medium | `--weight-medium` | **500** | the name of a thing (product, salon, service, specialist), **the value in a label/value row** (an address, a phone number, a count, opening hours, a plan date), a field label, the value inside an input, a secondary action such as *Explore Salon* or *each* |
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
| `.btn-primary` | `var(--gold)` (flat) | hairline (`--line`) | `var(--black)` |
| `.btn-secondary` | transparent | hairline (`--line`) | white |
| `.btn-success` / `.btn-danger` | transparent | green / red | same colour |
| `.btn:disabled`, a closed salon's CTA | transparent | hairline (`--line`) | gold |

No gradient and no gloss on the gold: "flat fill #F1B96C with text #000000,
remove the gradient" is the client's instruction, and the salon card's Explore
Salon, the shop's ADD and every `.btn-primary` follow it. Hover moves the fill to
`--gold-soft`; it never re-introduces a gradient.

Everything that is not the primary action keeps the outline — including a
disabled or closed action, which must read as "not now" rather than as a filled
slab. A shared screenshot of the app is the reason: the app's screens each have
exactly one gold block on them.

### A button is as wide as its words

"Buttons should not be large, make it according to words. It should not be
large. Check all buttons in profile sections too." The base pill is therefore
`min-height: 42px` with `8px 16px` of padding and **no width of its own**: it is
an `inline-flex` box, so the label plus that padding *is* the measurement. The
rules that used to stretch a control now leave it alone:

* no `.btn` anywhere is `width: 100%` or `flex: 1` — not the login / registration
  submit, not the shop's Place order or Cancel, not the sticky Continue / Pay
  bars, not the editor's Cancel + Save, not the modal form actions (Cancel / Save
  now hug their labels at the right edge of the sheet), not the customer
  Profile's Logout, not the permission sheets' primary;
* an action that needs to own its line owns the *line*, not the width: the
  container sets `flex-direction: column; align-items: flex-start` (or
  `justify-items: start` in a grid) and the pill stays word-sized;
* `44px` is the tallest a phone target gets; a `52px` slab is a mistake.
  `styles.buttonFit.test.js`, `styles.profileEditorFooter.test.js`,
  `styles.subscriptionMobile.test.js` and `styles.flowActions.test.js` pin it.

### The action at the foot of a flow

"Continue button, Confirm Booking Button, Select service continue button, make
all Same and also decrease the width of button." They were three different
controls — 11px type on a 42px pill in the sticky bars, 14px on a 44px pill in
the review dialog, and a 100%-wide block on the shop checkout. One rule now draws
all of them (`.sticky-continue .btn`, `.schedule-total .btn` — which the review
screen's own bar reuses — and `.shop-proceed-button`):

* **14px SemiBold on a 44px pill**, radius 999, flat gold with black words.
* **Exactly as wide as its label**, with a 22px pad either side and no floor:
  the old 208px minimum turned a short label like "Book salon" into a slab. It
  is never `width: 100%` — that is what made the same action look like a
  different control on each screen.
* **Beside the copy, at the right end of one row** — `margin-left: auto`, not
  the shared `margin-inline: auto` that parked the booking bars' pills in the
  middle of the empty space next to their label.
* **One row, always: `flex-wrap: nowrap` on the bar and `flex: 1 1 0` on the
  copy.** This is the second half of the same report. The bars were
  `flex-wrap: wrap`, and a wrapped flex line is broken on the items' *base*
  sizes — so "Pick services, a specialist and a time slot" (an `auto` basis)
  pushed "Book salon" and "Choose a time" onto a second line before anything
  shrank, while "Review & confirm" stayed beside its short copy and looked
  right. With a zero basis the copy takes only what the pill leaves, so it is
  the words that wrap, never the row. The booking bars used to turn into a
  column at 640px and again at 380px as well; that is gone, and narrowing only
  tightens the bar's padding (`padding: 10px 9px`, a 16px button pad at 380px).
  `styles.flowActions.test.js` and `styles.mobileChrome.test.js` fail if a block
  stacks them or a wrap comes back.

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
* No `width: 100%` and no `flex: 1` on a button: it is as wide as its words. If
  an action must sit alone on a line, align its container — never stretch the
  pill.

## 6. The phone view is the mobile app

The client's two app screenshots (`theme-reference.jpeg`, `theme-reference-profile.jpeg`)
are the reference for what a **phone** shows. From 640px up nothing changed —
that is still the website. Below 640px the customer side is the app:

| App screen | Where it lives |
| --- | --- |
| Monogram + "My Naai" + "Look Good · Feel Great", **Install**, bell | the phone top bar (`.mobile-shell-bar`), so it is there on every tab. The install pill (`.mobile-bar-install`) is the website header's `Install app` control one step smaller: "we want old our Home page, Install button in header" — it used to be reachable only inside the menu. The menu keeps its own entry. It is **centred on the bar's own line and the same 40px as the bell and the hamburger beside it** (36px at or below 380px, where the pair shrinks): it used to inherit the login form's `align-self: flex-start` and 14px bottom margin and sat 4px high — "install button in top header is not properly align vertically" |
| Male / Female pill **beside the search box**, one 46px line | `.home-search-row` (reordered, `.gender-toggle`). "Male and female filter not in header, place where it was": the pill is not a header control and must not move back into the bar |
| Promo card with dots | the admin's campaign (`.ad-carousel`) when one is live, otherwise the built-in `.home-app-hero` |
| Four category tiles | `.home-app-tiles` — Salon Booking, Grooming (Male), Beauty Care (Female), MyNaai Shop |
| "Top Rated Salons" + View All | `.home-app-section-head`; the list is sorted by rating and capped at four cards (`.salon-grid.is-preview`) until View All |
| Salon card: photo left, rating, name, location, Explore Salon | `.salon-card` becomes a two-column grid; the open/closed badge and the distance chip stay on the salon's own page; the CTA is a 34px pill as wide as its words, **starting at the location pin's left edge** — the card's own content edge, so the address line and the button share one margin |
| Profile: name, phone, Edit Profile, menu rows, Logout | `.customer-profile-card`, `.account-card`, `.customer-logout` |
| Bottom bar: circular icon + label | `.mobile-nav` (Home, Bookings, Shop, Profile — the app's order). Flat colour, exactly the app's: the tab you are on is `--gold` `#f1b96c` for **both** the glyph and the label, the other three are `--white`; no glow behind the active glyph, no lift, no grey — "check color of Bottom navigation icon and tab color. is exactly Same like app" |

Rules of thumb for anything new on a phone:

* Put the phone-only markup **inside** the `@media (max-width: 639px)` block in
  `styles.css` (or hide it there and show it on desktop). The app pieces
  (`.home-app-*`) are declared `display: none` once, outside every breakpoint,
  so a laptop never sees them.
* The tab wording is the app's wording: **Home** (not "Discover") and
  **Profile** (not "Account").
* One filled control per screen: the primary action (Explore Salon, Edit
  Profile) is the flat gold block with black words; Logout, View All and
  everything else are outlined, `var(--line)` for the rest. **Every one of them
  hugs its label** — the Profile tab's Logout is a small centred pill, not a
  full-width bar, and so are the editor's Cancel + Save.
* **Colour parity with the app — four text steps, not one white.** "In Salon
  card, Font Color of address is different in app and we implement different in
  web. Same for TopHeader subheading 'Look Good feel great', QuickAccess tab
  font color. Home page all section In app font color, button color should be
  match. Same in product Tab, search filter, product card." → "we don't have to
  make all white … #9AA1A3" → "Fix same font and border color issue in Salon
  details, Product details, Booking flow all screen. Booking Tabs, Queue, we
  need same like app. we have lighter grey in app but in web we use all white,
  thats the main issue." → the app notes: "body copy goes to the lighter grey,
  captions and labels to the darker one."
  So the app paints **four** text values, and every customer screen uses them:

  | token | value | what it paints |
  | --- | --- | --- |
  | `--white` | `#ffffff` | the reading line: a name, a heading, a price, the value you act on, the tab you are on |
  | `--muted-light` | `#c6cbcc` | **body copy**: a sentence, a value in a label/value pair (`.booking-fact dd`), a tag (`.shop-detail-tag`), a seller line, a product description, the quick-action labels, the distance chip |
  | `--muted` / `--dim` | `#9aa1a3` | **captions and labels**: a `dt`, a sub-label under a value (`.detail-info-copy small`), an address (card and salon page), the tagline, an inactive booking tab, the queue's "when", a placeholder, a struck MRP |
  | `--gold` | `#f1b96c` | every icon (bell, the four quick actions, the pins, the chevrons, the active tab), the accent words "Your Choice" / "Explore now", prices, the filled CTA |

  `--dim` is the same value as `--muted` under the name the app guide uses, so a
  rule can say which of the two it means. Both greys are **type only** — no
  surface, edge or shadow paints them, and the switch knob is white. Borders on
  those screens are the one 1px `--line` hairline; red and green stay for
  status. Guarded by `src/styles.appColors.test.js` (screen by screen, tokens
  resolved to values), `src/styles.noGrey.test.js` (the greys may not leave
  `color:`) and `src/styles.palette.test.js` (the token list).
* In the **customer's Edit Profile sheet** the pair is split across the footer
  — Cancel on the left edge, Save on the right (`.modal-form-actions`,
  `space-between`): "Edit Profile, customer side button alignment need one in
  left one in right." The buttons keep their own width; the row is spread, not
  stretched, and a one-button sheet keeps the plain right-aligned footer.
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

## 6a. Tablet, laptop and wide

"Make website responsive for app website, specially tablet and laptop — fit
proper according to device, font and other things properly according to
devices."

The phone rules above stay the source of truth; the device pass changes **what
the device gives you**, not the screens. Four sizes, each doing one job:

| Tier | What changes |
| --- | --- |
| phone, ≤639px | the mobile app — unchanged by this pass |
| tablet, 640–1023px | held close, so the **type ladder does not move**: cards take more padding (`.booking-card` 19px, the queue/history/lead cards 17/18px, `.detail-overview` 26px) and the subscription screen's 670px column centres instead of leaving its gap on one side |
| laptop, ≥1024px | arm's length and a sidebar on the screen: the ladder steps up once (`--text-micro/fine/small/body` = 12/13/14/16), headings take their own step, and every screen that reads as a column sits on **one centred rail of 900px** |
| wide, ≥1440px | the rail widens to 980px and the ladder takes its last step (13/14/15/17) |

**The rail.** `.bookings-screen`, `.history-screen`, `.notifications-screen`,
`.account-screen`, `.salon-account-screen`, `.salon-queue-screen`,
`.subscription-screen`, `.shop-orders-screen`, `.shop-cart-screen`,
`.services-screen`, `.schedule-screen` and their siblings are capped at 900px
(980px wide) and centred by `.screen`'s own `margin: 0 auto`, so the page header,
the cards and the actions share one column. The 670/800/850px caps *inside* them
are released (`max-width: none`) — inside a rail they only re-created the
left-hugging column the rail exists to remove.

**Two leftovers it also fixed:**

* `.workspace-content` reserved 100px at the foot of every screen for the phone's
  bottom nav, which is not drawn from 1024px up — laptops ended every page in a
  band of empty black. The bottom padding is now `max(36px, var(--safe-bottom))`
  there.
* `.page-header-leading h1` *shrank* to 25px at 1024px (a `clamp(25px, 1.9vw,
  30px)` under a 30px tablet rule). It is `clamp(28px, 2.1vw, 34px)` on a laptop
  and `clamp(30px, 2vw, 36px)` on a wide screen, and `.section-heading h2` steps
  22px → 24px with it.

**The promo strip shows the whole creative from 640px up.** The ads are 3:2
landscape (6240×4160 and 1500×1000), so a full-width strip on a 1440px laptop is
~4.5:1 — `object-fit: cover` there scaled the artwork about three times and cut
"Salon Booking &" off the top of the card and the gold call to action off the
bottom ("images not showing correctly, it properly fit in mobile device, but
laptop devices not look good"). The strip is `contain` at every width and, from
640px, capped to `min(760px, var(--ad-max-height) × var(--ad-ratio))`: the frame
*is* the artwork's shape, so a laptop shows the same complete creative a phone
does, just larger — a 760 × 507 card that shares the 760px cap (and the left
edge) of the search field beneath it, with page black around it instead of
blurred panels. Phones are untouched; their screen is narrower than the cap.
`src/styles.adCarousel.test.js` (4) fails if `cover` comes back, if the cap
loses its 640px home, or if the laptop budget stops being the last word on
`--ad-max-height`.

**From 1024px the hero is two columns.** The banner can only be 760px wide at
its height budget, which left a third of a 1360px hero as bare black to its
right ("add the blank space in right that are not looking good"). With a live
campaign (`.home-hero-band.has-ads`) the band is a grid: the banner in the left
column, the greeting and the search control — field plus the Male/Female pill,
still on one line — in the right one, and the copy centred against the banner by
a `1fr` row above and below the search. With no campaign the banner is not
rendered at all and the band is the plain stack; phones and tablets keep that
stack. `src/styles.homeHero.test.js` (4) pins the columns, the row placement and
that the grid never appears outside a 1024px block.

A button is the one label that does **not** step: `.btn` is 14px SemiBold at
320px and at 1920px, because "the font is different" was a client complaint.
`styles.buttonParity.test.js` still fails if any block re-types it.

`src/styles.deviceFit.test.js` (6) pins all of the above: the clearance, the
rail list and its two widths, the released caps, the ladder per tier, the heading
steps, the third column on the service picker, and that nothing from the pass
appears inside a phone block.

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
lock: **no `rgba(255, 255, 255, …)` anywhere** in the stylesheet or the
components, no surface, edge, shadow or line of type painted with a colour
outside the palette, no hex grey (`#0a0a0a`, `#9aa1a3`, `#c6cbcc`) accepted by
`src/styles.palette.test.js`, and the two muted tokens pinned to white.

## 8. Applying the same theme to the admin panel

The admin panel is a separate repository (`my-naai-frontend`, delivered as
`patches/admin-panel-*.patch`). It already lost its page subtitles in
`admin-panel-8`. Its palette, fonts and button treatment are its own until the
same tokens are ported there — this document covers the customer and salon app
in this repository.
