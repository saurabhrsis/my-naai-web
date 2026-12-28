import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Salon card size is not fixed, they go according to image height."
//
// The cards were sized by their contents: a two-line salon name made its row
// taller than the next one, the photo stretched to whatever the text block
// happened to be, and the listing read as a ragged stack. The card is a uniform
// box now — one row height for the grid, a fixed photo frame, the footer pinned
// to the card's floor, and clamped copy — and on a phone every card is exactly
// the same size.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const body = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

describe('salon cards are one size', () => {
  it('gives every grid row the same height where cards share a row', () => {
    // The base (one- and multi-column) rule: rows equalise so a long name cannot
    // make its neighbour look stunted. The single-column phone list opts out —
    // equal rows there would only add empty height to short-name cards.
    const grid = body('.salon-grid');
    expect(grid).toContain('grid-auto-rows: 1fr');
    expect(grid).toContain('align-items: stretch');
    expect(css).toMatch(/\.salon-grid \{[^}]*gap: 10px; grid-auto-rows: auto/);
  });

  it('makes the card a column with a fixed photo and a flexible body', () => {
    const card = body('.salon-card');
    expect(card).toContain('display: flex');
    expect(card).toContain('flex-direction: column');
    // The photo keeps its own ratio and never stretches to the text block.
    expect(body('.salon-card-image-wrap')).toContain('flex: none');
    const cardBody = body('.salon-card-body');
    expect(cardBody).toContain('flex: 1 1 auto');
    expect(cardBody).toContain('min-height: 0');
    // Explore Salon sits on the floor of the card, wherever it settled.
    expect(body('.salon-card-footer')).toContain('margin-top: auto');
  });

  it('clamps the copy that used to stretch a card', () => {
    const address = css.match(/\.salon-address span\s*\{([^}]*)\}/);
    expect(address).not.toBeNull();
    expect(address[1]).toContain('-webkit-line-clamp: 2');
    expect(address[1]).toContain('overflow: hidden');
  });

  it('sizes the phone card to what it prints, not to the tallest card in the list', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 639px)'));
    const card = /\.salon-card \{[^}]*\}/.exec(phone);
    expect(card).not.toBeNull();
    // No fixed height and no minimum: a phone rendering larger text grows the
    // card instead of clipping the button off the bottom, and a one-line salon
    // name leaves no height behind.
    expect(card[0]).not.toContain('min-height');
    expect(card[0]).not.toMatch(/[^-]height:/);
    // One card per row here, so the row follows its own card.
    expect(phone).toMatch(/\.salon-grid \{[^}]*grid-auto-rows: auto/);
    // Same two-column card as the app's list, with the photo filling its column.
    expect(card[0]).toContain('grid-template-columns: 104px minmax(0, 1fr)');
    // A 96px square thumbnail, centred against the text — not a full-height strip.
    expect(phone).toMatch(/\.salon-card-image-wrap \{[^}]*width: 96px; height: 96px[^}]*align-self: center/);
    // The body is clipped to the box instead of growing it.
    expect(phone).toMatch(/\.salon-card-body \{[^}]*height: 100%[^}]*overflow: hidden/);
    // One ellipsised line, however long the address the API sends.
    expect(phone).toMatch(/\.salon-address span \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/);
  });
});

// "Show open/closed and distance like they used to, but in a better manner."
//
// They used to be chips floating over the salon photo, where they covered the
// picture and were unreadable against a bright one. They are a row of pills
// under the name now: same information, on the card's own surface.
describe('open/closed and distance live under the name, not over the photo', () => {
  it('has a metadata row with a status pill and a distance pill', () => {
    expect(body('.salon-card-meta')).toContain('display: flex');
    const pill = body('.salon-status, .salon-distance');
    expect(pill).toContain('border-radius: 999px');
    expect(pill).toContain('inset 0 0 0 1px var(--line)');
  });

  it('colours the status green when open and red when closed', () => {
    expect(body('.salon-status')).toContain('color: var(--green)');
    expect(body('.salon-status.closed')).toContain('color: var(--red)');
    // The dot is a dot, not a slab: it sits inside the pill.
    expect(body('.salon-status .status-dot')).toContain('width: 5px');
  });

  it('has no chip left over the photo', () => {
    expect(css).not.toContain('.image-overlay-label');
    expect(css).not.toContain('.distance-chip');
  });

  it('shrinks the row on a phone so the fixed-height card still fits', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 639px)'));
    expect(phone).toMatch(/\.salon-status, \.salon-distance \{[^}]*min-height: 20px[^}]*font-size: 11px/);
  });
});

// "Salon type in the card is cutting, hiding; km is not showing on the card."
// The type used to be an uppercase line above the name, which the phone card
// had no room for, so it was hidden there. It is a chip on the photo now, and a
// card that cannot work out a distance offers the one tap that produces one.
describe('the salon type and the distance a phone card can show', () => {
  it('keeps the uppercase line on wide screens and moves the type onto the photo', () => {
    // Hidden by default: the desktop card already reads "MALE SALON" above the
    // name, so the chip would say it twice.
    expect(body('.salon-type-badge')).toContain('display: none');
    const phone = css.slice(css.indexOf('.home-app-tiles { display: grid'));
    expect(phone).toMatch(/\.salon-type-badge \{[^}]*position: absolute[^}]*top: 6px; left: 6px/);
    // Above the photo (z-index 1) and under nothing it needs to be read past.
    expect(phone).toMatch(/\.salon-type-badge \{[^}]*z-index: 2/);
  });

  it('leaves the distance space empty instead of filling it', () => {
    // "If location is not accessible then don't show anything in that space":
    // no "Near me" chip and no salon-type stand-in — the meta row is the status
    // pill and, when there is a figure, the km.
    expect(css).not.toContain('.salon-locate');
    expect(css).not.toContain('.salon-kind');
    const pill = body('.salon-status, .salon-distance');
    expect(pill).toContain('border-radius: 999px');
    expect(body('.salon-distance')).toContain('max-width: 54%');
  });
});

// "In Salon card 'Explore Salon' or 'Closed' button — make the align from left
// side; its starting point should be from where the Address started from, not
// from the location icon."
//
// The address reads `[pin 14px][6px gap] words`, so the words start 20px in.
// The card's action group starts on that same axis; a card that also prints its
// opening hours keeps the pair (hours left, action right), where the offset
// costs nothing because the button is not the first thing on the line.
describe('the card action starts on the address axis', () => {
  it('offsets the action group by the pin and its gap', () => {
    // The pin is 14px in the markup (`<MapPin size={14} />`) and the address is
    // `gap: 6px`, so the words begin 20px from the content edge.
    expect(body('.salon-address')).toContain('gap: 6px');
    expect(body('.salon-card-cta')).toContain('margin-left: 20px');
  });

  it('starts it on the left on a phone, not against the right edge', () => {
    const bodies = [...css.matchAll(/\.salon-card-cta \{([^}]*)\}/g)].map(match => match[1]);
    // The phone card states it once more with its own width rule; there and in
    // the base rule the offset is the address axis, and nothing in the file
    // pushes the group back to the right edge with an auto left margin.
    expect(bodies.some(bodyText => /margin-left: 20px/.test(bodyText) && /margin-right: auto/.test(bodyText))).toBe(true);
    expect(bodies.join(' ')).not.toContain('margin-left: auto');
  });
});
