import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Make login page better, Login page showing blank space in right top corner,
// align it properly."
//
// The right column of the login page used to be a bare black panel: the form
// started wherever flex centring left it, and the right of the first line was
// empty at every width — on a laptop the top-right corner held nothing but the
// radial glow. The form is one card now, opened by a header row with the role
// chip on its right, so there is no corner left to be blank, and the panel no
// longer leans on `justify-content: center` to place it.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

describe('login page — the card and its header', () => {
  it('draws the form as one bordered card that centres itself', () => {
    const card = rule('.auth-form-wrap');
    expect(card).toContain('border: 1px solid var(--line)');
    expect(card).toContain('border-radius: 26px');
    // `margin: auto` places the card in the leftover space instead of a
    // hand-tuned margin on every breakpoint.
    expect(card).toMatch(/margin:\s*auto\b/);
    expect(card).toContain('max-width: 500px');
  });

  it('pins the card to the top of a phone so nothing above a tap moves', () => {
    // The card grows when the browser answers the two permission reads (the
    // rows are 122px). While it was centred, that growth moved the whole card
    // — and "Browse salons" at its top — ~60px up a moment after the page drew,
    // under the thumb already reaching for the link. The phone block aligns it
    // to the panel's own padding instead, so a late row grows downwards.
    const phone = css.slice(css.indexOf('@media (max-width: 639px)'));
    expect(phone).toContain('.auth-form-wrap { margin: 0 0 auto; }');
    // …and the link itself is a real, thumb-sized target.
    expect(css).toMatch(/\.login-back \{[^}]*min-height: 40px/);
    expect(css).toMatch(/\.login-back \{[^}]*touch-action: manipulation/);
    expect(css).toMatch(/\.login-back \{[^}]*text-decoration: none/);
  });

  it('fills the top-right corner with the role chip', () => {
    const head = rule('.login-card-head');
    expect(head).toContain('justify-content: space-between');
    expect(head).toContain('align-items: center');
    // In the header the chip carries no stacked margin of its own.
    expect(rule('.login-card-head .login-hero-badge')).toContain('margin: 0');
  });

  it('no longer centres a bare form on the panel', () => {
    const panel = rule('.auth-form-panel');
    expect(panel).not.toContain('justify-content: center');
    expect(panel).toContain('min-height: var(--viewport-height)');
  });

  it('keeps the terms line under the card, not inside it', () => {
    const legal = rule('.auth-legal');
    expect(legal).toContain('margin: 0 auto');
    expect(legal).not.toContain('margin: auto auto 0');
  });

  it('fits brand and chip on the narrowest phones instead of wrapping', () => {
    const small = css.slice(css.indexOf('@media (max-width: 379px)'));
    expect(small).toContain('.login-card-head .login-hero-badge { padding: 5px 8px; font-size: 11px; }');
    expect(small).toContain('.auth-form-wrap { padding: 16px; border-radius: 22px; }');
  });
});

// "make Customer and Salon partner button circular like My booking and booking
// request tabs in customer side". The switch used to be a grey panel with a
// solid gold rectangle in it — a different shape and a different weight of
// gold from the two tab pills the customer already knows. It is now the same
// control as `.booking-mode-switch`: two equal 999px pills, the chosen one lit
// with a gold hairline and gold wash.
describe('login page — the role pills', () => {
  it('is a bare row of two equal pills, not a filled panel', () => {
    const wrap = rule('.role-switch');
    expect(wrap).toContain('display: flex');
    expect(wrap).toContain('gap: 8px');
    expect(wrap).not.toContain('background: var(--panel)');
    expect(wrap).toContain('background: transparent');
    expect(wrap).toContain('border: 0');
  });

  it('makes each role button a circular pill that splits the row evenly', () => {
    const button = rule('.role-switch button');
    expect(button).toContain('border-radius: 999px');
    expect(button).toContain('flex: 1 1 0');
    expect(button).toContain('min-height: 44px');
    expect(button).toContain('border: 1px solid var(--line)');
    expect(button).toContain('color: var(--muted)');
    // Long labels wrap inside the pill rather than being clipped.
    expect(button).toContain('white-space: normal');
  });

  it('lights the chosen pill the same way the customer tabs do', () => {
    const active = rule('.role-switch button.active');
    // The chosen role is gold type inside a gold-edged black pill: the wash it
    // used to wear is the brown tint the client called mehandi.
    expect(active).toContain('border-color: rgba(241, 185, 108, .55)');
    expect(active).toContain('color: var(--gold)');
    expect(active).toContain('background: var(--black)');
    expect(active).not.toContain('gold-wash');
    expect(active).toContain('font-weight: 600');
    // The old look filled the pill solid gold with black text.
    expect(active).not.toContain('background: var(--gold)');
    expect(active).not.toContain('color: #111');
  });

  it('tightens the pills rather than wraps a word on a narrow phone', () => {
    expect(css).toContain('@media (max-width: 420px)');
    expect(css).toContain('.role-switch button { gap: 5px; padding: 7px 9px; font-size: 12px; }');
    expect(css).toContain('.role-switch button svg { width: 14px; height: 14px; }');
  });
});
