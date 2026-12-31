import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Review your Booking screen make Same as Mobile app Screen, placement and all."
//
// The checkout was a dialog floating over the schedule screen with 11–12px type
// and a gold-bordered payment box. It is a screen now: the page header (with its
// back arrow), the schedule screen's own section rhythm, the app's body step
// (14px in the hand, 16px on a laptop) and the schedule's sticky bar at the foot
// carrying the figure and the one button that sends the request.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at + selector.length, css.indexOf('}', at));
};
const has = (selector, text) => expect(rule(selector), selector).toContain(text);

describe('the review booking screen', () => {
  it('is a screen on the schedule bar, not a dialog with its own footer', () => {
    has('.booking-review-screen', 'padding-bottom');
    // The bar is `.schedule-total` — the same sticky row the schedule screen
    // uses, so the pill is word-sized and pinned right by the shared rule.
    has('.booking-review-bar', 'margin-top: 22px');
    // The dialog's Back/action footer went with the dialog.
    expect(css).not.toContain('.booking-review-actions');
  });

  it('sets the app body step, which scales per device', () => {
    // 14px in the hand, 16px on a laptop, 17px wide — via the token, never a
    // frozen pixel size.
    has('.booking-review-services span', 'font-size: var(--text-body)');
    has('.booking-review-services strong', 'font-size: var(--text-body)');
    has('.booking-review-rows span', 'font-size: var(--text-body)');
    has('.booking-review-rows strong', 'font-size: var(--text-body)');
    has('.booking-review-total span', 'font-size: var(--text-body)');
  });

  it('lists date, time, duration and barber as icon rows', () => {
    // One fact per line, each with its mark — the old 2-column grid of 11px
    // labels is gone.
    has('.booking-review-rows', 'display: flex');
    has('.booking-review-rows li', 'grid-template-columns: 18px minmax(0, 1fr) auto');
    expect(css).not.toContain('.booking-review-facts');
  });

  it('makes the total the loud line and the payment note quiet', () => {
    // The number is the biggest thing on the screen…
    has('.booking-review-total strong', 'color: var(--gold)');
    has('.booking-review-total strong', 'font-size: 22px');
    // …and the "Pay at Salon after Service" note is a hairline card in muted
    // type, no longer a gold box competing with the button.
    const pay = rule('.booking-review-pay');
    expect(pay).toContain('border: 1px solid var(--line)');
    expect(pay).not.toContain('var(--gold)');
    expect(pay).not.toContain('1.5px');
    // The app's caption grey, not a second white.
    has('.booking-review-pay p', 'color: var(--dim)');
  });
});

// "In booking flow, send Request screen make same like app."
//
// In the app the checkout ends on a full-width gold block with the figure above
// it. The website's bar put the pill at the right end of a row; on this screen
// it is the app's column.
describe('the review screen ends on the app button', () => {
  it('stacks the figure and the full-width Send request', () => {
    const bar = rule('.schedule-total.booking-review-bar');
    expect(bar).toContain('flex-direction: column');
    expect(bar).toContain('align-items: stretch');
    const button = rule('.schedule-total.booking-review-bar .btn');
    expect(button).toContain('width: 100%');
    expect(button).toContain('justify-content: center');
    expect(button).toContain('min-height: 48px');
    // It is still one row-height control, never the 42px pill of the old bar.
    expect(button).not.toContain('width: fit-content');
  });
});
