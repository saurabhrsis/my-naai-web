import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// Two reported breakages, both from the interface growing underneath controls
// that were written against an older set of numbers.
//
//  1. "when Salon name is larger then book button getting half hide" — the
//     phone card is a fixed-height box, so once the open/closed + distance row
//     moved onto the card the content no longer fitted and the footer, pinned
//     with `margin-top: auto`, was clipped in half.
//  2. "because of new navigation bottom some button are collapsing" — the
//     floating nav got taller when its tabs gained icon circles, but every
//     sticky booking bar still sat at the old 8px-from-the-edge offset, i.e.
//     underneath it.
//
// Both are structural, so they are pinned structurally: the card's children are
// declared un-squeezable, and the bottom clearance comes from one token that is
// measured from the nav itself.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const body = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};
const root = css.slice(css.indexOf(':root'), css.indexOf(':root') + 2600);
// The card's phone rules live in the app-feed block; later 639px blocks only
// touch other screens, so slice from the one that introduces the 146px card.
const phone = css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.home-app-tiles { display: grid')));
const bottomPinned = css.slice(css.search(/@media \(max-width: 1023px\) \{\s*\.app-shell:not/));
const rule = selector => {
  const match = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[1] : '';
};

describe('a long salon name can never hide the card buttons', () => {
  it('keeps the heading, the metadata row and the footer at full height', () => {
    // `flex: none` is what stops a two-line name from eating into the button's
    // 32px: only the address is allowed to give way.
    expect(body('.salon-card-heading')).toContain('flex: none');
    expect(body('.salon-card-meta')).toContain('flex: none');
    expect(body('.salon-card-footer')).toContain('flex: none');
    expect(rule('.salon-address')).toContain('flex: 0 1 auto');
  });

  it('is exactly as tall as the rows it prints, with no leftover band', () => {
    // 10px padding top and bottom + the name (one or two lines) + a 20px pill
    // row + a 15px address line + the 34px footer + three 4px gaps ≈ 119–137px,
    // and the card is that sum — no fixed box for spare height to collect in.
    // Twice now a one-line name has pushed its unused height somewhere (under
    // the name, then above the Book button); the row now takes the card's own
    // height, so there is nowhere for it to go.
    const card = /\.salon-card \{[^}]*\}/.exec(phone);
    expect(card).not.toBeNull();
    expect(card[0]).not.toContain('min-height');
    expect(card[0]).not.toMatch(/[^-]height:/);
    // One card per row on a phone, so a row no longer takes the height of the
    // tallest card in the list.
    expect(phone).toMatch(/\.salon-grid \{[^}]*grid-auto-rows: auto/);
    // The card's action is the same 34px filled pill a laptop draws, and no
    // breakpoint re-stretches it: "buttons should not be large, make it according
    // to words" — the phone rule keeps it hugging its label.
    expect(css).toMatch(/\.card-book-button \{[^}]*min-height: 34px/);
    expect(phone).toMatch(/\.card-book-button \{ width: auto/);
    expect(css).not.toMatch(/\.card-book-button \{[^}]*width: 100%/);
    expect(phone).toMatch(/\.salon-card-footer \{ flex: none; margin-top: auto; \}/);
  });

  it('lets the name wrap to two lines but never to three', () => {
    const title = /\.salon-card h3 \{[^}]*\}/.exec(phone);
    expect(title[0]).toContain('-webkit-line-clamp: 2');
    // The height follows the name that was printed: a one-line name gets one
    // line, not a reserved second one (that reservation was the empty band the
    // client saw between "Urban Cut" and its Open now / km pills).
    expect(title[0]).not.toContain('min-height');
    expect(title[0]).toContain('word-break: break-word');
  });

  it('prints Explore Salon as the same filled gold pill on every device', () => {
    // One shared rule — colour, radius and type — and a phone-only width.
    const cta = /\.card-book-button \{([^}]*)\}/.exec(css)[1];
    expect(cta).toContain('min-height: 34px');
    // Flat gold fill, black words — no gradient.
    expect(cta).toContain('background: var(--gold)');
    expect(cta).not.toContain('gradient');
    expect(cta).toContain('color: var(--black)');
    expect(cta).toContain('border-radius: 999px');
    // Explore Salon carries the app's 12 Medium label.
    expect(cta).toContain('font-size: 12px');
    expect(cta).toContain('font-weight: var(--weight-medium)');
    // No breakpoint may repaint it differently: the old ≤520px override turned
    // it into a 9px-radius 10.5px box.
    expect(css).not.toMatch(/\.card-book-button \{[^}]*border-radius: 9px/);
  });
});

describe('bottom-pinned controls clear the floating nav', () => {
  it('derives the clearance from the bar itself', () => {
    // 72px is the fallback drawn from the bar's own content (icon circle 35 +
    // gap + label + padding); the shell then REPLACES it with the measured
    // height, so a phone that renders larger type still gets a correct gap.
    expect(root).toContain('--nav-height: 72px');
    expect(root).toContain('--nav-clear: calc(var(--nav-height) + max(9px, var(--safe-bottom)) + 12px)');
    const app = readFileSync(`${process.cwd()}/src/App.jsx`, 'utf8');
    expect(app).toContain("root.style.setProperty('--nav-height'");
    expect(app).toContain('new ResizeObserver(report)');
  });

  it('pads the scrolling page and the scroll-padding by the clearance', () => {
    expect(body('.workspace-content')).toContain('max(calc(100px + var(--safe-bottom)), calc(var(--nav-clear) + 8px))');
    expect(body('html')).toContain('scroll-padding-bottom: calc(var(--nav-clear) + 8px)');
  });

  it('pads the guest shell\'s own scroll box the same way', () => {
    expect(css).toMatch(/\.guest-content \{ padding-bottom: max\(calc\(96px \+ var\(--safe-bottom\)\), calc\(var\(--nav-clear\) \+ 8px\)\); \}/);
  });

  it('lifts a sticky action above the bar, but only where the bar is drawn', () => {
    expect(bottomPinned).not.toBe('');
    for (const selector of ['.sticky-continue', '.schedule-total', '.service-editor-actions', '.editor-actions']) {
      expect(bottomPinned).toContain(selector);
    }
    // `utility-shell` = the screens the shell draws without the bar (services,
    // schedule, editors). Lifting them there would leave the bar floating in
    // the middle of the screen.
    expect(bottomPinned).toMatch(/\.app-shell:not\(\.utility-shell\) \.editor-actions \{ bottom: var\(--nav-clear\); \}/);
    // The shop cart is a primary route, so its bar always rides above the nav.
    expect(bottomPinned).toMatch(/\.shop-cart-footer,[\s\S]*?bottom: calc\(var\(--nav-height\) \+ max\(9px, var\(--safe-bottom\)\) \+ 6px\)/);
  });

  it('applies the clearance only where the bar exists', () => {
    // The rules live inside the same ≤1023px block that the nav is shown in…
    expect(bottomPinned.startsWith('@media (max-width: 1023px)')).toBe(true);
    // …and the desktop layout has a sidebar and no bottom bar.
    expect(css).toMatch(/@media \(min-width: 1024px\) \{[\s\S]*?\.mobile-nav \{ display: none; \}/);
  });
});

describe('the booking checkout action stays one line', () => {
  it('gives the review screen the schedule bar, one word-sized pill', () => {
    // The review is a screen now, not a dialog with a Back/action footer: its
    // bar is `.schedule-total` itself — the figure left, the pill right — so it
    // inherits that bar's 44px height with no `nowrap` on the label.
    expect(body('.booking-review-bar')).toContain('margin-top: 22px');
    // The bar it borrows: the shared sticky row (figure left, pill right).
    expect(css).toMatch(/\.sticky-continue,\s*\.schedule-total \{[^}]*display: flex/);
    expect(css).toMatch(/\.sticky-continue \.btn,\s*\.schedule-total \.btn \{[^}]*min-height: 42px/);
    // No `nowrap` on that pill: a long label wraps inside it rather than running
    // past its edge (see styles.buttonFit.test.js).
    const pill = /\.sticky-continue \.btn,\s*\.schedule-total \.btn \{([^}]*)\}/.exec(css);
    expect(pill).toBeTruthy();
    expect(pill[1]).not.toContain('nowrap');
    // The dialog's two-button footer is gone with the dialog.
    expect(css).not.toContain('.booking-review-actions');
  });

  it('keeps the sticky booking bars in one row on the narrowest phone', () => {
    // The bars used to turn into a column at 380px, which left the pill centred
    // under its label instead of beside it. They now keep their row everywhere
    // and only tighten their own padding on the smallest screens.
    const narrow = /@media \(max-width: 380px\) \{[\s\S]*?(?=\n\})/.exec(bottomPinned.slice(bottomPinned.indexOf('@media (max-width: 380px)')));
    expect(narrow).not.toBeNull();
    expect(narrow[0]).toContain('.sticky-continue');
    expect(narrow[0]).not.toContain('flex-direction: column');
    expect(narrow[0]).toContain('padding: 10px 9px');
    // …and no other block stacks them either.
    for (const block of [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, declarations]) => ({ selectors, declarations }))) {
      if (!['.sticky-continue', '.schedule-total'].some(one => block.selectors.split(',').some(selector => selector.trim() === one))) continue;
      expect(block.declarations, block.selectors.trim()).not.toContain('flex-direction: column');
    }
  });
});

// "Some tab names are showing half because of font size."
//
// Two different things were showing half: a nav label that outgrew its quarter
// of the bar, and the last filter chip on a row that scrolled sideways. Neither
// is a place where a label may be clipped — a tab you cannot read is a feature
// you cannot find — so the bar ellipses instead of spilling, the chip row wraps
// instead of scrolling, and the two-way switch grows with its label.
// "install button in top header is not properly align vertically. make properly
// align according to beside icons and heading." The pill wore the login page's
// `.install-login-button` rule — `align-self: flex-start` and a 14px bottom
// margin — so it sat high in a row whose other two children are centred circles.
describe('the install pill sits on the bar\u2019s own line', () => {
  it('is centred and the same height as the bell and the hamburger', () => {
    const pill = body('.mobile-bar-install');
    expect(pill).toContain('align-self: center');
    expect(pill).toContain('margin: 0');
    expect(pill).toContain('height: 40px');
    // The pair beside it is 40px at every width above the narrow-phone break.
    expect(body('.mobile-menu-button')).toContain('height: 40px');
    expect(css).toMatch(/\.mobile-shell-bar \.notification-button \{[^}]*height: 40px/);
    // …and both shrink together below 380px instead of only the pair.
    expect(css).toMatch(/@media \(max-width: 380px\) \{\s*\.mobile-bar-install \{ height: 36px;/);
  });

  it('keeps the login page rule that it was inheriting from', () => {
    // The margin/alignment belong to the login form, not to the header pill…
    expect(body('.install-login-button')).toContain('align-self: flex-start');
    // …so both headers opt out of it: the app's top bar and the site header.
    expect(css).toMatch(/\.site-navbar-actions \.install-auth-button,\s*\.mobile-shell-actions \.mobile-bar-install \{ align-self: center; margin: 0; \}/);
  });
});

describe('tab names are whole at every width', () => {
  it('never cuts a bottom-bar label in half, and never clips the icon', () => {
    const button = body('.mobile-nav button');
    // The label is the only thing allowed to give way.
    expect(button).toContain('min-width: 0');
    expect(body('.mobile-nav button > span')).toContain('text-overflow: ellipsis');
    // …but the ellipsis clip is horizontal only. Its 12px line box is shorter
    // than an 11px Poppins line, so the clip also ate the descender under
    // "Login" — the padding gives that 2px back and the negative margin keeps
    // the bar's own height exactly where it was.
    expect(body('.mobile-nav button > span')).toContain('padding-bottom: 2px');
    expect(body('.mobile-nav button > span')).toContain('margin-bottom: -2px');
    expect(body('.mobile-nav button > svg:first-child')).toContain('flex: none');
    // A plain icon, Instagram-style: no grey circle behind it, no clipping.
    const icon = body('.mobile-nav button > svg:first-child');
    expect(icon).not.toContain('background');
    expect(icon).not.toContain('border-radius');
    // The bar's own padding keeps every tab clear of its 20px corner radius.
    // The bar is the app's: 64px tall, 8px of padding inside it.
    expect(body('.mobile-nav')).toContain('height: 64px');
    expect(body('.mobile-nav')).toContain('padding: 8px 9px');
    // …and never wider than the salon card (the 15px gutter): it is a step
    // narrower on purpose — "decrease the width of the navigation bar".
    expect(body('.mobile-nav')).toContain('left: max(32px, var(--safe-left))');
    expect(body('.mobile-nav')).toContain('right: max(32px, var(--safe-right))');

    // The card's gutter moves with the band above 640px, and the bar moves
    // with it: a bar that keeps the viewport's gutter ends up wider than every
    // card under it.
    expect(css).toContain('@media (min-width: 640px) and (max-width: 759px) {\n  .mobile-nav { left: max(44px, var(--safe-left)); right: max(44px, var(--safe-right)); }');
  });

  it('wraps the filter chips instead of scrolling the last one off the edge', () => {
    const tabs = body('.booking-tabs');
    expect(tabs).toContain('flex-wrap: wrap');
    expect(tabs).not.toContain('overflow-x: auto');
  });

  it('lets the two-way switch grow with a wrapped label', () => {
    const button = body('.booking-mode-switch button');
    expect(button).toContain('white-space: normal');
    expect(button).toContain('line-height: 1.3');
    expect(button).not.toMatch(/(?:^|;\s*)height:\s*\d+px/);
    expect(Number(/min-height:\s*(\d+)px/.exec(button)[1])).toBeGreaterThanOrEqual(42);
  });

  // "Align Booking Request / My Booking to the new combination — the premium
  // circular-border button." Two equal pills on the page's own surface, not a
  // boxed segmented control.
  it('draws the two booking tabs as equal circular-border pills', () => {
    const button = body('.booking-mode-switch button');
    expect(button).toContain('border: 1px solid var(--line)');
    expect(button).toContain('border-radius: 999px');
    expect(button).toContain('flex: 1 1 0');
    expect(button).toContain('min-height: 44px');
    // The open one is outlined in gold, not filled as a slab.
    const active = body('.booking-mode-switch button.active');
    expect(active).toContain('color: var(--gold)');
    // Black, not a gold wash: the chosen tab is told apart by its gold type,
    // and its edge is the app's one hairline like every other border.
    expect(active).toContain('background: var(--black)');
    expect(active).not.toContain('gold-wash');
    expect(active).toContain('border-color: var(--line)');
    expect(active).not.toContain('background: var(--gold);');
    // No panel around them any more.
    const switchBox = body('.booking-mode-switch');
    expect(switchBox).toContain('border: 0');
    expect(switchBox).toContain('background: transparent');
  });

  it('keeps the small print legible on a large screen, and inside the bar on a small one', () => {
    // The type-scale block that carries the small-print steps (the device-fit
    // block at the end of the file is a later 1024px section).
    const scaleAt = css.indexOf('.salon-status, .salon-distance { min-height: 24px;');
    const desktopSource = css.slice(css.lastIndexOf('@media (min-width: 1024px)', scaleAt));
    expect(desktopSource).toContain('.salon-status, .salon-distance { min-height: 24px;');
    expect(desktopSource).toContain('.booking-tabs button { min-height: 36px;');
    expect(css).toContain('.mobile-nav { padding: 8px 6px; height: 64px; left: max(32px, var(--safe-left));');
    // …and the Male/Female filter stays beside the search box even here, at the
    // same height as the field.
    expect(css).toContain('.home-search-row .gender-toggle { padding: 3px; }');
  });
});

// "Font size and weight should be managed properly, according to mobile and
// large screen." One scale, four steps, two weights — and the steps that are
// only readable in the hand are raised once for laptops instead of restyled
// rule by rule.
describe('the type scale', () => {
  it('names four steps in the theme block', () => {
    // The app's ladder (globalFont.js): 11 / 12 / 14 / 16 / 20 / 24.
    expect(root).toContain('--text-micro: 11px');
    expect(root).toContain('--text-fine: 12px');
    expect(root).toContain('--text-small: 12px');
    expect(root).toContain('--text-body: 14px');
  });

  it('raises the same four names on a large screen, and again on a wide one', () => {
    // Laptop: one notch up from the phone's 11/12/12/14.
    const laptopSource = css.slice(css.lastIndexOf('@media (min-width: 1024px)'));
    expect(laptopSource).toContain(':root { --text-micro: 12px; --text-fine: 13px; --text-small: 14px; --text-body: 16px; }');
    // Wide: the last step, so a 1920px monitor is not reading 12px fine print.
    const wideSource = css.slice(css.lastIndexOf('@media (min-width: 1440px)'));
    expect(wideSource).toContain(':root { --text-micro: 13px; --text-fine: 14px; --text-small: 15px; --text-body: 17px; }');
  });

  it('uses the steps, and one weight apart for the selected tab', () => {
    expect(body('.mobile-nav button')).toContain('font-size: var(--text-micro)');
    // The app keeps a tab label Regular in both states — the gold is what says
    // which tab you are on, not a second weight.
    expect(body('.mobile-nav button')).toContain('font-weight: var(--weight-body)');
    expect(body('.mobile-nav button.active')).toContain('font-weight: var(--weight-body)');
    expect(body('.mobile-nav button.active')).toContain('color: var(--gold)');
    expect(body('.booking-tabs button')).toContain('font-size: var(--text-fine)');
    expect(body('.booking-tabs button.active')).toContain('font-weight: 600');
    expect(body('.booking-mode-switch button')).toContain('font-size: var(--text-small)');
  });
});

// "The heading (tab names) Booking requests, Customer queue in top are not
// showing fully in mobile device."
//
// The page title was set at the desktop 25px with `nowrap` + ellipsis, so beside
// a header action on a 360px screen it ended in "Booking requ…". A heading is
// read, never truncated: it steps down with the viewport and may take two lines.
describe('page titles on a phone', () => {
  const mobileHeadings = () => css.slice(css.lastIndexOf('@media (max-width: 639px)'));

  it('steps the title down and lets it use two lines', () => {
    const block = mobileHeadings();
    const title = /\.page-header-leading h1 \{([^}]*)\}/.exec(block);
    expect(title).not.toBeNull();
    expect(title[1]).toContain('font-size: 20px');
    expect(title[1]).toContain('-webkit-line-clamp: 2');
    expect(title[1]).toContain('white-space: normal');
    // …and the desktop ellipsis is turned off, not merely inherited.
    expect(title[1]).toContain('text-overflow: clip');
    expect(title[1]).not.toContain('nowrap');
  });

  it('keeps the title on the app one-step heading size on a 320–360px phone', () => {
    // The app has no smaller title step: 19px would be off-ladder, and
    // the heading already wraps rather than truncating.
    const small = /@media \(max-width: 380px\) \{\s*\.page-header-leading h1 \{ font-size: 20px; \}/.exec(css);
    expect(small).not.toBeNull();
  });

  it('lets the header action keep its own width while the title wraps', () => {
    const header = /\.page-header \{([^}]*)\}/.exec(mobileHeadings());
    expect(header[1]).toContain('align-items: flex-start');
    expect(/\.page-header-action \{[^}]*flex: none/.test(mobileHeadings())).toBe(true);
  });
});

// "Salon cards are not looking properly, some showing blank or empty space, some
// full content." The photo frame was empty while the lazy loader waited (now a
// sheen that the image covers). The second cause moved twice: a one-word name
// first left its slack between the rows, then a reserved second name line put
// the slack right under the name — which is where "when salon name is in one
// line then it showing space" came from. The name owns its own height now.
// "Searchbar and gender filter make properly for mobile devices — perfectly its
// size and alignment." The two controls are one line: the field takes the
// remaining width, the male/female switch keeps its own, and both are the same
// 46px tall pill so neither sits on a different baseline.
describe('the mobile search row is one 46px line', () => {
  const phoneBlock = () => css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.home-app-tiles { display: grid')));

  it('gives the field and the gender switch the same height and radius', () => {
    const block = phoneBlock();
    const field = /\.home-search-row \.search-field \{([^}]*)\}/.exec(block)[1];
    const toggle = /\.home-search-row \.gender-toggle \{([^}]*)\}/.exec(block)[1];
    expect(field).toContain('height: 46px');
    expect(field).toContain('min-height: 46px');
    expect(field).toContain('border-radius: 999px');
    expect(field).toContain('min-width: 0');
    expect(toggle).toContain('height: 46px');
    expect(toggle).toContain('border-radius: 999px');
    // The switch never shrinks, and never wraps onto a second line.
    expect(toggle).toContain('flex: none');
    expect(block).toMatch(/\.home-search-row \{[^}]*flex-wrap: nowrap[^}]*align-items: center/);
  });

  it('centres two equal icon buttons inside the switch', () => {
    const button = /\.gender-toggle button \{([^}]*)\}/.exec(phoneBlock())[1];
    expect(button).toContain('min-width: 40px');
    // 3px padding × 2 + 2px gap + 38px button = the field's 46px.
    expect(button).toContain('min-height: 38px');
  });

  it('keeps the search icon and placeholder inside the shorter field', () => {
    const block = phoneBlock();
    expect(block).toContain('.search-field input::placeholder { overflow: hidden; font-size: 12px; text-overflow: ellipsis; }');
    expect(/\.home-search-row \.search-field \{([^}]*)\}/.exec(block)[1]).toContain('padding: 0 14px');
  });
});

describe('every salon card fills its frame the same way', () => {
  const phoneBlock = () => css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.home-app-tiles { display: grid')));

  it('sizes the name row to the name, so a short one leaves no empty band', () => {
    const block = phoneBlock();
    const title = /\.salon-card h3 \{([^}]*)\}/.exec(block);
    expect(title[1]).toContain('-webkit-line-clamp: 2');
    // Nothing reserves a second line; the pills sit one 4px gap under the name
    // whichever length it is.
    expect(title[1]).not.toContain('min-height');
    expect(block).toMatch(/\.salon-card-meta \{[^}]*margin-top: 0/);
    // One small step between each of the four rows — 6px, not the 4px the rows
    // touched at and not a gap the card has to be padded out to carry.
    expect(block).toMatch(/\.salon-card-body \{[^}]*gap: 6px/);
  });

  it('shows a loading sheen in the photo frame, under the image', () => {
    expect(css).toMatch(/\.salon-card-image-wrap::before \{[^}]*animation: salon-photo-wait/);
    expect(css).toMatch(/@keyframes salon-photo-wait/);
    // The image sits above the sheen, so a loaded photo hides it completely.
    expect(phoneBlock()).toMatch(/\.salon-card-image \{ position: relative; z-index: 1; \}/);
  });

  it('fits the search placeholder into the narrower field', () => {
    expect(phoneBlock()).toContain('.search-field input::placeholder { overflow: hidden; font-size: 12px; text-overflow: ellipsis; }');
    expect(css).toContain('.search-field input::placeholder { font-size: 12px; }');
  });
});

// The card is a fixed box, so every value the API can send is a way to break it:
// a 70-character name, a one-word name, a paragraph of address, "12.4 km", a
// closed salon. Each of those rows is bounded below — none of them may push the
// Book button out of the card.
describe('the card bounds every value it prints', () => {
  const phoneBlock = () => css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.home-app-tiles { display: grid')));

  it('wraps a name with no spaces instead of overflowing its line', () => {
    const title = /\.salon-card h3 \{([^}]*)\}/.exec(phoneBlock());
    expect(title[1]).toContain('overflow-wrap: anywhere');
    expect(title[1]).toContain('-webkit-line-clamp: 2');
  });

  it('gives the address one ellipsised line', () => {
    const address = /\.salon-address span \{([^}]*)\}/.exec(phoneBlock());
    expect(address[1]).toContain('white-space: nowrap');
    expect(address[1]).toContain('text-overflow: ellipsis');
  });

  it('caps the distance pill and ellipsises the number', () => {
    expect(body('.salon-distance')).toContain('max-width: 54%');
    const copy = body('.salon-distance-copy');
    expect(copy).toContain('overflow: hidden');
    expect(copy).toContain('text-overflow: ellipsis');
    expect(copy).toContain('white-space: nowrap');
  });

  it('draws the male/female filter as a square mark, not a word', () => {
    const button = body('.gender-toggle button');
    expect(button).toContain('min-width: 42px');
    expect(button).toContain('justify-content: center');
    expect(body('.gender-toggle button svg')).toContain('flex: none');
    // The icon must not inherit the 11px word sizing.
    expect(body('.gender-toggle button svg')).not.toContain('font-size');
  });
});
