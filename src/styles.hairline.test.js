import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Make every decorative border match the My Naai app's cart hairline."
//
// The app draws one edge: white at 10% over the black. The website had drifted
// into four — a gold `--line`, a brighter gold `--line-strong`, a white
// `--line-app` for the salon card, and a pile of literals (gold at six alphas,
// `var(--gold)` outlines on every selected control, black 2px rings on badges).
// This file pins the sweep: one token, no literals, and the status colours left
// exactly where they were.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

const rootBody = (/--line:\s*([^;]+);/.exec(css) || [])[1] || '';

// `border`, `border-color`, and the four sides. Not radius, width or style.
const BORDER = /(?<![\w-])(border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?(?:-color)?|-color)?)\s*:\s*([^;{}]+);/g;
const COLOUR = /rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}|var\(--[a-z0-9-]+\)/g;

// Red cancels, unpaid, expired, booked slots and errors; green confirms. Those
// keep their borders — the client said so.
const STATUS = /^rgba?\((242,\s*123,\s*116|110,\s*209,\s*158|34,\s*197,\s*94)[,)]/;
const KEYWORDS = new Set(['transparent', 'none', 'currentcolor', 'inherit', 'var(--line)',
  'var(--red)', 'var(--green)', '#f27b74', '#6ed19e', '#22c55e']);

const isAllowed = colour => {
  const c = colour.replace(/\s+/g, '').toLowerCase();
  return KEYWORDS.has(c) || STATUS.test(c);
};

const declarations = () => {
  const found = [];
  for (const match of css.matchAll(BORDER)) {
    const colours = match[2].match(COLOUR) || [];
    found.push({ prop: match[1], value: match[2].trim(), colours });
  }
  return found;
};

describe('one hairline, the app cart edge', () => {
  it('is white at 10%, and it is the only line token', () => {
    expect(rootBody.trim()).toBe('rgba(255, 255, 255, 0.10)');
    // The two extra steps are gone, so no border can pick a tint again.
    expect(css).not.toContain('--line-strong');
    expect(css).not.toContain('--line-app');
  });

  it('draws every decorative border with that token', () => {
    for (const { prop, value, colours } of declarations()) {
      for (const colour of colours) {
        expect(isAllowed(colour), `${prop}: ${value}`).toBe(true);
      }
    }
  });

  it('no longer tints a selected or focused control gold', () => {
    // The client's list, one selector at a time: the field on focus, the open
    // select, the required field, the chosen date/barber/payment/role/tab and
    // the gold outlines active cards used to wear.
    for (const selector of [
      '.field input:focus, .field textarea:focus, .field select:focus',
      '.field-is-required input, .field-is-required textarea, .field-is-required select',
      '.field-is-required .select-trigger',
      '.role-switch button.active',
      '.booking-mode-switch button.active',
      '.booking-tabs button.active',
      '.barber-card.active',
      '.date-choice.active',
      '.time-slot.active',
      '.schedule-pay-option.active',
      '.select-trigger:focus-visible, .select-wrap.is-open .select-trigger',
    ]) {
      const at = css.indexOf(`${selector} {`);
      expect(at, `${selector} is missing`).toBeGreaterThan(-1);
      const body = css.slice(at, css.indexOf('}', at));
      // Only the edge is under test: gold is still allowed in the words and the
      // icon, never on the border.
      const edges = body.match(/border(?:-color)?\s*:[^;]+;/g) || [];
      expect(edges.length, `${selector} draws no edge`).toBeGreaterThan(0);
      for (const edge of edges) {
        expect(edge, `${selector} still tints its edge`).not.toMatch(/241,\s*185,\s*108|var\(--gold\)/);
        expect(edge, selector).toContain('var(--line)');
      }
    }
  });

  it('leaves the status borders alone', () => {
    // Red and green say something; they are not decoration.
    expect(css).toContain('.btn-danger { border-color: var(--red)');
    expect(css).toContain('.btn-success { border-color: var(--green)');
    expect(css).toMatch(/\.cancel-booking:hover \{ border-color: rgba\(242, 123, 116, \.55\)/);
    expect(css).toMatch(/\.logout-button:hover \{[^}]*border-color: rgba\(242, 123, 116, \.34\)/);
    expect(css).toContain('.salon-status { color: var(--green); background: rgba(110, 209, 158, .09); box-shadow: inset 0 0 0 1px rgba(110, 209, 158, .22); }');
    expect(css).toContain('.salon-status.closed { color: var(--red); background: rgba(242, 123, 116, .08); box-shadow: inset 0 0 0 1px rgba(242, 123, 116, .2); }');
  });

  it('changes no radius, width or type with it', () => {
    // Only colours moved: the shapes and the sizes are the ones the flow tests
    // already pin.
    expect(css).toMatch(/\.salon-card \{[^}]*border: 1px solid var\(--line\); border-radius: 20px/);
    expect(css).toMatch(/\.btn \{[^}]*border-radius: 999px/);
    expect(css).toMatch(/\.field input, \.field textarea, \.field select,[^{]*\{[^}]*border: 1px solid var\(--line\); border-radius: 12px/);
    // A 3px accent stays 3px, a 2px badge ring stays 2px — only the colour went.
    expect(css).toMatch(/border-left: 3px solid var\(--line\)/);
    expect(css).toMatch(/border: 2px solid var\(--line\)/);
  });
});
