import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The premium layer is CSS only, so the stylesheet is what gets checked: the
// depth tokens exist, the shells carry the top light, every card takes the one
// black shadow and paints nothing over its own black, the photo scrim is a
// layer (not an inset shadow that the photo would cover), and the motion
// off-switch is honoured. Without a browser in CI these are the guards that
// keep the finish from being refactored away.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

// One rule's body, wherever it sits in the file (first match).
const body = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};
const token = name => {
  const values = new RegExp(`${name}\\s*:\\s*([^;]+);`, 'g').exec(body(':root'));
  return values ? values[1].trim() : '';
};

describe('the premium layer', () => {
  it('defines the depth tokens once, in the theme', () => {
    for (const name of ['--shadow-1', '--shadow-2', '--shadow-3', '--glow-gold', '--glow-gold-strong', '--ease']) {
      expect(token(name), `${name} is missing from :root`).not.toBe('');
    }
    // Depth is black, never grey: a grey shadow on a black page reads as dirt,
    // and the old inset "inner top light" was a grey edge on every surface.
    for (const name of ['--shadow-1', '--shadow-2', '--shadow-3']) {
      expect(token(name), `${name} is not black`).toContain('rgba(0, 0, 0');
      expect(token(name), `${name} carries a grey inner light`).not.toContain('inset');
      expect(token(name), `${name} is not pure`).not.toContain('rgba(255, 255, 255');
    }
    // There is no sheen token at all: a surface is black and a hairline.
    expect(token('--sheen'), '--sheen came back').toBe('');
    expect(css).not.toContain('var(--sheen)');
    expect(token('--ease')).toContain('cubic-bezier');
  });

  it('paints the page black, with no gold ray behind the header', () => {
    // There used to be a gold bloom at the top of every page. At 9% over black
    // it was a brown haze — "look top greyies or mehandi" — so it is gone: the
    // page is the page black and nothing else.
    const shell = body('.app-shell,\n.guest-shell').replace(/\s+/g, ' ');
    expect(shell).toContain('background: var(--black)');
    expect(shell).not.toContain('radient');
    expect(shell).not.toContain('rgba(241, 185, 108');
    // The same is true of the login / registration page.
    const auth = body('.auth-page, .login-page, .registration-page').replace(/\s+/g, ' ');
    expect(auth).toContain('background: var(--black)');
    expect(auth).not.toContain('radient');
  });

  it('gives every card the same black surface and the same resting shadow', () => {
    // No card paints anything over its own black: no sheen, no grey gradient.
    // The salon card — "make salon card background same black as app" — is the
    // one that also drops the shadow, so its black matches the app's card.
    const shadow = css.match(/\.product-card,[\s\S]{0,600}?box-shadow: var\(--shadow-1\)/);
    expect(shadow).not.toBeNull();
    expect(shadow[0]).not.toContain('.salon-card');
    expect(shadow[0], 'a card paints a background of its own').not.toContain('background');
    expect(css.replace(/\s+/g, ' ')).toContain('.salon-card { box-shadow: none; }');
    // The hero band is the one band that paints nothing: it is a layout group,
    // and the controls inside it (search pill, banner, tiles) carry the card
    // black themselves — no grey panel behind them.
    const hero = css.match(/(?:^|\n)\.home-hero-band \{([^}]*)\}/);
    expect(hero).not.toBeNull();
    expect(hero[1]).toContain('background: none');
  });

  it('scrims photos with a real layer, under the chips', () => {
    const scrim = css.match(/\.salon-card-image-wrap::after,\s*\.product-image-wrap::after\s*\{([^}]*)\}/);
    expect(scrim).not.toBeNull();
    expect(scrim[1]).toContain('position: absolute');
    expect(scrim[1]).toContain('pointer-events: none');
    // The buttons that do sit on the photo must be lifted above it, or the
    // badge would be dimmed. (Open/closed and distance are no longer chips over
    // the photo — they are a pill row under the salon name.)
    expect(css).toMatch(/\.bookmark-button,\s*\.stock-label\s*\{\s*z-index: 1/);
  });

  it('keeps the secondary actions outlined and the primary one flat', () => {
    // The primary action is a FLAT gold fill with black words (client: remove
    // the gradient); everything that is not primary keeps the outline, so a
    // screen still has exactly one filled control.
    const primary = body('.btn-primary');
    expect(primary).toContain('background: var(--gold)');
    expect(primary).toContain('color: var(--black)');
    expect(css).toMatch(/\.btn-secondary\s*\{[^}]*background: transparent/);
    expect(body('.btn')).toContain('border-radius: 999px');
    // …and the premium layer adds no gloss to the filled gold.
    expect(css).toMatch(/\.btn-primary,\s*\n\.btn-primary:hover:not\(:disabled\)\s*\{\s*box-shadow: none; \}/);
    // A pressed control settles instead of bouncing.
    expect(css).toMatch(/\.btn:active:not\(:disabled\),\s*\.icon-btn:active\s*\{\s*transform: scale\(\.985\)/);
  });

  it('puts the header, the bottom bar and the site bar on glass', () => {
    // The override adds deeper glass than the bar's first rule.
    expect(css).toMatch(/\.site-navbar\s*\{[^}]*backdrop-filter: blur\(18px\) saturate\(1\.25\)/);
    // The bottom bar is NOT glass any more: opaque black, like the cards.
    expect(css).toMatch(/\.mobile-nav\s*\{[^}]*background: var\(--black\)/);
    expect(css).not.toMatch(/\.mobile-nav\s*\{[^}]*backdrop-filter/);
    // The app's top bar is a pane: page black plus a 1px light edge.
    expect(css).toMatch(/\.mobile-shell-bar\s*\{\s*background: var\(--black\);/);
  });

  it('animates a screen in with opacity only, and can be switched off', () => {
    // A transform here would trap `position: fixed` sheets inside the screen.
    const fade = css.match(/@keyframes screen-in\s*\{([^}]*)\}/);
    expect(fade).not.toBeNull();
    expect(fade[1]).toContain('opacity');
    expect(fade[1]).not.toContain('transform');
    expect(css).toMatch(/\.screen\s*\{\s*animation: screen-in/);

    const reduce = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*\}\s*$/);
    expect(reduce).not.toBeNull();
    expect(reduce[0]).toContain('transition-duration: .001ms !important');
    expect(reduce[0]).toContain('animation-duration: .001ms !important');
  });

  it('leaves the theme’s palette and weights alone', () => {
    const weights = new Set((css.match(/font-weight:\s*(\d+)/g) || []).map(line => line.replace(/\D/g, '')));
    expect([...weights].sort()).toEqual(['400', '600']);
    for (const stray of ['#e8b97e', '#f2b96b', '#f3c992', '#d19f5c']) {
      expect(css.toLowerCase()).not.toContain(stray);
    }
  });
});
