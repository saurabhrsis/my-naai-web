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
    expect(small).toContain('.login-card-head .login-hero-badge { padding: 5px 8px; font-size: 9.5px; }');
    expect(small).toContain('.auth-form-wrap { padding: 16px; border-radius: 22px; }');
  });
});
