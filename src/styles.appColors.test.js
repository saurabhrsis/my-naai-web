import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The app's palette, screen by screen.
//
// "in Salon card, Font Color of address is different in app and we implement
// different in web. Same for TopHeader subheading 'Look Good feel great',
// QuickAccess tab font color…" → "we don't have to make all white … #9AA1A3"
// → "Fix same font and border color issue in Salon details, Product details,
// Booking flow all screen. Booking Tabs, Queue, we need same like app. we have
// lighter grey in app but in web we use all white, thats the main issue."
//
// The app paints four text values, and this suite pins which rule gets which:
//
//   #ffffff  the reading line — a name, a heading, a price, the tab you are on
//   #c6cbcc  body copy — a sentence, a value in a label/value pair, a tag, a
//            seller line, a product description
//   #9aa1a3  captions and labels — a `dt`, a sub-label under a value, an
//            address, the tagline, a placeholder
//   #f1b96c  gold — every icon, the accent words, the filled CTA
//
// The rules are written with the tokens (`--white`, `--muted-light`, `--dim`,
// `--gold`), so the assertions resolve the token to its value: a rule may say
// `--dim` or `--muted` (the same caption grey) and still pass, but it cannot
// drift to another step.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rootBody = /:root\s*\{([\s\S]*?)\n\}/.exec(css)[1];
const token = name => {
  const match = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(rootBody);
  return match ? match[1].trim() : '';
};
const resolve = value => value.replace(/var\((--[a-z-]+)\)/g, (whole, name) => token(name) || whole);

// The base declaration for a selector — later media blocks restyle the same
// selector, and the colours here are set once, outside every breakpoint.
const rule = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = pattern.exec(css);
  return match ? match[2] : '';
};
const colour = selector => {
  const match = /color:\s*([^;]+)/.exec(rule(selector));
  return match ? resolve(match[1].trim()) : '';
};

const WHITE = '#ffffff';
const BODY = '#c6cbcc';
const LABEL = '#9aa1a3';
const GOLD = '#f1b96c';

describe('the four text steps exist as tokens', () => {
  it('declares white, the body grey, the label grey and gold', () => {
    expect(token('--white')).toBe(WHITE);
    expect(token('--muted-light')).toBe(BODY);
    expect(token('--muted')).toBe(LABEL);
    expect(token('--dim')).toBe(LABEL);
    expect(token('--gold')).toBe(GOLD);
  });
});

describe('the home screen', () => {
  it('keeps the tagline and the address on the label grey', () => {
    expect(colour('.brand-tagline')).toBe(LABEL);
    expect(colour('.salon-address')).toBe(LABEL);
  });

  it('draws the quick actions as gold glyphs over body-grey labels', () => {
    expect(colour('.home-app-tiles button')).toBe(BODY);
    expect(resolve(rule('.home-app-tile-icon'))).toContain(GOLD);
    expect(rule('.home-app-tile-icon')).toContain('border: 1px solid var(--line)');
    expect(rule('.home-app-tile-icon')).toContain('background: var(--black)');
  });

  it('gives the hero gold words on its button and body copy under it', () => {
    expect(colour('.home-app-hero-cta')).toBe(GOLD);
    expect(colour('.home-app-hero-copy p')).toBe(BODY);
    expect(colour('.home-app-hero-copy h2')).toBe(WHITE);
    expect(colour('.home-app-hero-copy h2 em')).toBe(GOLD);
  });

  it('draws the salon card pin gold and its words on the label grey', () => {
    expect(css).toMatch(/\.salon-address svg \{[^}]*color: var\(--gold\)/);
    expect(rule('.salon-card h3')).not.toContain('var(--dim)');
    expect(rule('.home-app-section-head h2')).not.toContain('var(--dim)');
    expect(css).toMatch(/\.mobile-nav button\.active\s*\{[^}]*color:\s*var\(--gold\)/);
  });
});

describe('the bottom bar', () => {
  // "check color of Bottom navigation icon and tab color. is exactly Same like
  // app" — in the app the active tab is #f1b96c (measured 241,185,105 on its
  // home screen) for BOTH the glyph and the label, every other tab is
  // #ffffff, and both states are flat: no glow behind the active glyph.
  it('paints the tab you are on gold and the rest white', () => {
    expect(colour('.mobile-nav button')).toBe(WHITE);
    expect(colour('.mobile-nav button.active')).toBe(GOLD);
    // Same weight for both states: one colour apart, not one size apart.
    expect(rule('.mobile-nav button.active')).toContain('font-weight: var(--weight-body)');
  });

  it('draws both states flat, with no halo and no lift', () => {
    const nav = css.split('\n').filter(line => line.includes('mobile-nav')).join('\n');
    expect(nav).not.toContain('drop-shadow');
    expect(nav).not.toContain('translateY');
  });
});

describe('salon details', () => {
  it('sets the address in grey under a gold pin', () => {
    expect(colour('.detail-location')).toBe(LABEL);
    expect(css).toMatch(/\.detail-location svg:first-child \{[^}]*color: var\(--gold\)/);
  });

  it('sets every sub-label and caption on the label grey', () => {
    ['.detail-status-line', '.detail-stat-grid small', '.detail-info-copy small',
      '.detail-service-copy small', '.detail-days-block > small', '.detail-barber-card > span',
      '.detail-empty-note', '.detail-info-chev', '.detail-location svg:last-child',
      '.wait-copy, .salon-hours-copy'].forEach(selector => {
      expect(colour(selector), selector).toBe(LABEL);
    });
  });

  it('keeps the value under a label white', () => {
    expect(colour('.detail-info-copy strong')).toBe(WHITE);
  });
});

describe('the booking flow', () => {
  it('sets every label and caption on the label grey', () => {
    ['.booking-ident p', '.booking-fact dt', '.sticky-continue span, .schedule-total span',
      '.schedule-pay-copy small', '.schedule-pay-note', '.booking-review-salon small',
      '.booking-review-place', '.booking-review-rows span', '.booking-review-total span',
      '.booking-review-pay p', '.booking-review-fineprint'].forEach(selector => {
      expect(colour(selector), selector).toBe(LABEL);
    });
  });

  it('sets the values and body copy on the body grey, not on a second white', () => {
    ['.booking-fact dd', '.schedule-pay-icon', '.booking-review-pay > svg'].forEach(selector => {
      expect(colour(selector), selector).toBe(BODY);
    });
    expect(colour('.booking-review-rows strong')).toBe(WHITE);
  });

  it('keeps the tab you are on the gold one, and the rest on the label grey', () => {
    expect(colour('.booking-tabs button')).toBe(LABEL);
    expect(rule('.booking-tabs button.active')).toContain('background: var(--gold)');
  });
});

describe('the queue', () => {
  it('sets its supporting copy on the greys', () => {
    ['.queue-when', '.queue-urgency', '.queue-fact small', '.queue-group-heading span'].forEach(selector => {
      expect(colour(selector), selector).toBe(LABEL);
    });
    expect(rule('.queue-urgency-now')).toContain('background: var(--gold)');
  });
});

describe('product details', () => {
  it('sets the tag, the seller, the old price and the description on the greys', () => {
    expect(colour('.shop-detail-tag')).toBe(BODY);
    expect(colour('.shop-detail-seller')).toBe(LABEL);
    expect(colour('.shop-detail-price-row s')).toBe(LABEL);
    expect(colour('.shop-detail-card p')).toBe(BODY);
  });

  it('keeps the name and the price white', () => {
    expect(colour('.shop-detail-name')).toBe(WHITE);
    expect(colour('.shop-detail-price-row strong')).toBe(WHITE);
  });
});

describe('the shop follows the same ladder', () => {
  it('puts the captions in the label grey', () => {
    expect(colour('.shop-filter-label')).toBe(LABEL);
    expect(colour('.shop-card-salon')).toBe(LABEL);
    expect(colour('.shop-count-line')).toBe(LABEL);
    expect(colour('.search-field input::placeholder')).toBe(LABEL);
  });

  it('keeps the product name and price white, and the accents gold', () => {
    expect(colour('.shop-card-body h3')).toBe(WHITE);
    expect(colour('.shop-card-price-row strong')).toBe(WHITE);
    expect(rule('.shop-add-button')).toContain('background: var(--gold)');
    expect(rule('.shop-card-rating svg')).toContain('var(--gold)');
    expect(rule('.shop-card:hover')).toContain('border-color: var(--line)');
    expect(rule('.shop-card:hover')).not.toContain('110, 209, 158');
  });
});

describe('the borders on those screens', () => {
  it('uses the one 1px hairline, with red and green kept for status', () => {
    const screens = ['.detail-hero', '.detail-info-card', '.detail-service-row', '.detail-hours-card',
      '.booking-card', '.booking-tabs button', '.booking-review-pay', '.queue-card', '.queue-urgency',
      '.shop-detail-card', '.shop-detail-tag', '.schedule-pay-option', '.shop-pay-option'];
    screens.forEach(selector => {
      const block = rule(selector);
      if (!/border/.test(block)) return;
      const declared = (block.match(/border(?:-[a-z]+)?:\s*[^;]+/g) || []).join(' ');
      expect(declared, selector).not.toContain('1.5px');
      expect(declared, selector).not.toContain('rgba(242');
      expect(declared, selector).not.toContain('rgba(110');
    });
  });
});
