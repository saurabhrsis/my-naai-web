import { readFileSync, existsSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The client's list, as guards. Each block names the sentence it implements, so
// a later restyle that undoes one of them fails here instead of in a screenshot
// review three releases later.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
const shopSource = readFileSync(`${process.cwd()}/src/components/ShopScreen.jsx`, 'utf8');

const token = name => {
  const root = /(^|\})\s*:root\s*\{([^}]*)\}/.exec(css);
  const value = root && new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(root[2]);
  return value ? value[1].trim() : '';
};
// A selector can be declared more than once (base rule, then a breakpoint), so
// every body is collected and the assertion says which one it means.
const bodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(css))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};
const body = selector => bodies(selector)[0] || '';
const some = (selector, needle) => bodies(selector).some(text => text.includes(needle));
// Every block of a media query, from its opening brace to its matching close.
// The stylesheet grew one `max-width: 639px` block per feature, so this collects
// them all rather than trusting the first.
const media = query => {
  const blocks = [];
  let from = 0;
  for (;;) {
    const start = css.indexOf(`@media (${query}) {`, from);
    if (start === -1) return blocks.join('\n');
    let depth = 0;
    for (let i = css.indexOf('{', start); i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          blocks.push(css.slice(start, i + 1));
          from = i + 1;
          break;
        }
      }
    }
  }
};

describe('2 — the entrance logo is smaller and aligned, the artwork untouched', () => {
  it('draws the entrance mark at the header size, not the 46px hero size', () => {
    // The base mark stays 46px for the places that want a hero lockup; only the
    // entrance (login card, mobile auth header, registration back link) shrinks.
    expect(body('.brand-mark')).toContain('width: 46px');
    expect(some('.login-card-head .brand-mark, .mobile-auth-brand .brand-mark', 'width: 32px')).toBe(true);
    expect(body('.registration-back .brand-mark')).toContain('width: 32px');
    expect(body('.registration-back .brand-mark')).toContain('height: 32px');
  });

  it('aligns the mark with the role chip instead of floating it', () => {
    expect(body('.login-card-head .brand, .mobile-auth-brand .brand')).toContain('align-items: center');
    expect(body('.registration-back .brand')).toContain('align-items: center');
  });

  it('never swaps the artwork itself — no new asset, no filter that redraws it', () => {
    expect(css).not.toMatch(/\.login-card-head[^{]*\{[^}]*filter:/);
    expect(body('.brand-mark')).not.toContain('filter');
  });
});

describe('3 — the app’s branding sits where the website’s does', () => {
  it('uses the site header’s four-sided spacing and 14px gutter', () => {
    const bar = body('.mobile-shell-bar');
    expect(bar).toContain('calc(9px + var(--safe-top))');
    expect(bar).toContain('max(14px, var(--safe-right))');
    expect(bar).toContain('max(14px, var(--safe-left))');
    expect(bar).toMatch(/\s9px\s/);
    expect(body('.site-navbar')).toContain('calc(9px + var(--safe-top))');
    expect(body('.site-navbar')).toContain('max(14px, var(--safe-right))');
  });

  it('keeps the app mark the same size as the site mark', () => {
    expect(body('.mobile-shell-bar .brand-mark')).toContain('width: 34px');
    expect(body('.site-navbar .brand-mark')).toContain('width: 34px');
  });
});

describe('4 — air between the top section and the search bar', () => {
  it('opens the gap below the topline at both widths', () => {
    expect(body('.home-topline')).toContain('margin-bottom: 17px');
    expect(some('.home-topline', 'margin-bottom: 30px')).toBe(true);
    expect(some('.home-topline', 'margin-bottom: 32px')).toBe(true);
    // 30px is the tablet reading and 32px the desktop one, in that order.
    const margins = bodies('.home-topline').join(' | ');
    expect(margins.indexOf('30px')).toBeLessThan(margins.indexOf('32px'));
  });
});

describe('4b — phone: a small gap, not a band of black', () => {
  // The client revised point 4 for phones: "decrease the space above the search
  // bar, we just need a small gap between top header and searchbar in mobile
  // screen". The website shell's 14px gutter (17px in the app) plus this band's
  // own 12px made 26–29px; the screen now starts 8px higher and the band keeps
  // 4px, which measures 10px (website) and 13px (app) at 390px.
  const phone = media('max-width: 639px');

  it('pulls the phone home screen up under the header', () => {
    expect(phone).toContain('.home-screen { margin-top: -8px; }');
  });

  it('keeps only a token padding above the search bar on the band itself', () => {
    expect(phone).toContain('.home-hero-band { padding-top: 4px; }');
    // …and the band's other sides stay as they were for the card edges.
    expect(phone).toContain('padding: 12px 0;');
  });

  it('leaves the tablet and desktop gap alone — that one was meant to open', () => {
    // The pull-up exists once, inside the phone block: no wider breakpoint and
    // no base rule lifts the screen.
    expect(css.split('.home-screen { margin-top: -8px; }').length - 1).toBe(1);
    expect(bodies('.home-topline').join(' ')).toContain('margin-bottom: 30px');
    expect(bodies('.home-topline').join(' ')).toContain('margin-bottom: 32px');
    expect(body('.home-hero-band')).not.toContain('padding-top: 4px');
  });
});

describe('5 — the bottom bar gives its four tabs room (counts unchanged)', () => {
  it('separates the tabs instead of stacking them edge to edge', () => {
    const bar = body('.mobile-nav');
    // The bar's own padding still keeps each tab clear of the 20px corner; the
    // separation between the tabs is the gap.
    expect(bar).toContain('height: 64px');
    expect(bar).toContain('padding: 8px 9px');
    expect(bar).toContain('column-gap: 8px');
    // The grid is still driven by the tab count, not hard-coded.
    expect(bar).toContain('grid-template-columns: repeat(4, minmax(0, 1fr))');
  });

  it('never changes how many tabs either side has', () => {
    const app = readFileSync(`${process.cwd()}/src/App.jsx`, 'utf8');
    const count = name => (app.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`)) || [])[1].split('\n').filter(line => /^\s*\{ name:/.test(line)).length;
    expect(count('USER_NAV')).toBe(4);
    expect(count('SALON_NAV')).toBe(5);
  });
});

describe('7 — the shop reads as a product catalogue', () => {
  it('gives every product photo the app light frame of its own', () => {
    // "In Product Images, white background Like old Make same like old": a
    // product shot sits on the app's `productTile` — the one light surface in
    // the palette — and the card around it stays the flat black.
    expect(token('--product-tile')).toBe('#f4f4f4');
    expect(body('.shop-card-media')).toContain('background: var(--product-tile)');
    expect(body('.shop-card-media')).toContain('aspect-ratio: 1 / 1');
    expect(body('.shop-detail-hero')).toContain('background: var(--product-tile)');
    expect(body('.shop-detail-hero')).toContain('aspect-ratio: 1 / 1');
  });

  it('draws the product name a rung smaller, in the grid and on its own page', () => {
    // "products ka naam andar aur bahar se thode chote kijiye": the card's name
    // stepped from 16 to 14 on the app's ladder, and the product page's name from
    // 20 to 16, so the price leads the card and the photo leads the page.
    // 'Slightly decrease the product name, and manage the category size
    // accordingly' took the card's name one more half-step down (13).
    expect(body('.shop-card-body h3')).toContain('font-size: 13px');
    expect(body('.shop-card-body h3')).toContain('line-height: 17px');
    expect(body('.shop-card-body h3')).toContain('font-weight: var(--weight-medium)');
    // "Product card, category font need same as app": the category/brand line
    // was the only type on the card off the app's ladder — a hard 10px in
    // Regular. It is a LABEL, and the app sets a label on the mini type step in
    // Medium, so it does now too (11 → 12 → 13 → 13 with the device).
    expect(body('.shop-card-salon')).toContain('font-size: var(--text-micro)');
    expect(body('.shop-card-salon')).toContain('font-weight: var(--weight-medium)');
    expect(body('.shop-card-salon')).not.toContain('10px');
    // "Product details page, make product name same": the page's name used to be
    // an <h2> — 600/bold, 16px on a phone and 20px on a laptop — while the card's
    // name is 13px Medium and the cart's is the body step in Regular. A product
    // name is one thing everywhere now: the body step (14 → 15 → 16 → 17 with the
    // device), Medium, no hard pixel size and no bold.
    // "In product card, make Price font Size Same as Category font Size in
    // product card. boldness need same as now." → then "make price, 12 Px,
    // selling price". The selling price is a fixed 12px at every width and
    // keeps its 600; the category stays on the label step in 500.
    expect(body('.shop-card-price-row strong')).toContain('font-size: 12px');
    expect(body('.shop-card-price-row strong')).toContain('font-weight: var(--weight-heading)');
    expect(body('.shop-card-price-row strong')).not.toContain('16px');
    expect(body('.shop-card-salon')).toContain('font-size: var(--text-micro)');
    // …and no breakpoint re-sizes the price either way.
    expect(css).not.toMatch(/\.shop-card-price-row strong \{ font-size: (?!12px)/);
    // "Product details page, make Like app same font Size and font, font Color
    // Same for everything": every line of type on that page is on the app's
    // ladder now, in Poppins (the family `--font-sans` loads, 400/500/600), with
    // the four app text colours. Nothing but the price and the page's own
    // section title may carry a fixed size.
    expect(body('.shop-detail-tag')).toContain('font-size: var(--text-micro)');
    expect(body('.shop-detail-tag')).toContain('font-weight: var(--weight-medium)');
    expect(body('.shop-detail-seller')).toContain('font-size: var(--text-fine)');
    expect(body('.shop-detail-seller')).toContain('color: var(--dim)');
    expect(body('.shop-detail-price-row s')).toContain('font-size: var(--text-body)');
    expect(body('.shop-detail-card h3')).toContain('font-size: var(--text-body)');
    expect(body('.shop-detail-card h3')).toContain('color: var(--white)');
    expect(body('.shop-detail-card p')).toContain('font-size: var(--text-fine)');
    expect(body('.shop-detail-card p')).toContain('color: var(--muted-light)');
    expect(body('.shop-rating')).toContain('font-size: var(--text-micro)');
    // The price is the page's one big number, in the reading white.
    expect(body('.shop-detail-price-row strong')).toContain('color: var(--white)');
    // No breakpoint re-types the page's copy.
    expect(some('.shop-detail-card p', 'font-size: 12px')).toBe(false);
    expect(some('.shop-detail-tag', 'font-size: 11px')).toBe(false);
    // "The product name on the product details screen is 18px with font weight
    // 400 (regular), in white." A flat 18px Regular — not the body step, not
    // Medium, and declared once so no breakpoint can re-type the title.
    expect(body('.shop-detail-name')).toContain('font-size: 18px');
    expect(body('.shop-detail-name')).toContain('font-weight: var(--weight-body)');
    expect(body('.shop-detail-name')).toContain('color: var(--white)');
    expect(body('.shop-detail-name')).not.toContain('var(--weight-medium)');
    expect(body('.shop-detail-name')).not.toContain('600');
    expect(body('.shop-detail-name')).toContain('letter-spacing: 0');
    expect(bodies('.shop-detail-name')).toHaveLength(1);
    expect(some('.shop-detail-name', 'font-size: var(--text-body)')).toBe(false);
    expect(token('--weight-body')).toBe('400');
    // The card keeps its own compact step, one rung under the page's.
    expect(body('.shop-card-body h3')).toContain('font-size: 13px');
    // …and the laptop override that pinned the page's name at 20 is gone.
    expect(css).not.toContain('.shop-detail-name { font-size: 20px; }');
    expect(css).not.toContain('.shop-detail-name { font-size: 16px; }');
  });

  it('lets the photo sit whole inside the frame', () => {
    expect(body('.shop-card-image')).toContain('object-fit: contain');
    expect(body('.shop-card-image')).toContain('padding: 9%');
    expect(body('.shop-detail-hero-image')).toContain('object-fit: contain');
    expect(body('.shop-detail-hero-image')).toContain('padding: 7%');
  });

  it('retires the black backdrop and the colour wash behind the photo', () => {
    expect(body('.shop-card-backdrop')).toContain('display: none');
    expect(body('.shop-card-shade')).toContain('display: none');
    expect(body('.shop-detail-hero-backdrop')).toContain('display: none');
  });

  it('keeps the phone cards 4:3 — a square frame fills the screen with two cards', () => {
    expect(some('.shop-card-media', 'aspect-ratio: 4 / 3')).toBe(true);
  });

  it('has a light placeholder for the light tile, and still keeps the dark one', () => {
    expect(existsSync(`${process.cwd()}/public/assets/brand/product-placeholder-tile.svg`)).toBe(true);
    expect(existsSync(`${process.cwd()}/public/assets/brand/product-placeholder.svg`)).toBe(true);
    expect(shopSource).toContain('/assets/brand/product-placeholder-tile.svg');
    // The dark mark belongs to the dark surfaces (cart, orders, legacy cards).
    const shared = readFileSync(`${process.cwd()}/src/components/SalonScreens.jsx`, 'utf8');
    expect(shared).not.toContain('product-placeholder-tile.svg');
  });
});

describe('8 — an ended plan is greyed, never padlocked', () => {
  it('fades the three closed tabs instead of marking them', () => {
    const locked = body('.sidebar-nav button.plan-locked, .mobile-nav button.plan-locked');
    expect(locked).toContain('color: var(--muted)');
    expect(locked).toContain('opacity: .58');
    expect(css).not.toContain('.plan-lock-mark');
  });

  it('draws the notice on the page black, with no gold and no shadow', () => {
    const mark = body('.subscription-ended-mark');
    // Greyed, not grey: the mark is the black tile with a hairline, and the
    // dimming lives in the muted icon colour rather than in a grey fill.
    expect(mark).toContain('background: var(--card)');
    expect(mark).toContain('border: 1px solid var(--line)');
    expect(mark).toContain('box-shadow: none');
    expect(mark).not.toContain('var(--gold');
    expect(body('.subscription-ended-tab-icon')).not.toContain('var(--gold');
    expect(body('.subscription-ended-list svg')).toContain('color: var(--muted)');
    // The padlock rule is gone, not just unused.
    expect(css).not.toContain('.subscription-ended-tab-lock');
  });
});

describe('9 — the booking-activation page', () => {
  it('is one granite card, on the page black', () => {
    const card = body('.booking-activation-card');
    expect(card).toContain('border: 1px solid var(--line)');
    expect(card).toContain('var(--shadow-1)');
    // No grey fill and no white wash: the card is the page black, its hairline
    // and one black shadow.
    expect(card).toContain('background-color: transparent');
    expect(card).not.toContain('background-image');
  });

  it('keeps the trial button a small, centred, thumb-sized pill', () => {
    const start = body('.booking-activation-start');
    // Sized by its own words and centred under the card ("buttons should not be
    // large, make it according to words") — it used to be a full-width slab.
    expect(start).toContain('width: fit-content');
    expect(start).toContain('margin: 6px auto 0');
    expect(start).toContain('min-height: 44px');
    expect(start).not.toContain('width: 100%');
  });

  it('reads properly on a phone, where the bar takes the bottom', () => {
    const phone = media('max-width: 639px');
    expect(phone).toContain('.booking-activation-card');
    expect(phone).toContain('.booking-activation-card h1');
    expect(body('.booking-activation-screen')).not.toContain('position: fixed');
  });

  it('keeps the client’s words, unedited', () => {
    const screen = readFileSync(`${process.cwd()}/src/components/BookingActivationScreen.jsx`, 'utf8');
    expect(screen).toContain("heading: 'Get More Bookings with MyNaai'");
    expect(screen).toContain("description: 'Start your free trial to make your salon available for online bookings.'");
    expect(screen).toContain("button: 'Start Free Trial'");
  });
});
