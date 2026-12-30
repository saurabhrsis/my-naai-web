import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "In Laptop device and Mobile devices button colors are diffirent, it should be
// same, color, font, it should be same."
//
// The stylesheet was the bug: the same control was painted twice — a gold-wash
// outline with gold words on a laptop and a filled gold gradient with #14100a
// words on a phone — and the label was 13px on one and 12.5px on the other. The
// fix moved each look into ONE rule and left the breakpoints doing layout only
// (width, padding, flex). These assertions hold that shape: a breakpoint may
// move a button, it may never repaint or re-set its type.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ');

// A tiny rule scanner: each rule with the @media it lives in ('' at top level),
// so a test can say "outside every breakpoint" or "inside one" without guessing.
const rules = (() => {
  const out = [];
  let context = '';
  let selector = '';
  let buffer = '';
  let depth = 0;
  for (const char of css) {
    if (char === '{') {
      depth += 1;
      if (depth === 1 && /^\s*@/.test(buffer)) { context = buffer.trim(); selector = ''; } else selector = buffer.trim();
      buffer = '';
    } else if (char === '}') {
      if (selector) out.push({ selector, context, body: buffer });
      depth -= 1;
      if (depth === 0) context = '';
      buffer = '';
      selector = '';
    } else buffer += char;
  }
  return out;
})();

const shared = rules.filter(rule => !rule.context);

// Every rule whose selector list mentions `selector` as a whole class token.
function rulesFor(list, selector) {
  const needle = new RegExp(`(^|[^\\w-])${selector.replace('.', '\\.')}(?![\\w-])`);
  return list.filter(rule => needle.test(rule.selector));
}

function exact(rules, selector) {
  return rules.find(rule => rule.selector.replace(/\s+/g, ' ') === selector);
}

const PAINT = /(^|[\s;])(background|background-color|background-image|color|border|border-color|border-width|box-shadow|border-radius|font|font-size|font-weight|font-family|letter-spacing|text-transform)\s*:/;

describe('one button, two widths', () => {
  it('gives the shared .btn one size at every width', () => {
    const btn = exact(shared, '.btn');
    expect(btn).toBeTruthy();
    // The app's button label is 14 SemiBold (its 13px rows snap to 14).
    expect(btn.body).toContain('font-size: 14px');
    // Regular is body copy; a button's label is one of the few SemiBold things.
    expect(btn.body).toContain('font-weight: var(--weight-heading)');

    // No breakpoint re-types the bare `.btn` (the phone used to drop it to
    // 12.5px, which is what "font is different" meant).
    rules.filter(rule => rule.context && rule.selector.replace(/\s+/g, ' ') === '.btn').forEach(rule => {
      expect(rule.body).not.toMatch(/font-size|font-weight|font-family|letter-spacing/);
      expect(rule.body).not.toMatch(/(^|[\s;])(background|background-color|background-image|color|border)\s*:/);
    });
  });

  it('keeps .btn-small at one size too', () => {
    expect(exact(shared, '.btn-small').body).toContain('font-size: 12px');
    rules.filter(rule => rule.context && rule.selector.replace(/\s+/g, ' ') === '.btn-small')
      .forEach(rule => expect(rule.body).not.toMatch(/font-size/));
  });

  it('paints the salon card Explore Salon once, in the same gold, at both widths', () => {
    const base = exact(shared, '.card-book-button');
    expect(base).toBeTruthy();
    const body = base.body;
    // The filled gold pill, the black label, the app's 12 Medium type. The fill is FLAT — the gradient
    // was removed on the client's instruction, so the same colour is printed
    // whether or not the button is hovered.
    expect(body).toContain('background: var(--gold)');
    expect(body).not.toContain('gradient');
    expect(body).toContain('color: var(--black)');
    expect(body).toContain('border-radius: 999px');
    expect(body).toContain('font-size: 12px');
    expect(body).toContain('font-weight: var(--weight-medium)');
    expect(body).toContain('min-height: 34px');

    // A breakpoint may widen it; it may not recolour or re-type it.
    rules.filter(rule => rule.context && /card-book-button/.test(rule.selector)).forEach(rule => {
      expect(rule.body).not.toMatch(/background|color:|border-radius|font-size|font-weight|box-shadow|min-height/);
    });
  });

  it('keeps the closed salon button an outline at both widths', () => {
    // The #86 rule: a closed salon's CTA is the Logout pill — gold border, gold
    // words, nothing behind them — and there is exactly one of those rules.
    const closed = shared.filter(rule => /\.card-book-button\.disabled/.test(rule.selector));
    expect(closed).toHaveLength(1);
    expect(closed[0].body).toContain('color: var(--gold)');
    expect(closed[0].body).toContain('background: transparent');
    rules.filter(rule => rule.context && /\.card-book-button/.test(rule.selector))
      .forEach(rule => expect(rule.body).not.toMatch(/background|color:|border-color|font-size|min-height/));
  });

  it('paints the shop ADD button once, filled, at both widths', () => {
    const base = exact(shared, '.shop-add-button');
    expect(base).toBeTruthy();
    const body = base.body;
    expect(body).toContain('background: var(--gold)');
    expect(body).not.toContain('gradient');
    expect(body).toContain('color: var(--black)');
    // The app's ADD is a 14 SemiBold label on the gold block.
    expect(body).toContain('font-size: 14px');
    expect(body).toContain('min-height: 34px');
    // The gold-wash outline it used to be on a laptop is gone.
    expect(body).not.toContain('var(--gold-wash)');

    rules.filter(rule => rule.context && /shop-add-button/.test(rule.selector)).forEach(rule => {
      expect(rule.body).not.toMatch(/background|color:|border-radius|font-size|font-weight|box-shadow|min-height/);
    });
  });

  it('gives the customer Logout one treatment at every width', () => {
    const base = exact(shared, '.customer-logout');
    expect(base).toBeTruthy();
    const body = base.body;
    // The outline is the one hairline; the gold is in the words.
    expect(body).toContain('border: 1px solid var(--line)');
    expect(body).toContain('color: var(--gold)');
    expect(body).toContain('background: transparent');
    expect(body).toContain('border-radius: 999px');
    expect(body).toContain('font-size: 14px');

    // It used to be a red #f27b74 block on a laptop and a gold pill on a phone.
    rules.filter(rule => rule.context && /customer-logout/.test(rule.selector))
      .forEach(rule => expect(rule.body).not.toMatch(/background|color:|border|font-size/));
  });
});
