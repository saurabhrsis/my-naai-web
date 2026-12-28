import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Make website responsive for app website, specially tablet and laptop — fit
// proper according to device, font and other things properly according to
// devices."
//
// The phone design is the source of truth, so the device pass changes what the
// device gives you, not the screens: the type ladder steps up at a laptop and
// again on a wide monitor, and every screen that reads as a column sits on one
// centred rail instead of hugging the left edge of a 1200px window. Two
// leftovers are fixed with it — the 100px of black reserved at the foot of every
// screen for a bottom nav that is not drawn from 1024px up, and the cards capped
// at 800/850px with nothing on their right.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const READERS = [
  '.bookings-screen',
  '.history-screen',
  '.notifications-screen',
  '.account-screen',
  '.salon-account-screen',
  '.salon-queue-screen',
  '.subscription-screen',
  '.shop-orders-screen',
  '.shop-cart-screen',
  '.services-screen',
  '.schedule-screen',
];

// The device-fit block is the last section of the file, one per tier.
const wideAt = css.lastIndexOf('@media (min-width: 1440px)');
const laptopAt = css.lastIndexOf('@media (min-width: 1024px)', wideAt);
const laptop = css.slice(laptopAt, wideAt);
const wide = css.slice(wideAt);

const rule = (source, selector) => {
  const body = new RegExp(`(^|[{}])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(source);
  return body ? body[2].replace(/\s+/g, ' ').trim() : '';
};

describe('the app fits the device it is opened on', () => {
  it('stops reserving the phone nav clearance once the nav is gone', () => {
    // The bottom tab bar is hidden from 1024px up, but the page kept paying for
    // it: every laptop screen ended in a band of empty black.
    expect(rule(laptop, '.workspace-content')).toContain('padding-bottom: max(36px, var(--safe-bottom))');
    expect(css.slice(css.indexOf('@media (min-width: 1024px)'))).toContain('.mobile-nav { display: none; }');
  });

  it('puts the column screens on one centred rail', () => {
    // `.screen` is what centres them — the rail is a max-width, not a margin.
    expect(css).toMatch(/\.screen \{[^}]*margin: 0 auto/);
    for (const screen of READERS) {
      expect(laptop, `${screen} on a laptop`).toContain(screen);
      expect(wide, `${screen} on a wide monitor`).toContain(screen);
    }
    // Laptop 900px, wide 980px: the rail grows with the monitor, once.
    expect(laptop).toContain('max-width: 900px');
    expect(laptop).not.toContain('max-width: 980px');
    expect(wide).toContain('max-width: 980px');
  });

  it('lets the cards inside the rail fill it', () => {
    // 670/800/850px caps were phone-sized; inside a rail they only re-created
    // the left-hugging column the rail exists to remove.
    for (const selector of ['.booking-card', '.queue-card', '.history-card', '.notification-card', '.account-card', '.plan-grid']) {
      expect(laptop, `${selector} keeps a cap`).toContain(selector);
    }
    // One grouped release rule, and the cards that need it are all in it.
    expect(laptop).toContain('.plan-grid,\n  .plan-benefits');
    expect(laptop.match(/max-width: none/g).length).toBe(1);
  });

  it('steps the type ladder once per tier and never re-types a button', () => {
    expect(laptop).toContain(':root { --text-micro: 12px; --text-fine: 13px; --text-small: 14px; --text-body: 16px; }');
    expect(wide).toContain(':root { --text-micro: 13px; --text-fine: 14px; --text-small: 15px; --text-body: 17px; }');
    // Headings take their own step: the page title used to *shrink* to 25px on
    // a 1024px laptop (a 1.9vw clamp under a 30px tablet rule).
    expect(rule(laptop, '.page-header-leading h1')).toContain('clamp(28px, 2.1vw, 34px)');
    expect(rule(wide, '.page-header-leading h1')).toContain('clamp(30px, 2vw, 36px)');
    expect(rule(laptop, '.section-heading h2')).toContain('font-size: 22px');
    // The service picker spends the rail on a third column.
    expect(rule(laptop, '.select-service-grid')).toContain('repeat(3, minmax(0, 1fr))');
    // A button label stays the app's 14px SemiBold at every size — the client
    // called the per-breakpoint re-typing "the font is different".
    expect(rule(laptop, '.btn')).toBe('');
    expect(rule(wide, '.btn')).toBe('');
  });

  it('gives the tablet room without re-typing it', () => {
    // 640–1023px is one tier and it is the tablet one: the rooms around the
    // content grow, the ladder that a held-close screen reads stays put.
    const tabletSource = css.slice(css.lastIndexOf('@media (min-width: 640px) and (max-width: 1023px)'));
    expect(tabletSource).not.toBe('');
    expect(rule(tabletSource, '.booking-card')).toContain('padding: 19px');
    expect(rule(tabletSource, '.notification-card')).toContain('padding: 16px 17px');
    // No font-size in the tablet tier: a tablet is held like a phone.
    expect(tabletSource.slice(0, tabletSource.indexOf('@media', 10))).not.toContain('font-size');
    // The plan picker's 670px column centres instead of hugging one side.
    expect(tabletSource).toContain('.plan-grid,');
    expect(tabletSource).toContain('margin-right: auto; margin-left: auto;');
  });

  it('leaves the phone layout untouched', () => {
    // Nothing here may appear in a max-width block: the pass is additive, and a
    // phone must keep the layout its own guards pin.
    const phoneBlocks = [...css.matchAll(/@media \(max-width: \d+px\) \{([\s\S]*?)\n\}/g)].map(([, body]) => body);
    for (const body of phoneBlocks) expect(body).not.toContain('max-width: 900px');
  });
});
