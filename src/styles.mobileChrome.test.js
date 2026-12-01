import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// Two reported breakages, both from the interface growing underneath controls
// that were written against an older set of numbers.
//
//  1. "when Salon name is larger then book button getting half hide" — the
//     phone card is a fixed-height box, so once the open/closed + distance row
//     moved onto the card the content no longer fitted and the footer, pinned
//     with `margin-top: auto`, was clipped in half.
//  2. "because of new navigation bottom some button are collapsing" — the
//     floating nav got taller when its tabs gained icon circles, but every
//     sticky booking bar still sat at the old 8px-from-the-edge offset, i.e.
//     underneath it.
//
// Both are structural, so they are pinned structurally: the card's children are
// declared un-squeezable, and the bottom clearance comes from one token that is
// measured from the nav itself.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const body = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};
const root = css.slice(css.indexOf(':root'), css.indexOf(':root') + 2600);
// The card's phone rules live in the app-feed block; later 639px blocks only
// touch other screens, so slice from the one that introduces the 146px card.
const phone = css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('height: 146px')));
const bottomPinned = css.slice(css.search(/@media \(max-width: 1023px\) \{\s*\.app-shell:not/));
const rule = selector => {
  const match = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[1] : '';
};

describe('a long salon name can never hide the card buttons', () => {
  it('keeps the heading, the metadata row and the footer at full height', () => {
    // `flex: none` is what stops a two-line name from eating into the button's
    // 32px: only the address is allowed to give way.
    expect(body('.salon-card-heading')).toContain('flex: none');
    expect(body('.salon-card-meta')).toContain('flex: none');
    expect(body('.salon-card-footer')).toContain('flex: none');
    expect(rule('.salon-address')).toContain('flex: 0 1 auto');
  });

  it('reserves room for every line inside the fixed phone card', () => {
    // 9px padding top and bottom + two 14px lines (34) + an 18px pill row + a
    // 13.5px address line + the 32px footer + three 3px gaps ≈ 107px, inside
    // the 146px box: the footer can no longer land outside the card.
    const card = /\.salon-card \{[^}]*height: 146px[^}]*\}/.exec(phone);
    expect(card).not.toBeNull();
    expect(phone).toMatch(/\.card-book-button \{[^}]*min-height: 32px/);
    expect(phone).toMatch(/\.salon-card-footer \{ flex: none; margin-top: auto; \}/);
  });

  it('lets the name wrap to two lines but never to three', () => {
    const title = /\.salon-card h3 \{[^}]*\}/.exec(phone);
    expect(title[0]).toContain('-webkit-line-clamp: 2');
    expect(title[0]).toContain('word-break: break-word');
  });

  it('gives the phone Book now a filled gold pill, not a squeezed outline', () => {
    const cta = /\.card-book-button \{[^}]*\}/.exec(phone)[0];
    expect(cta).toContain('min-height: 32px');
    expect(cta).toContain('linear-gradient(180deg, var(--gold-soft), var(--gold))');
    expect(cta).toContain('border-radius: 999px');
  });
});

describe('bottom-pinned controls clear the floating nav', () => {
  it('derives the clearance from the bar itself', () => {
    expect(root).toContain('--nav-height: 66px');
    expect(root).toContain('--nav-clear: calc(var(--nav-height) + max(9px, var(--safe-bottom)) + 12px)');
  });

  it('pads the scrolling page by the clearance', () => {
    expect(body('.workspace-content')).toContain('max(calc(100px + var(--safe-bottom)), var(--nav-clear))');
  });

  it('lifts a sticky action above the bar, but only where the bar is drawn', () => {
    expect(bottomPinned).not.toBe('');
    for (const selector of ['.sticky-continue', '.schedule-total', '.service-editor-actions', '.editor-actions']) {
      expect(bottomPinned).toContain(selector);
    }
    // `utility-shell` = the screens the shell draws without the bar (services,
    // schedule, editors). Lifting them there would leave the bar floating in
    // the middle of the screen.
    expect(bottomPinned).toMatch(/\.app-shell:not\(\.utility-shell\) \.editor-actions \{ bottom: var\(--nav-clear\); \}/);
    // The shop cart is a primary route, so its bar always rides above the nav.
    expect(bottomPinned).toMatch(/\.shop-cart-footer,[\s\S]*?bottom: calc\(var\(--nav-height\) \+ max\(9px, var\(--safe-bottom\)\) \+ 6px\)/);
  });

  it('applies the clearance only where the bar exists', () => {
    // The rules live inside the same ≤1023px block that the nav is shown in…
    expect(bottomPinned.startsWith('@media (max-width: 1023px)')).toBe(true);
    // …and the desktop layout has a sidebar and no bottom bar.
    expect(css).toMatch(/@media \(min-width: 1024px\) \{[\s\S]*?\.mobile-nav \{ display: none; \}/);
  });
});

describe('the booking checkout actions stay one line', () => {
  it('gives Back only its own width and the primary the rest', () => {
    const actions = body('.booking-review-actions');
    expect(actions).toContain('display: flex');
    // No `nowrap`: a label that is still too wide wraps inside the pill instead
    // of running past its edge (see styles.buttonFit.test.js).
    expect(body('.booking-review-actions .btn')).toContain('min-height: 44px');
    expect(body('.booking-review-actions .btn')).not.toContain('nowrap');
    expect(body('.booking-review-actions .btn-secondary')).toContain('flex: 0 0 auto');
    expect(body('.booking-review-actions .btn:not(.btn-secondary)')).toContain('flex: 1 1 auto');
  });

  it('stacks the sticky booking bars only on a very narrow phone', () => {
    const narrow = /@media \(max-width: 380px\) \{[\s\S]*?\n\}/.exec(bottomPinned.slice(bottomPinned.indexOf('@media (max-width: 380px)')));
    expect(narrow).not.toBeNull();
    expect(narrow[0]).toContain('.sticky-continue');
    expect(narrow[0]).toContain('flex-direction: column');
  });
});
