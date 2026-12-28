import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The client's rule for the site, in their words: "only want black background
// and black granite… in other pages too, like shop, partner, about, contact,
// login." There is no browser in CI, so these guards read the stylesheet: one
// black for the page, the panels and the cards; no grey fill or grey panel
// anywhere; the black granite (the sheen + the hairline) is how a surface is
// drawn instead.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

const token = name => {
  const root = /(^|\})\s*:root\s*\{([^}]*)\}/.exec(css);
  const value = root && new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(root[2]);
  return value ? value[1].trim() : '';
};
const body = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

describe('black background, black granite', () => {
  it('paints the page, the panels and the cards one black', () => {
    expect(token('--black')).toBe('#000000');
    expect(token('--panel')).toBe('#000000');
    expect(token('--card')).toBe('#000000');
    // The deep end is the same black now: "remove all grey, make completely
    // black" — a raised tile is the page black, separated by the gold hairline.
    expect(token('--card-raised')).toBe('#000000');
  });

  it('leaves no grey fill in the stylesheet', () => {
    // The greys this page used to be built from — card #121212, panel #0c0c0c,
    // field #171717, chip #1a1a1a, toast #252525, sidebar #0f0f0f.
    // #2e2e2e is not in the list: it is the scrollbar thumb, not a surface.
    const greys = ['#121212', '#0c0c0c', '#171717', '#1a1a1a', '#1c1c1c', '#1e1e1e', '#111111', '#252525', '#262626', '#282828', '#2b2b2b', '#0f0f0f', '#131313', '#161616', '#222222', '#212121'];
    for (const grey of greys) {
      expect(css.toLowerCase(), `${grey} is still used as a surface`).not.toContain(grey);
    }
  });

  // A selector can be declared more than once (a base rule, then the surface that
  // actually paints it), so the assertion looks for the declaration that counts.
  const bodiesWith = (selector, needle) => {
    const all = [];
    const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
    let match;
    while ((match = pattern.exec(css))) all.push(match[2]);
    return all.filter(text => text.includes(needle));
  };

  it('draws the site chrome on black, never on a grey bar', () => {
    // The header sits on every page, so a #0b0b0b band was the grey everyone saw.
    expect(body('.site-navbar')).toMatch(/background:\s*rgba\(0, 0, 0/);
    const nav = bodiesWith('.mobile-nav', 'border-color:');
    expect(nav.length, 'the bottom bar has no surface rule').toBeGreaterThan(0);
    // Black, and now opaque: it used to be rgba(0,0,0,.86) over a blur, which
    // is the grey strip the client asked to remove.
    expect(nav[0]).toMatch(/background:\s*var\(--black\)/);
    expect(nav[0]).not.toMatch(/rgba\(0, 0, 0, \./);
    expect(body('.store-badge')).toMatch(/background:\s*var\(--black\)/);
    expect(body('.partner-hero-card')).toMatch(/background-color:\s*var\(--black\)/);
  });

  it('keeps the heroes on the page black, with no gold ray behind them', () => {
    // About/Contact hero, Partner hero and the shop band were grey gradients,
    // then a gold wash laid over black — which is the "top looks greyish /
    // mehandi" the client reported. Now: the page black and, at most, a gold
    // hairline. Nothing paints a gradient behind a hero.
    for (const selector of ['.site-info-hero', '.partner-hero', '.home-shop-band']) {
      const painted = bodiesWith(selector, 'background');
      expect(painted.length, `${selector} has no painted surface`).toBeGreaterThan(0);
      for (const rule of painted) {
        expect(rule, `${selector} paints a white wash`).not.toContain('rgba(255, 255, 255');
        expect(rule, `${selector} went grey again`).not.toMatch(/linear-gradient\([^)]*#(1|2)[0-9a-f]{5}/i);
        expect(rule, `${selector} is painted with gold`).not.toMatch(/radial-gradient\([^)]*241,\s*185,\s*108/);
        expect(rule, `${selector} is painted with gold`).not.toContain('gold-wash');
      }
      expect(painted.join(' '), `${selector} is not black`).toContain('var(--black)');
    }
  });
});
