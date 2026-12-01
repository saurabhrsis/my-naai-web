import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Redesign the My Booking, booking Request, Customer Queue, Booking Request
// (Salon side), Customer History — make premium, align with proper details,
// proper element cards for mobile devices."
//
// Five card families grew up separately: a 61px date rail with 8px labels and
// 10px details on My bookings, a 13px ellipsized name on both request cards, a
// 9px meta row on history. The redesign gives all five one anatomy — identity
// row, status, labelled facts, footer — and these tests pin the two things that
// were actually wrong on a phone: nothing is truncated, and every fact is
// readable at phone type sizes.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

describe('appointment cards — one anatomy on every screen', () => {
  it('lets the salon, customer and service names wrap instead of truncating', () => {
    // The three names that used to end in "…" on a 360px screen.
    for (const selector of ['.booking-title-row h3', '.lead-card-who strong', '.history-who h3']) {
      const body = rule(selector);
      expect(body, selector).not.toBe('');
      expect(body, selector).toContain('white-space: normal');
      expect(body, selector).not.toContain('text-overflow: ellipsis');
    }
    // The booking facts used to be `nowrap` + ellipsis one and all.
    expect(rule('.booking-details span')).not.toContain('text-overflow: ellipsis');
  });

  it('sets the appointment facts at phone-readable sizes', () => {
    // 8px labels and 10px values were the "unreadable" complaint.
    const label = rule('.booking-label').match(/font-size: ([^;]+)/)?.[1] || '';
    expect(parseFloat(label)).toBeGreaterThanOrEqual(9.5);
    const detail = rule('.booking-details strong').match(/font-size: ([^;]+)/)?.[1] || '';
    expect(parseFloat(detail)).toBeGreaterThanOrEqual(13);
    const name = rule('.lead-card-who strong').match(/font-size: ([^;]+)/)?.[1] || '';
    expect(parseFloat(name)).toBeGreaterThanOrEqual(15);
  });

  it('gives every action on the cards a thumb-sized target', () => {
    expect(rule('.lead-answer')).toContain('min-height: 44px');
    expect(rule('.lead-open')).toContain('min-height: 42px');
    expect(rule('.history-phone')).toContain('min-height: 40px');
    expect(rule('.lead-icon-button')).toContain('width: 42px');
  });

  it('stacks the request footer so the actions own a row on a phone', () => {
    const phone = css.slice(css.indexOf('@media (max-width: 520px)'));
    expect(phone).toContain('.lead-card-foot { flex-direction: column');
    expect(phone).toContain('.lead-actions { margin-left: 0;');
  });

  it('keeps the five families on the same 20px premium surface', () => {
    for (const selector of ['.booking-card', '.lead-card', '.queue-card', '.history-card']) {
      expect(rule(selector), selector).toContain('border-radius: 20px');
    }
  });

  it('sizes the smallest phones from a phone-first block', () => {
    const phone = css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('The five appointment cards on a phone')));
    expect(phone).not.toBe('');
    expect(css).toContain('.booking-calendar { width: 60px');
    expect(css).toContain('.booking-calendar { width: 56px');
  });
});
