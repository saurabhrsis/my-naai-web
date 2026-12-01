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
  it('gives every grid row the same height', () => {
    const grid = body('.salon-grid');
    expect(grid).toContain('grid-auto-rows: 1fr');
    expect(grid).toContain('align-items: stretch');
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
    // Book now sits on the floor of the card, wherever the row settled.
    expect(body('.salon-card-footer')).toContain('margin-top: auto');
  });

  it('clamps the copy that used to stretch a card', () => {
    const address = css.match(/\.salon-address span\s*\{([^}]*)\}/);
    expect(address).not.toBeNull();
    expect(address[1]).toContain('-webkit-line-clamp: 2');
    expect(address[1]).toContain('overflow: hidden');
  });

  it('fixes the card height on a phone, where the image used to set it', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 639px)'));
    const card = /\.salon-card \{[^}]*height: 132px[^}]*\}/.exec(phone);
    expect(card).not.toBeNull();
    // Same two-column card as the app's list, with the photo filling its column.
    expect(card[0]).toContain('grid-template-columns: 106px minmax(0, 1fr)');
    expect(phone).toMatch(/\.salon-card-image-wrap \{[^}]*min-height: 0[^}]*aspect-ratio: auto/);
    // The body is clipped to the box instead of growing it.
    expect(phone).toMatch(/\.salon-card-body \{[^}]*height: 100%[^}]*overflow: hidden/);
    expect(phone).toMatch(/\.salon-address span \{\s*-webkit-line-clamp: 1/);
  });
});
