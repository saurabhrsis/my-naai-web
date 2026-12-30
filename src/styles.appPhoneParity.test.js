import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "In mobile App has to be implemented same in web — we have to make app and web
// in mobile view same." These are the phone-frame pieces of the client's app
// screens that the website did differently: the filter's place in the top bar,
// the hamburger the app does not have on its tab screens, the four tiles' bare
// line art, and the Profile card's app shape (no page title, no captions).
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const phone = () => css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.home-app-tiles { display: grid')));

describe('the phone frame is the app', () => {
  it('puts the Male / Female pill in the top bar, not inside the search row', () => {
    const block = phone();
    // The app's bar: wordmark, the pill, the bell. The row's copy is the same
    // control (same store) and is simply not drawn at this width, so the search
    // field gets the whole line.
    expect(block).toContain('.home-search-row > .gender-toggle { display: none; }');
    expect(block).toMatch(/\.bar-gender \{ display: flex;/);
    const pill = /\.bar-gender \.gender-toggle \{([^}]*)\}/.exec(block)[1];
    expect(pill).toContain('height: 40px');
    expect(pill).toContain('border-radius: 999px');
    // Two words, the app's, not two symbols.
    const button = /\.bar-gender button \{([^}]*)\}/.exec(block)[1];
    expect(button).toContain('font-size: 12px');
    expect(button).toContain('min-height: 32px');
    // The chosen one is gold inside its own ring; the other is plain white.
    expect(block).toMatch(/\.bar-gender button\.active \{[^}]*color: var\(--gold\)/);
    expect(block).toMatch(/\.bar-gender button:not\(\.active\) \{[^}]*color: var\(--white\)/);
    // …and outside a phone the bar never draws it: the website's switch beside
    // the field is the one control from 640px up.
    expect(css).toMatch(/(?:^|\n)\.bar-gender \{ display: none; \}/);
  });

  it('hides the hamburger exactly where the bottom bar navigates', () => {
    // The app has no menu button on its four tab screens — the bar under the
    // thumb is the navigation. On a utility screen the bottom bar is not drawn,
    // so the menu stays: it is the only way out.
    expect(phone()).toContain('.mobile-shell-bar.bar-with-tabs .mobile-menu-button { display: none; }');
  });

  it('draws the four quick actions as the app does: bare line art', () => {
    const icon = /\.home-app-tile-icon \{([^}]*)\}/.exec(phone())[1];
    expect(icon).toContain('width: 24px');
    expect(icon).toContain('color: var(--white)');
    expect(icon).toContain('border: 0');
    expect(icon).not.toContain('gold');
    expect(phone()).toMatch(/\.home-app-tiles button \{[^}]*font-size: 12px/);
  });

  it('opens Profile the way the app does: the card, and no title above it', () => {
    const block = phone();
    // The bottom bar already says Profile; the app prints no heading.
    expect(block).toContain('.account-screen > .page-header { display: none; }');
    // The card is centred on a phone, and the menu is a label and a chevron.
    expect(block).toContain('.customer-profile-card {');
    expect(block).toContain('.account-menu-row small { display: none; }');
    expect(block).toMatch(/\.account-menu-row strong \{[^}]*font-size: 15px/);
    // No grey disc around the gold icon: the app's rows are bare line art.
    const icon = /\.account-menu-icon \{([^}]*)\}/.exec(block)[1];
    expect(icon).toContain('background: none');
    expect(icon).toContain('box-shadow: none');
  });
});
