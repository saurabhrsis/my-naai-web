import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The phone home is the mobile app's home: the same order down the screen, the
// same card shape, the same four-word bottom bar. There is no browser in CI, so
// the stylesheet itself is what is checked — the rules that do the work have to
// be there, and they have to be inside the phone breakpoint so the desktop
// reading of the page cannot drift.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

// The app-layout block is the 639px block that styles the app home — found by
// its own selectors, not by position, because later phone-only blocks (a
// sheet's grab handle, for instance) may be appended after it.
const start = (() => {
  let at = css.lastIndexOf('@media (max-width: 639px)');
  while (at !== -1) {
    if (css.slice(at).includes('.home-app-hero')) return at;
    at = css.lastIndexOf('@media (max-width: 639px)', at - 1);
  }
  return -1;
})();
const phoneBlock = () => {
  expect(start).toBeGreaterThan(-1);
  return css.slice(start);
};

describe('phone home = the app screen', () => {
  it('keeps the app-only pieces out of the desktop layout', () => {
    // Declared once, outside every breakpoint, as `display: none`…
    expect(css.slice(0, start)).toMatch(/\.home-app-hero,\s*\.home-app-tiles,\s*\.home-app-section-head,\s*\.salon-card-rating\s*\{\s*display:\s*none/);
  });

  it('drops the website greeting and starts with the controls, as the app does', () => {
    const block = phoneBlock();
    expect(block).toMatch(/\.home-hero-band > \.home-topline\s*\{\s*display:\s*none/);
    expect(block).toMatch(/\.home-hero-band > \.home-search-row\s*\{\s*order:\s*1/);
    expect(block).toMatch(/\.home-hero-band > \.home-app-tiles\s*\{\s*order:\s*3/);
    // Male/Female rides BESIDE the search box on one line — it used to take a
    // row of its own above it and push the promo card down.
    expect(block).toMatch(/\.home-search-row\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(block).toMatch(/\.home-search-row \.search-field\s*\{[^}]*flex:\s*1 1 auto/);
    expect(block).toMatch(/\.home-search-row \.gender-toggle\s*\{[^}]*order:\s*2/);
  });

  it('shows four category tiles', () => {
    expect(phoneBlock()).toMatch(/\.home-app-tiles\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
  });

  // "we don't have to make border active things. make it actionalable only and
  // UI better and same even when Ui when it take action." The four tiles are
  // actions, so the stylesheet must not carry a selected/active face for them:
  // the tap dips the tile for a moment and leaves it exactly as it was.
  it('gives the four actions one face, with no active state to light up', () => {
    const block = phoneBlock();
    expect(block).not.toContain('.home-app-tiles button.is-active');
    expect(block).not.toContain('.home-app-tiles button[aria-pressed="true"]');
    expect(css).not.toContain('.home-app-tiles button.is-active');

    const tile = /\.home-app-tiles button \{([^}]*)\}/.exec(block)[1];
    // A real tap target of a settled height, on the app's surface. The app's
    // tile is a touch shorter than the website's was once the icon lost its
    // disc (24px of line art instead of a 34px circle).
    expect(tile).toContain('min-height: 84px');
    expect(tile).toContain('border-radius: 16px');
    // A hairline, not a grey edge: the tile is the page black.
    expect(tile).toContain('border: 1px solid var(--line)');
    // The press is momentary feedback, not a state that stays.
    expect(block).toMatch(/\.home-app-tiles button:active \{[^}]*transform: scale\(\.97\)/);
    expect(block).toMatch(/\.home-app-tiles button:focus-visible \{[^}]*outline: 2px solid var\(--gold\)/);
    // Two label lines are reserved, so the four icons sit on one line whatever
    // the words are ("Grooming" is one line, "Salon Booking" two).
    const label = /\.home-app-tile-label \{([^}]*)\}/.exec(block)[1];
    expect(label).toContain('min-height: 2.5em');
    expect(label).toContain('-webkit-line-clamp: 2');
    // Every tile keeps the same icon treatment — and it is the app's: 24px of
    // white line art straight on the tile, no disc, no ring, no gold. (The
    // circle was the old "active tab" face; the app shows the four actions
    // identically, which is what the client asked for.)
    const icon = /\.home-app-tile-icon \{([^}]*)\}/.exec(block)[1];
    expect(icon).toContain('width: 24px');
    expect(icon).toContain('color: var(--white)');
    expect(icon).not.toContain('border-radius: 50%');
    expect(icon).not.toContain('border: 1px solid');
    expect(icon).not.toContain('gold-wash');
    expect(block).not.toContain('background: var(--gold);');
  });

  // "Salons near you section in home page in Mobile devices. remove that
  // background section behind Salon card, and increase the the width of Salon
  // Card." The list sat on a lighter #121212 panel with 12px padding of its
  // own, so the cards were inset twice (panel + page) and read as a sub-section.
  it('drops the panel behind the salon cards and gives the width to the cards', () => {
    const block = phoneBlock();
    const band = /\.home-salons-band \{([^}]*)\}/.exec(block)[1];
    // The sheet is gone, not merely darkened.
    expect(band).toContain('background: transparent');
    expect(band).toContain('border: 0');
    expect(band).toContain('border-radius: 0');
    // …and so is the padding that used to inset the cards a second time.
    expect(band).toContain('padding: 0');
    // The grid adds no margin or padding of its own: the cards are as wide as
    // the page's gutter allows.
    const grid = /\.salon-grid \{([^}]*)\}/.exec(block)[1];
    expect(grid).not.toContain('margin');
    expect(grid).not.toContain('padding');
  });

  // "when Salon is closed, we are showing closed button give border color, like
  // we have to logout". The closed / on-break CTA is the same outlined pill as
  // Logout, on the one hairline, with gold words instead of a grey slab.
  it('outlines the closed salon button the way Logout is outlined', () => {
    // One state rule for both widths, so a phone and a laptop print it alike.
    const closed = /\.card-book-button\.disabled \{([^}]*)\}/.exec(css)[1];
    expect(closed).toContain('border-color: var(--line)');
    expect(closed).toContain('color: var(--gold)');
    expect(closed).toContain('background: transparent');
    // The open salon keeps the flat filled gold, so the two states still differ.
    const open = /\.card-book-button \{([^}]*)\}/.exec(css)[1];
    expect(open).toContain('background: var(--gold)');
    expect(open).toContain('color: var(--black)');
    // The Logout pill it is matched to — also one treatment at every width now.
    // The pill is the one hairline with gold words — the same outline the closed
    // salon button wears.
    expect(css).toMatch(/\.customer-logout \{[^}]*border: 1px solid var\(--line\)[^}]*color: var\(--gold\)[^}]*background: transparent/);
    expect(css).toMatch(/\.customer-logout \{[^}]*font-size: 14px/);
  });

  it('shows the whole list — nothing is held back behind a View All', () => {
    // The heading is the words and nothing else: the running "15 places"
    // counter was removed on request, so neither the markup nor a rule for it
    // survives on the phone heading.
    const block = phoneBlock();
    expect(block).not.toContain('.home-app-section-head .result-count');
    expect(block).not.toContain('is-preview');
    expect(css).not.toContain('.salon-grid.is-preview');
  });

  it('turns the salon card on its side with a bordered Explore Salon', () => {
    const block = phoneBlock();
    expect(block).toMatch(/\.salon-card\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*104px minmax\(0, 1fr\)/);
    // Same button as on a laptop: the shared rule carries the hairline and
    // the 999px radius, and no breakpoint stretches it to the card's width —
    // a pill is only as wide as "Explore Salon".
    expect(css).toMatch(/\.card-book-button\s*\{[^}]*border:\s*1px solid var\(--line\)[^}]*border-radius:\s*999px/);
    expect(block).toMatch(/\.card-book-button \{ width: auto/);
    // Open/closed and distance are still on the phone card — as the compact
    // metadata row, not as chips laid over the photo.
    expect(block).toMatch(/\.salon-status, \.salon-distance \{[^}]*min-height: 20px/);
  });

  it('draws the bottom bar’s tabs as flat icons, like Instagram’s', () => {
    // No grey circle behind the icon: the bar is black and the active tab is a
    // gold icon plus a gold label.
    const icon = /\.mobile-nav button > svg:first-child \{([^}]*)\}/.exec(css)[1];
    expect(icon).not.toContain('border-radius');
    expect(icon).not.toContain('background');
    // The active tab is told apart by the gold, at the same Regular weight the
    // app keeps for both tab states.
    expect(css).toMatch(/\.mobile-nav button\.active\s*\{[^}]*color:\s*var\(--gold\)[^}]*font-weight:\s*var\(--weight-body\)/);
  });

  it('draws the brand tagline only on the phone lockup', () => {
    expect(css).toMatch(/\.brand-tagline\s*\{\s*display:\s*none/);
    expect(css).toMatch(/@media \(max-width: 1023px\) \{[^@]*\.mobile-shell-bar \.brand-tagline\s*\{\s*display:\s*block/);
  });
});
