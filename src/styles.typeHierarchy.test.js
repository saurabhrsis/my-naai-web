import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// "Check the all page, where we use proper boldness or not." — a scan of every
// screen (guest, customer and salon) at 390px, reading computed weight and size
// off the rendered page rather than off the stylesheet, found one consistent
// fault: label/value pairs were set as two headings. The uppercase label is
// scanned, so it is 600; the value under it is read, so it is 500. Prices are
// the deliberate exception — a price is the thing being compared.
//
// These assertions keep that split from drifting back. Anything with a value to
// show is listed here by selector, so a new screen that sets its values at 600
// (or at 400, which made an appointment's services look like fine print) has to
// argue with this file first.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

const VALUES = [
  '.detail-info-copy strong',      // phone, address, salon type, manager, working hours
  '.detail-stat-grid strong',      // "4 to choose", "2"
  '.detail-service-copy strong',   // service names
  '.detail-barber-card strong',    // specialist names
  '.history-fact strong',          // services on an appointment, specialist
  '.plan-card-meta strong',        // plan dates and days left
  '.service-card-copy strong',     // service names while booking
  '.selection-summary strong',     // "Nothing selected yet" / running total
  '.service-editor-row-head strong',
  '.detail-location',              // the address line under the photo
];

describe('boldness is a hierarchy, not a highlight', () => {
  it('sets every label/value pair in Medium, not SemiBold', () => {
    for (const selector of VALUES) {
      const body = rule(selector);
      expect(body, `${selector} is missing`).not.toBe('');
      expect(body, `${selector} should be Medium`).toContain('font-weight: var(--weight-medium)');
    }
  });

  it('keeps the price SemiBold — it is the one thing being compared', () => {
    expect(rule('.detail-service-row > b')).toContain('font-size: 14px');
    // No weight of its own: it inherits the SemiBold of `strong, b`.
    expect(css).toMatch(/strong,\s*b\s*\{[^}]*font-weight:\s*var\(--weight-heading\)/);
  });

  it('keeps the uppercase label above a value SemiBold', () => {
    expect(rule('.detail-info-copy small')).toContain('font-weight: 600');
  });

  it('never sets a page title or a section head in Regular', () => {
    // A 400 title would flatten the page. An `h3` may still be a caption — the
    // bill card's "Bill details" is an uppercase, tracked label rather than a
    // heading, and takes its hierarchy from colour and spacing instead.
    const titles = [...css.matchAll(/h[12][^{]*\{([^}]*)\}/gi)].map(m => m[1]);
    for (const body of titles) expect(body).not.toMatch(/font-weight:\s*(400|var\(--weight-body\)|var\(--weight-subheading\))/);
  });
});

describe('the salon page shows the salon once', () => {
  it('does not repeat the name the page header already carries', () => {
    const detail = readFileSync(`${process.cwd()}/src/components/UserScreens.jsx`, 'utf8');
    // The hero used to draw "UNISEX SALON / Golden Scissors" again, 40px below
    // the identical 20/600 header line — two bold titles a photo apart.
    expect(detail).not.toContain('detail-title-row');
    // The header still carries it — see SalonWaitCopy.test.jsx, which reads the
    // rendered page and counts the name in its headings.
  });

  it('colours the dot of an available specialist green', () => {
    // The selector read `.detail-barber-card > sprber-card > span.available i`,
    // so it matched nothing and a free specialist kept the red dot.
    expect(css).toContain('.detail-barber-card > span.available i { background: var(--green); }');
    expect(css).not.toContain('sprber-card');
  });
});
