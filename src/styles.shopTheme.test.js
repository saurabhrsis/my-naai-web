import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Make Shop Tab better and align it properly with our color combinations. also
// when we add some item in cart we are getting green strip in shop tab that
// strip not better in mobile device. make it better."
//
// The shop came with its own emerald accent: a solid green cart bar across the
// bottom of the phone, green ADD buttons, a green rating chip, a green discount
// badge. My Naai's palette is near-black and gold, so the shop is on that
// palette now — the cart bar is the app's own card with one gold pill for the
// action, and the interactive accents (ADD, stepper, badge, rating, count,
// focus rings) are gold instead of green. Green is kept for status only
// (in stock, free delivery, order success), where it means something.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// The base declaration for a selector — later media blocks restyle the same
// selectors for a phone, and those are asserted one by one below.
const rule = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = pattern.exec(css);
  return match ? match[2] : '';
};

describe('the shop tab on the My Naai palette', () => {
  it('draws the cart strip as the app card, not a green bar', () => {
    const bar = rule('.shop-cart-bar');
    expect(bar).not.toContain('var(--shop-green)');
    expect(bar).toContain('border: 1px solid var(--line)');
    expect(bar).toContain('border-radius: 16px');
    // The action is one gold pill, not the whole bar.
    const cta = rule('.shop-cart-bar-cta');
    expect(cta).toContain('background: var(--gold)');
    expect(cta).toContain('min-height: 40px');
    expect(cta).toContain('border-radius: 999px');
    // And the bag reads in the accent colour.
    expect(rule('.shop-cart-bar-left > svg')).toContain('color: var(--gold)');
  });

  it('puts the interactive accents in gold', () => {
    // ADD is a FLAT gold fill with a black label at every width — the laptop
    // used to draw it as an outline while the phone filled it.
    expect(rule('.shop-add-button')).toContain('background: var(--gold)');
    expect(rule('.shop-add-button')).toContain('color: var(--black)');
    expect(rule('.shop-add-button')).not.toContain('gradient');
    expect(rule('.shop-add-button')).not.toContain('var(--shop-green)');
    expect(rule('.shop-stepper')).not.toContain('var(--shop-green)');
    expect(rule('.shop-header-count')).toContain('background: var(--gold)');
    expect(rule('.shop-rating')).toContain('color: var(--gold)');
    expect(rule('.shop-off-badge')).toContain('background: var(--gold)');
    expect(rule('.shop-search:focus-within')).toContain('rgba(241, 185, 108');
  });

  it('keeps green where it is a status, not an accent', () => {
    // In stock, free delivery and order success still read green.
    expect(css).toContain('.shop-detail-tag.in-stock');
    expect(css).toMatch(/\.shop-bill-free \{ color: var\(--green\)/);
    expect(css).toMatch(/\.shop-success-icon \{ color: var\(--green\)/);
  });

  it('sets the cart line in regular weight on one type step', () => {
    // "In 'Your Cart' Screen remove the boldness of product name, align fontsize
    // correctly." The name was an <h3>, so the global heading weight made it
    // 600/bold; it and the two money lines now share `--text-body`, which steps
    // 14 → 16 → 17 with the device instead of a hard pixel size.
    const name = rule('.shop-cart-copy h3');
    expect(name).toContain('font-size: var(--text-body)');
    expect(name).toContain('font-weight: var(--weight-body)');
    expect(name).not.toContain('font-weight: 600');
    expect(name).not.toContain('font-size: 14px');
    expect(rule('.shop-cart-price-line strong')).toContain('font-size: var(--text-body)');
    expect(rule('.shop-cart-line-total')).toContain('font-size: var(--text-body)');
  });

  it('gives the facet strip the same 44px rhythm as the search field', () => {
    expect(rule('.shop-select-shell select')).toContain('height: 44px');
    expect(css).toContain('.shop-select-shell select { height: 42px;');
    // The facet labels sit on the app's smallest step, 11px, in the app's
    // secondary grey.
    expect(css).toContain('.shop-filter-label { color: var(--muted); font-size: 11px;');
  });
});
