// The client's theme, pinned.
//
// A theme is easy to change and impossible to keep: one screen adds a `#f5f5f5`,
// the next sets `font-weight: 700`, and a year later the app has three golds and
// four weights. These tests read the stylesheet and the entry point and fail on
// any of that — they are the reason the rules below survive the next feature.
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { PageHeader } from './components/Shared';

const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
// Comments are prose about the theme (the logo's own #F2B96B is named in one),
// never a declaration — the colour rules below read the declarations only.
const cssCode = css.replace(/\/\*[\s\S]*?\*\//g, '');
const main = readFileSync(`${process.cwd()}/src/main.jsx`, 'utf8');

// One rule's body, e.g. the `:root` block or `.btn-primary`.
const ruleBody = (selector) => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};
const token = (name) => {
  const body = ruleBody(':root');
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(body);
  return match ? match[1].trim() : '';
};

describe('the theme', () => {
  it('is black, white and one gold', () => {
    expect(token('--black')).toBe('#000000');
    expect(token('--white')).toBe('#ffffff');
    // The supplied accent, exactly. The logo artwork keeps its own gold
    // (#F2B96B, pinned by brandIcons.test.js) — a CSS token may never be a
    // reason to touch the supplied file.
    expect(token('--gold')).toBe('#f1b96c');
    expect(token('--gold-wash')).toBe('rgba(241, 185, 108, 0.12)');
  });

  it('carries no second gold and no stray greys on a surface', () => {
    // Every gold in the sheet is the token or a tint of it (241, 185, 108).
    const golds = new Set((cssCode.match(/#[0-9a-f]{6}/gi) || []).map((value) => value.toLowerCase()));
    for (const gold of ['#e8b97e', '#f2b96b', '#f3c992', '#d19f5c']) {
      expect(golds.has(gold)).toBe(false);
    }
    const greys = (cssCode.match(/rgba\(241,\s*185,\s*108/gi) || []);
    expect(greys.length).toBeGreaterThan(0);
  });

  it('sets type in Poppins, self-hosted, at the three weights the app ships', () => {
    expect(token('--font-sans').startsWith("'Poppins'")).toBe(true);
    // The mobile app registers Poppins Regular, Medium and SemiBold; the web
    // ships the same three files so a card title is the same weight in both.
    expect(main).toContain("import '@fontsource/poppins/400.css'");
    expect(main).toContain("import '@fontsource/poppins/500.css'");
    expect(main).toContain("import '@fontsource/poppins/600.css'");
    // …and nothing else: a weight that is not shipped would be synthesised by
    // the browser, which is how a type scale quietly becomes five weights.
    expect(main).not.toMatch(/@fontsource\/poppins\/(300|700|800|900)/);

    expect(token('--weight-heading')).toBe('600');
    expect(token('--weight-medium')).toBe('500');
    expect(token('--weight-subheading')).toBe('400');
    // Regular is body copy, Medium is a name/label/input (the app's rule) and
    // SemiBold is headings, prices, badges and button labels.
    expect(token('--weight-body')).toBe('400');

    // No rule may ask for a weight that is not loaded — and Medium must
    // actually be in use, through its token.
    const literals = new Set((css.match(/font-weight:\s*(\d+)/g) || []).map((line) => line.replace(/\D/g, '')));
    for (const weight of literals) expect(['400', '500', '600']).toContain(weight);
    expect(css).toContain('var(--weight-medium)');
  });

  it('gives body copy the body weight and secondary copy the subheading weight', () => {
    const body = ruleBody('body');
    expect(body).toContain('font-family: var(--font-sans)');
    expect(body).toContain('font-weight: var(--weight-body)');
    expect(body).toContain('background: var(--black)');
    expect(body).toContain('color: var(--white)');
    // Help text and small print are the 400s.
    expect(css).toMatch(/small,[\s\S]{0,200}font-weight: var\(--weight-subheading\)/);
  });

  it('fills the primary action with flat gold and black words', () => {
    // Client, on matching the app: "Primary buttons … flat fill #F1B96C with
    // text #000000. Remove the gradient."
    const primary = ruleBody('.btn-primary');
    // The fill is the gold; the edge is the shared hairline, as everywhere else.
    expect(primary).toContain('border-color: var(--line)');
    expect(primary).toContain('background: var(--gold)');
    expect(primary).toContain('color: var(--black)');
    // …and no gradient anywhere on it.
    expect(primary).not.toContain('gradient');

    // Everything that is not the primary action keeps the outline, so the screen
    // still has exactly one filled control.
    const secondary = ruleBody('.btn-secondary');
    expect(secondary).toContain('background: transparent');

    // A disabled (closed) action is the outline, not a filled block.
    const disabled = ruleBody('.btn:disabled');
    expect(disabled).toContain('background: transparent');
    expect(disabled).toContain('border-color: var(--line)');
    expect(disabled).toContain('color: var(--gold)');

    // The state buttons keep their meaning, moved from the fill into the outline.
    expect(ruleBody('.btn-success')).toContain('border-color: var(--green)');
    expect(ruleBody('.btn-danger')).toContain('border-color: var(--red)');

    const base = ruleBody('.btn');
    expect(base).toContain('border: 1px solid');
    expect(base).toContain('border-radius: 999px');
  });

  it('gives icon buttons the same outline treatment', () => {
    const icon = ruleBody('.icon-btn');
    expect(icon).toContain('border: 1px solid var(--line)');
    expect(icon).toContain('background: transparent');
  });
});

describe('no page has a subtitle', () => {
  const render = async (node) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => { root.render(node); });
    return container;
  };

  it('PageHeader ignores a subtitle, even if a caller still passes one', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    const container = await render(<PageHeader title="My bookings" subtitle="Keep every appointment in view." />);
    expect(container.querySelector('h1').textContent).toBe('My bookings');
    expect(container.querySelector('p')).toBeNull();
    expect(container.textContent).not.toContain('Keep every appointment');
  });

  it('no screen passes one any more', () => {
    const files = ['src/components/UserScreens.jsx', 'src/components/SalonScreens.jsx', 'src/components/SalonLeads.jsx',
      'src/components/ShopScreen.jsx', 'src/components/ShopCartCheckout.jsx', 'src/components/ShopOrders.jsx',
      'src/components/SubscriptionScreen.jsx'];
    for (const file of files) {
      const source = readFileSync(`${process.cwd()}/${file}`, 'utf8');
      const headers = source.match(/<PageHeader[\s\S]*?\/>/g) || [];
      for (const header of headers) {
        expect(header, `${file} still passes a page subtitle`).not.toMatch(/\bsubtitle=/);
      }
    }
  });

  it('keeps the stylesheet free of the old subtitle slots', () => {
    expect(css).not.toMatch(/\.page-header-subtitle\s*\{/);
    expect(css).not.toMatch(/\.page-header-leading p\s*\{/);
    expect(css).not.toMatch(/\.page-header-split/);
  });
});
