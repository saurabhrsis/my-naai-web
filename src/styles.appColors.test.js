import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "in Salon card, Font Color of address is different in app and we implement
// different in web. Same for TopHeader subheading 'Look Good feel great',
// QuickAccess tab font color. Home page all section In app font color, button
// color should be match. Same in product Tab, search filter, product card."
//
// The app's home screen is the reference, and its rule is simple: every line of
// copy is white — the tagline, the four quick-action glyphs, the hero's button,
// the address under a salon's name — and gold is only an accent (the rating,
// the salon card's CTA, the tab you are on). The web had drifted the other way:
// a gold address with a gold pin, gold quick-action glyphs and a gold hero
// button, so the same card told the eye two different stories.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// The base declaration for a selector — later media blocks restyle the same
// selector, and those are asserted on their own below.
const rule = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = pattern.exec(css);
  return match ? match[2] : '';
};
// Every block a selector appears in, base and in a breakpoint.
const every = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  const blocks = [];
  let match;
  while ((match = pattern.exec(css))) blocks.push(match[2]);
  return blocks;
};

describe('the home screen is the app’s colours', () => {
  it('keeps the salon card address in white, pin included', () => {
    const address = rule('.salon-address');
    expect(address).toContain('color: var(--white)');
    expect(address).not.toContain('var(--gold)');
    // The pin is the same colour as the words it sits beside: a gold pin made
    // the whole line read gold against the app's white.
    const pins = every('.salon-address svg');
    expect(pins.length).toBeGreaterThan(0);
    pins.forEach(block => expect(block).not.toContain('var(--gold)'));
  });

  it('draws the top bar tagline in white', () => {
    expect(rule('.brand-tagline')).toContain('color: var(--white)');
    expect(css).toMatch(/\.brand-tagline\s*\{[^}]*color:\s*var\(--white\)/);
  });

  it('draws the quick actions as white labels and white glyphs', () => {
    // "QuickAccess tab font color" — the four labels AND the icons they sit
    // under are the app's white; the ring stays the shared hairline.
    expect(rule('.home-app-tiles button')).toContain('color: var(--white)');
    const icon = rule('.home-app-tile-icon');
    expect(icon).toContain('color: var(--white)');
    expect(icon).not.toContain('var(--gold)');
    expect(icon).toContain('border: 1px solid var(--line)');
  });

  it('gives the hero button white words, like the app', () => {
    const cta = rule('.home-app-hero-cta');
    expect(cta).toContain('color: var(--white)');
    expect(cta).not.toContain('var(--gold)');
  });
});

describe('gold is an accent, not body copy', () => {
  it('keeps the accents the app does draw in gold', () => {
    expect(rule('.rating')).toContain('color: var(--gold)');
    expect(css).toMatch(/\.salon-card-rating\s*\{[^}]*color:\s*var\(--gold\)/);
    expect(rule('.card-book-button')).toContain('background: var(--gold)');
    expect(css).toMatch(/\.mobile-nav button\.active\s*\{[^}]*color:\s*var\(--gold\)/);
  });

  it('leaves the shop’s own accents gold and its copy white', () => {
    expect(rule('.shop-filter-label')).toContain('color: var(--muted)');
    expect(rule('.shop-select-icon, .shop-select-caret')).not.toContain('var(--gold)');
    expect(rule('.shop-card-body h3')).toContain('color: var(--white)');
    expect(rule('.shop-add-button')).toContain('background: var(--gold)');
    expect(rule('.shop-card-rating svg')).toContain('var(--gold)');
    // The product card's hover edge is the one hairline, never a tint.
    expect(rule('.shop-card:hover')).toContain('border-color: var(--line)');
    expect(rule('.shop-card:hover')).not.toContain('110, 209, 158');
  });
});
