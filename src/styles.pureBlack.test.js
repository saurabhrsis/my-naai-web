import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Add perfectly black everywhere. install button, login page active, Home
// pages — look top greyies or mehandi color, make it better. Client want
// perfectly black."
//
// Gold over black is a brown haze. A 9–12% gold wash, a radial bloom behind the
// header or a translucent gold fill all render as the grey / mehandi cast the
// client kept pointing at, so the stylesheet paints none of them: a surface is
// #000, and gold is only ever type, a 1px hairline, an icon or a solid primary
// button. This file is the guard, because a browser cannot be run in CI.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

// Every rule in the file, flattened: selector text plus its body.
const rules = [];
{
  const flat = css.replace(/\s+/g, ' ');
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let match;
  while ((match = re.exec(flat))) {
    rules.push({ selector: match[1].trim(), body: match[2].trim() });
  }
}

const body = selector => {
  const hit = rules.find(rule => rule.selector === selector);
  return hit ? hit.body : '';
};

const GOLD = /241,\s*185,\s*108|var\(--gold-wash\)/;

// The only surfaces allowed to carry gold. Each is a shape, not a surface: the
// text selection, the scrollbar thumb, the carousel dots, the trust-row bullet
// and the loading shimmer. Everything else is black.
const GOLD_SURFACES = [
  '::selection',
  '::-webkit-scrollbar-thumb',
  '::-webkit-scrollbar-thumb:hover',
  '.carousel-dot',
  '.testimonial-dots .carousel-dot',
  '.home-trust-row i',
  '.skeleton',
];

describe('perfectly black', () => {
  it('never paints a radial glow — the grey/mehandi haze at the top of a page', () => {
    // The header bloom on .app-shell and the auth pages, the gold arc rings on
    // the home hero and the inner-top-light on every card were all radial.
    expect(css).not.toContain('radial-gradient');
  });

  it('paints no surface with gold, bar the five shapes that are not surfaces', () => {
    const offenders = [];
    for (const rule of rules) {
      if (GOLD_SURFACES.includes(rule.selector)) continue;
      for (const decl of rule.body.split(';')) {
        const clean = decl.trim();
        if (!clean.startsWith('background')) continue;
        // background-position / -size / -clip / -attachment are geometry, not paint.
        if (/^background-(position|size|clip|attachment|origin|repeat)/.test(clean)) continue;
        if (GOLD.test(clean)) offenders.push(`${rule.selector} { ${clean} }`);
      }
    }
    expect(offenders, `gold-tinted backgrounds:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('keeps the page shells pure black, with no ring around the whole screen', () => {
    for (const selector of ['.app-shell, .guest-shell', '.auth-page, .login-page, .registration-page']) {
      const shell = body(selector);
      expect(shell, `${selector} is not the page black`).toContain('background: var(--black)');
      // And nothing layered over it: a gradient or wash would be the haze again.
      expect(shell, `${selector} paints over the black`).not.toContain('gradient');
      expect(shell.match(/background/g), `${selector} paints twice`).toHaveLength(1);
    }
    // A page is not a card: it never wears the inset hairline a surface does.
    for (const rule of rules) {
      if (!/(^|, )\.(app-shell|guest-shell|auth-page|login-page|registration-page)(,|$)/.test(rule.selector)) continue;
      expect(rule.body, `${rule.selector} is ringed like a card`).not.toContain('inset 0 0 0');
    }
  });

  it('puts the install button, the login role pill and the booking tabs on black', () => {
    for (const selector of ['.role-switch button.active', '.booking-mode-switch button.active', '.gender-toggle button.active', '.lead-open']) {
      expect(body(selector), `${selector} is not black`).toContain('background: var(--black)');
      expect(body(selector), `${selector} keeps a gold wash`).not.toContain('gold-wash');
    }
    // The install buttons are an outline on the black, not a gold slab.
    for (const rule of rules) {
      if (!rule.selector.startsWith('.install-')) continue;
      for (const decl of rule.body.split(';')) {
        if (decl.trim().startsWith('background') && /var\(--gold\)|#f1b96c/i.test(decl)) {
          throw new Error(`${rule.selector} is a gold-filled install button: ${decl.trim()}`);
        }
      }
    }
  });

  it('leaves the home screen black behind its tiles and dots', () => {
    expect(body('.home-hero-band'), 'the hero band paints a surface').toContain('background: none');
    // The icon is line art on the tile now (the app has no disc), so it paints
    // nothing — black or otherwise.
    expect(body('.home-app-tile-icon')).toContain('background: none');
    // The tile itself is the page black — transparent over a black shell is the
    // same black, and it keeps the hairline the only edge.
    expect(body('.home-app-tiles button')).toContain('background: transparent');
  });

  it('retires --gold-wash as a fill, keeping the token only for old references', () => {
    // The palette still publishes it (docs/THEME.md), but nothing paints with
    // it: a 12% gold fill over #000 is exactly the brown that started this.
    expect(css).not.toContain('background: var(--gold-wash)');
    expect(css).not.toContain('background-color: var(--gold-wash)');
  });
});
