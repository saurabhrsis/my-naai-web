// "Use Black Color everywhere, not grey. Every page, every card."
//
// A grey surface is the easy accident: 5% white over black is not "black with
// some depth", it is a grey panel — and on a page that is meant to be the app's
// black it reads as a different material. This suite is the guard. Every colour
// the stylesheet paints a surface, an edge or a light with has to be one of the
// twelve palette values; the single exception is the line token, the 10% white
// hairline that separates two black surfaces.
//
// It reads declarations, not prose, so a comment may still say "grey" while the
// rule it explains paints black.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

const rootBody = (() => {
  const match = /:root\s*\{([\s\S]*?)\n\}/.exec(css);
  return match ? match[1] : '';
})();
const token = name => {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(rootBody);
  return match ? match[1].trim() : '';
};

// The twelve, plus the two tints the theme is allowed to type directly (the
// page black and the product tile). Anything else is a thirteenth colour.
const SOLID = new Set([
  '#000000', '#0a0a0a', '#f4f4f4',
  '#f1b96c', '#f8cd94',
  '#9aa1a3', '#c6cbcc',
  '#ffffff', '#f27b74', '#6ed19e',
]);
const TRIPLES = new Set([
  '0,0,0', '10,10,10', '244,244,244',
  '255,255,255', '241,185,108', '248,205,148',
  '154,161,163', '198,203,204', '242,123,116', '110,209,158',
]);

const declarations = propPattern => {
  const out = [];
  const pattern = new RegExp(`(?:^|[;{\\s])(${propPattern})\\s*:\\s*([^;{}]+);`, 'g');
  let match;
  while ((match = pattern.exec(css))) out.push({ prop: match[1], value: match[2].trim() });
  return out;
};

const strayColours = value => {
  const stray = [];
  for (const hex of value.match(/#[0-9a-f]{3,8}/gi) || []) {
    if (!SOLID.has(hex.toLowerCase())) stray.push(hex);
  }
  for (const [, r, g, b] of value.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
    if (!TRIPLES.has(`${r},${g},${b}`)) stray.push(`rgba(${r},${g},${b})`);
  }
  return stray;
};

describe('black everywhere, never grey', () => {
  it('paints no surface with a white wash — that is what "grey" was', () => {
    // Every `rgba(255, 255, 255, …)` in the file, minus the one that defines
    // the hairline. A surface may not be a thinned white.
    const whites = [...css.matchAll(/rgba\(\s*255\s*,\s*255\s*,\s*255\s*,\s*([\d.]+)\s*\)/g)];
    expect(whites.map(match => match[0])).toEqual(['rgba(255, 255, 255, 0.10)']);
    expect(token('--line')).toBe('rgba(255, 255, 255, 0.10)');
    // …and it is used as a line, never as a fill.
    for (const { value } of declarations('background(?:-color|-image)?')) {
      expect(value, `a background paints grey: ${value}`).not.toContain('255, 255, 255');
      expect(strayColours(value), `a background paints a colour outside the palette: ${value}`).toEqual([]);
    }
  });

  it('keeps every fill either black or gold — no grey in between', () => {
    for (const { prop, value } of declarations('background(?:-color|-image)?')) {
      expect(strayColours(value), `${prop}: ${value}`).toEqual([]);
      // A flat fill that is grey-ish (equal red, green and blue) is only
      // allowed at the two ends of the palette: the black tile, and the light
      // product tile the client asked to keep behind product photos.
      for (const [, r, g, b] of value.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)) {
        const [red, green, blue] = [Number(r), Number(g), Number(b)];
        const grey = red === green && green === blue;
        if (!grey) continue;
        expect(red <= 10 || (red >= 240 && red <= 250), `a grey surface: ${prop}: ${value}`).toBe(true);
      }
    }
  });

  it('draws every edge with the hairline or the gold hairline', () => {
    for (const { prop, value } of declarations('border(?:-top|-bottom|-left|-right|-color)?')) {
      expect(strayColours(value), `${prop}: ${value}`).toEqual([]);
      if (/rgba?\(/.test(value)) {
        // A border may tint a palette colour but never thin white into grey.
        expect(value, `${prop} is a grey edge: ${value}`).not.toContain('255, 255, 255');
      }
    }
  });

  it('has one depth, and it is black', () => {
    for (const name of ['--shadow-1', '--shadow-2', '--shadow-3']) {
      const value = token(name);
      expect(value, `${name} is missing`).not.toBe('');
      expect(value, `${name} carries a grey light`).not.toContain('255, 255, 255');
      expect(value, `${name} is not black`).toContain('rgba(0, 0, 0');
    }
    // The sheen was a 5.5% white gradient across the top of every card.
    expect(token('--sheen'), '--sheen came back').toBe('');
    expect(css).not.toContain('--sheen');
    expect(css).not.toContain('rgba(255, 255, 255, .0');
  });

  it('keeps the grey that carries meaning to the two muted text tokens', () => {
    // Secondary copy is still a real grey — the client's own #9AA1A3 and
    // #C6CBCC — and it is the only grey left, because it is type, not surface.
    expect(token('--muted')).toBe('#9aa1a3');
    expect(token('--muted-light')).toBe('#c6cbcc');
    for (const { prop, value } of declarations('color')) {
      expect(strayColours(value), `${prop}: ${value}`).toEqual([]);
    }
  });

  it('leaves no grey in the components either', () => {
    const walk = dir => readdirSync(dir).flatMap(entry => {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) return walk(path);
      return /\.(jsx?|css)$/.test(path) && !/\.test\./.test(path) ? [path] : [];
    });
    for (const path of walk(`${process.cwd()}/src`)) {
      if (path.endsWith('styles.css')) continue;
      const text = readFileSync(path, 'utf8');
      expect(text, `${path} paints a grey`).not.toMatch(/rgba\(\s*255\s*,\s*255\s*,\s*255/);
    }
  });
});
