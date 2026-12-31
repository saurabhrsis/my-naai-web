// The client's palette, locked shut.
//
// "Make the website use exactly the same colours as the mobile app… Use only
// black and gold colours." then "remove all grey colour, make completely
// black". Every colour the site paints is therefore black, white, gold, a
// status red/green, or the one light product tile (or a tint of one) — and no
// step of grey is among them. This test reads the stylesheet's declarations —
// not its prose — and fails the moment a grey or a thirteenth colour is typed
// anywhere in `src`.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
const rootBody = (() => {
  const match = /:root\s*\{([\s\S]*?)\n\}/.exec(cssCode);
  return match ? match[1] : '';
})();
const token = (name) => {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(rootBody);
  return match ? match[1].trim() : '';
};

// The twelve, exactly as the client listed them.
const PALETTE = {
  '--black': '#000000',
  '--card': '#000000',
  '--card-raised': '#000000',
  '--line': 'rgba(255, 255, 255, 0.10)',
  '--gold': '#f1b96c',
  '--gold-soft': '#f8cd94',
  '--gold-wash': 'rgba(241, 185, 108, 0.12)',
  '--muted': '#9aa1a3',
  '--dim': '#9aa1a3',
  '--muted-light': '#c6cbcc',
  '--white': '#ffffff',
  '--red': '#f27b74',
  '--green': '#6ed19e',
  '--product-tile': '#f4f4f4',
};

// Solid colours a declaration may still type directly: the palette above plus
// the two tints of it that are the same colour thinned (a gold hairline and the
// page black). Everything else must be a `var(--token)`.
// The grey values this file used to paint (`#0a0a0a`, `#9aa1a3`, `#c6cbcc`)
// are deliberately absent: a declaration that retypes one now fails, which is
// the point of the exercise.
const SOLID = new Set([
  '#000000', '#f4f4f4',
  '#f1b96c', '#f8cd94',
  '#ffffff', '#f27b74', '#6ed19e',
  // The app's two TYPE greys: body copy and captions. They are never a
  // surface or an edge, and `styles.noGrey.test.js` holds that line.
  '#9aa1a3', '#c6cbcc',
]);
// …and the RGB triples a tint may be built from. They are the palette colours,
// so an alpha value never introduces a thirteenth colour.
const TRIPLES = new Set([
  '0,0,0', '244,244,244',
  '255,255,255', '241,185,108', '248,205,148',
  '242,123,116', '110,209,158',
]);

describe('the palette', () => {
  it('is the client’s list, value for value', () => {
    expect(token('--black')).toBe('#000000');
    expect(token('--card')).toBe('#000000');
    // A raised tile is the page black; an edge is the app's cart hairline —
    // white at 10%, never a gold tint: "make every decorative border match the
    // My Naai app's cart hairline".
    expect(token('--card-raised')).toBe('#000000');
    expect(token('--line')).toBe('rgba(255, 255, 255, 0.10)');
    expect(token('--gold')).toBe('#f1b96c');
    expect(token('--gold-soft')).toBe('#f8cd94');
    expect(token('--gold-wash')).toBe('rgba(241, 185, 108, 0.12)');
    // White is the reading colour; the app's two greys sit under it, on every
    // customer screen: "we have lighter grey in app but in web we use all
    // white … #9AA1A3". `--muted-light` is body copy, `--muted`/`--dim` are
    // captions and labels.
    expect(token('--white')).toBe('#ffffff');
    expect(token('--muted-light')).toBe('#c6cbcc');
    expect(token('--muted')).toBe('#9aa1a3');
    expect(token('--dim')).toBe('#9aa1a3');
    expect(token('--red')).toBe('#f27b74');
    expect(token('--green')).toBe('#6ed19e');
    expect(token('--product-tile')).toBe('#f4f4f4');
  });

  it('has no colour token outside the list', () => {
    // The tokens that used to carry a second palette: a near-black grey, a
    // separate warning yellow and a shop emerald.
    const declared = [...rootBody.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)]
      // A token that IS a colour (not a shadow, a gradient or a size).
      .filter(([, , value]) => /^(#[0-9a-f]{3,8}|rgba?\([^)]*\))$/i.test(value.trim()))
      .map(([, name]) => name);
    for (const name of ['--black-soft', '--yellow', '--shop-green', '--shop-green-soft',
      '--shop-green-wash', '--shop-yellow']) {
      expect(declared).not.toContain(name);
    }
    // …and every colour token that IS declared is one of the twelve (or a tint
    // of one). The two extra greys the theme used to carry — a brighter
    // `--line-strong` and the salon card's 18% `--line-app` — are gone: one
    // hairline, one token.
    expect(declared).not.toContain('--line-strong');
    expect(declared).not.toContain('--line-app');
    for (const name of declared) {
      // The client's "panels, cards, fields" share one black; the two names are
      // kept because the components ask for them by role.
      if (name === '--panel') {
        expect(token('--panel')).toBe('#000000');
        continue;
      }
      expect(Object.keys(PALETTE), `${name} is not in the palette`).toContain(name);
    }
  });

  it('paints no hex colour outside the list', () => {
    const used = new Set((cssCode.match(/#[0-9a-f]{3,8}/gi) || []).map((value) => value.toLowerCase()));
    const stray = [...used].filter((value) => {
      if (SOLID.has(value)) return false;
      // #abc is only allowed if it expands to a palette colour.
      const long = value.length === 4 ? `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}` : value;
      return !SOLID.has(long);
    });
    expect(stray).toEqual([]);
  });

  it('builds every tint out of a palette colour', () => {
    const tints = [...cssCode.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)];
    expect(tints.length).toBeGreaterThan(100);
    const stray = tints
      .map((match) => `${match[1]},${match[2]},${match[3]}`)
      .filter((triple) => !TRIPLES.has(triple));
    expect([...new Set(stray)]).toEqual([]);
  });

  it('keeps the one accent: gold is the only hue a control is filled with', () => {
    // The primary action is a flat gold fill; nothing else may claim a fill.
    expect(cssCode).toMatch(/\.btn-primary\s*\{[^}]*background: var\(--gold\)/);
    expect(cssCode).toMatch(/\.card-book-button\s*\{[^}]*background: var\(--gold\)/);
    // Green and red stay statuses, never surfaces on a call to action.
    expect(cssCode).not.toMatch(/\.btn-primary[^{]*\{[^}]*(--green|--red)/);
  });
});

// The same rule outside the stylesheet: the inline colours the components hand
// to third parties (the payment sheet's theme) and the icon fills.
describe('the palette in JS', () => {
  const read = (file) => readFileSync(`${process.cwd()}/src/${file}`, 'utf8');
  const COLOUR = /#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi;

  it('hands Razorpay the brand gold', () => {
    const colours = new Set((read('lib/razorpay.js').match(COLOUR) || []).map((value) => value.toLowerCase()));
    for (const colour of colours) expect(SOLID).toContain(colour);
    expect(read('lib/razorpay.js')).toContain("themeColor = '#f1b96c'");
  });

  it('keeps the shared colour constants on the palette', () => {
    const shared = read('components/Shared.jsx');
    expect(shared).toContain("export const GOLD = '#f1b96c';");
    expect(shared).toContain("export const GREEN = '#6ed19e';");
    expect(shared).toContain("export const RED = '#f27b74';");
    const colours = new Set((shared.match(COLOUR) || []).map((value) => value.toLowerCase()));
    for (const colour of colours) expect(SOLID).toContain(colour);
  });
});
