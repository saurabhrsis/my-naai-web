import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "in Salon card, Font Color of address is different in app and we implement
// different in web. Same for TopHeader subheading 'Look Good feel great',
// QuickAccess tab font color. Home page all section In app font color, button
// color should be match. Same in product Tab, search filter, product card."
// then: "we don't have to make all white, Make exact color Like app. its not all
// font are white. you have change quickaccess tab icon too. fix that too … #9AA1A3"
//
// Read off the app's Home screen, the type is three steps, not two:
//
//   white  #ffffff  the thing you are reading — the brand name, a section
//                   heading, a salon's name, the distance chip, an inactive tab
//   grey   #9aa1a3  the line under it — the tagline, a quick action's label, the
//                   hero's sentence, the address on a salon card, a placeholder
//   gold   #f1b96c  the accents — every icon (bell, quick action, pin, distance
//                   arrow, active tab), the words "Your Choice" / "Explore now",
//                   and the filled CTA
//
// Painting all of it white flattened that ladder; painting all of it gold was
// the other error the client had already rejected. This suite pins all three.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// The base declaration for a selector — later media blocks restyle the same
// selector, and those are asserted on their own below.
const rule = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm');
  const match = pattern.exec(css);
  return match ? match[2] : '';
};

describe('the home screen is the app’s three text steps', () => {
  it('keeps the top bar tagline on the grey step', () => {
    expect(rule('.brand-tagline')).toContain('color: var(--muted)');
  });

  it('draws the quick actions as gold glyphs with grey labels', () => {
    // "QuickAccess tab font color" is the label; the icon was changed to white
    // and had to go back: "you have change quickaccess tab icon too. fix that
    // too." Gold glyph in a hairline ring, grey label under it — the app.
    expect(rule('.home-app-tiles button')).toContain('color: var(--muted)');
    const icon = rule('.home-app-tile-icon');
    expect(icon).toContain('color: var(--gold)');
    expect(icon).toContain('border: 1px solid var(--line)');
    expect(icon).toContain('background: var(--black)');
  });

  it('gives the hero gold words on its button and grey body copy', () => {
    expect(rule('.home-app-hero-cta')).toContain('color: var(--gold)');
    expect(rule('.home-app-hero-copy p')).toContain('color: var(--muted)');
    expect(rule('.home-app-hero-copy h2')).toContain('color: var(--white)');
    expect(rule('.home-app-hero-copy h2 em')).toContain('color: var(--gold)');
  });

  it('sets the salon card address in grey under a gold pin', () => {
    const address = rule('.salon-address');
    expect(address).toContain('color: var(--muted)');
    expect(address).not.toContain('var(--gold)');
    // The pin is a glyph, so it is gold — in the phone block and only there.
    expect(css).toMatch(/\.salon-address svg \{[^}]*color: var\(--gold\)/);
  });

  it('keeps the reading lines white', () => {
    // A section heading and a salon's name take the body's white — they set no
    // colour of their own, which is exactly why they must not pick one up.
    const head = rule('.home-app-section-head h2');
    expect(head).not.toContain('var(--gold)');
    expect(head).not.toContain('var(--muted)');
    expect(rule('.salon-card h3')).not.toContain('var(--muted)');
    expect(css).toMatch(/\.mobile-nav button\.active\s*\{[^}]*color:\s*var\(--gold\)/);
  });
});

describe('salon details, product details and the booking flow', () => {
  // "Fix same font and border color issue in Salon details, Product details,
  // Booking flow all screen. Booking Tabs, Queue, we need same like app. we
  // have lighter grey in app but in web we use all white, thats the main issue."
  it('sets a salon page in grey words with gold glyphs', () => {
    // The address used to be all gold; it is the card's address one size up.
    expect(rule('.detail-location')).toContain('color: var(--muted)');
    expect(css).toMatch(/\.detail-location svg:first-child \{[^}]*color: var\(--gold\)/);
    expect(rule('.detail-info-copy small')).toContain('color: var(--muted)');
    expect(rule('.detail-info-copy strong')).toContain('color: var(--white)');
    expect(rule('.detail-service-copy small')).toContain('color: var(--muted)');
    expect(rule('.detail-empty-note')).toContain('color: var(--muted)');
  });

  it('sets a product page in grey supporting copy, white name and price', () => {
    expect(rule('.shop-detail-seller')).toContain('color: var(--muted)');
    expect(rule('.shop-detail-card p')).toContain('color: var(--muted)');
    expect(rule('.shop-detail-name')).toContain('color: var(--white)');
    expect(rule('.shop-detail-price-row strong')).toContain('color: var(--white)');
  });

  it('sets every booking screen: grey label, white value', () => {
    expect(rule('.booking-tabs button')).toContain('color: var(--muted)');
    expect(rule('.booking-fact dt')).toContain('color: var(--muted)');
    expect(rule('.booking-fact dd')).toContain('color: var(--muted-light)');
    expect(rule('.booking-review-rows span')).toContain('color: var(--muted)');
    expect(rule('.booking-review-rows strong')).toContain('color: var(--white)');
    expect(rule('.booking-review-total span')).toContain('color: var(--muted)');
    expect(rule('.schedule-pay-copy small')).toContain('color: var(--muted)');
  });

  it('sets the queue the same way', () => {
    expect(rule('.queue-when')).toContain('color: var(--muted)');
    expect(rule('.queue-urgency')).toContain('color: var(--muted)');
    expect(rule('.queue-fact small')).toContain('color: var(--muted)');
    expect(rule('.queue-group-heading span')).toContain('color: var(--muted)');
  });

  it('draws every border on those screens with the one hairline', () => {
    // No 1.5px weight, no tint: red and green stay for status only.
    const screens = ['.detail-hero', '.detail-info-card', '.detail-service-row', '.detail-hours-card',
      '.booking-card', '.booking-tabs button', '.booking-review-pay', '.queue-card', '.queue-urgency',
      '.shop-detail-card', '.shop-detail-tag'];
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

describe('the shop follows the same ladder', () => {
  it('puts the secondary lines in the grey', () => {
    expect(rule('.shop-filter-label')).toContain('color: var(--muted)');
    expect(rule('.shop-card-salon')).toContain('color: var(--muted)');
    expect(rule('.shop-count-line')).toContain('color: var(--muted)');
    expect(rule('.shop-card-price-row s')).toContain('color: var(--muted)');
  });

  it('keeps the product name and price white, and the accents gold', () => {
    expect(rule('.shop-card-body h3')).toContain('color: var(--white)');
    expect(rule('.shop-card-price-row strong')).toContain('color: var(--white)');
    expect(rule('.shop-add-button')).toContain('background: var(--gold)');
    expect(rule('.shop-card-rating svg')).toContain('var(--gold)');
    // The product card's hover edge is the one hairline, never a tint.
    expect(rule('.shop-card:hover')).toContain('border-color: var(--line)');
    expect(rule('.shop-card:hover')).not.toContain('110, 209, 158');
  });

  it('types the search placeholder in the grey too', () => {
    expect(rule('.search-field input::placeholder')).toContain('color: var(--muted)');
  });
});
