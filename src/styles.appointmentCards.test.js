import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Inside My Booking, booking cards are not looking good and not UI wise
// alignment and other details are premium. Make it premium. Same in Booking
// Request."
//
// The card used to spend 61px of a 360px screen on a date rail and set the
// details at 10px beside it; the fixes are structural, so they are pinned
// structurally: one header row (date tile · salon · status), one key/value list
// with a single label column, one real action at the bottom — on both cards.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

describe('appointment cards — the ticket anatomy', () => {
  it('opens with a header row instead of a rail', () => {
    // The card is a column: header, facts, actions — not a 61px rail with a
    // squeezed column beside it.
    expect(rule('.booking-card')).toContain('flex-direction: column');
    expect(css).not.toContain('.booking-calendar');
    const top = rule('.booking-top');
    expect(top).toContain('display: flex');
    expect(top).toContain('align-items: center');
    // The date is a tile in that row, with its own hairline and radius.
    const date = rule('.booking-date');
    expect(date).toContain('border-radius: 14px');
    expect(date).toContain('width: 55px');
  });

  it('lines every fact up on one label column', () => {
    for (const fact of ['.booking-fact', '.lead-fact']) {
      const body = rule(fact);
      expect(body, fact).toContain('grid-template-columns: 78px');
      expect(body, fact).toContain('align-items: baseline');
    }
    // The whole list is separated from the header by one hairline, not by
    // three icons floating at three different heights.
    expect(rule('.booking-facts')).toContain('border-top: 1px solid');
    expect(rule('.booking-facts')).toContain('display: grid');
    expect(rule('.lead-facts')).toContain('border-top: 1px solid');
  });

  it('gives the time and the total the emphasis they are opened for', () => {
    const time = rule('.booking-fact:first-child dd');
    expect(time).toContain('color: var(--gold)');
    expect(parseFloat(time.match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(14.5);
    expect(rule('.lead-fact.total dd')).toContain('font-weight: 600');
  });

  it('lets names and values wrap instead of truncating', () => {
    for (const selector of ['.booking-ident h3', '.lead-card-who strong', '.history-who h3']) {
      const body = rule(selector);
      expect(body, selector).toContain('white-space: normal');
      expect(body, selector).not.toContain('text-overflow: ellipsis');
    }
    expect(rule('.booking-fact dd')).toContain('overflow-wrap: anywhere');
    expect(rule('.booking-fact dd')).not.toContain('text-overflow: ellipsis');
  });

  it('sets the facts at readable phone sizes', () => {
    expect(parseFloat(rule('.booking-fact dt').match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(9.5);
    expect(parseFloat(rule('.booking-fact dd').match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(13);
    expect(parseFloat(rule('.booking-ident h3').match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(16);
  });

  it('turns cancel and the answer buttons into real buttons', () => {
    const cancel = rule('.cancel-booking');
    expect(cancel).toContain('min-height: 42px');
    expect(cancel).toContain('width: 100%');
    // The old 10px text link kept its hit area in a pseudo-element; it is gone.
    expect(css).not.toContain('.cancel-booking::after');
    expect(rule('.lead-answer')).toContain('min-height: 44px');
    expect(rule('.lead-countdown')).toContain('min-height: 32px');
  });

  it('pairs the facts up once there is room for two columns', () => {
    const wide = css.slice(css.indexOf('@media (min-width: 520px)'));
    expect(wide).toContain('.booking-facts { grid-template-columns: repeat(2, minmax(0, 1fr));');
    // The three-across row is the tablet step (760px+). Assert the query that
    // actually wraps the rule — slicing from some later `min-width: 1024px`
    // block only ever proved the declaration existed *before* it.
    const factsAt = css.indexOf('.booking-facts { grid-template-columns: repeat(3, minmax(0, 1fr));');
    expect(factsAt).toBeGreaterThan(-1);
    expect(css.slice(css.lastIndexOf('@media', factsAt), factsAt)).toContain('min-width: 760px');
  });

  it('keeps all five families on the same 20px surface', () => {
    for (const selector of ['.booking-card', '.lead-card', '.queue-card', '.history-card']) {
      expect(rule(selector), selector).toContain('border-radius: 20px');
    }
  });
});

describe('salon booking requests — the card action and the details sheet', () => {
  it('gives Details the same hairline the logout button wears, on black', () => {
    const open = rule('.lead-open');
    // One decorative hairline in the whole app now — the client's cart edge,
    // white at 10% — so this outline is the token, never a gold tint.
    expect(open).toContain('border: 1px solid var(--line)');
    expect(open).toContain('min-height: 44px');
    expect(open).toContain('border-radius: 14px');
    expect(open).toContain('color: var(--gold)');
    // "Perfectly black everywhere": the action is an outline on the page black,
    // not a 10% gold slab that reads as mehandi.
    expect(open).toContain('background: var(--black)');
    expect(open).not.toContain('rgba(241, 185, 108, .1)');
  });

  it('pairs Details with the call icon, and answers on their own group', () => {
    expect(rule('.lead-actions-primary')).toContain('display: flex');
    expect(rule('.lead-actions-primary .lead-open')).toContain('flex: 1 1 auto');
    expect(rule('.lead-actions-answer')).toContain('display: flex');
    expect(rule('.lead-actions-answer .lead-answer')).toContain('flex: 1 1 0');
    // Both groups take a full row on a phone, so Details and the call icon sit
    // side by side and Reject/Accept are equal halves underneath.
    const phone = css.slice(css.indexOf('@media (max-width: 520px)'));
    expect(phone).toContain('.lead-actions-primary { flex: 1 1 100%; }');
    expect(phone).toContain('.lead-actions-answer { flex: 1 1 100%; }');
  });

  it('puts the actions on their own band under the facts', () => {
    const actions = rule('.lead-actions');
    expect(actions).toContain('border-top: 1px solid');
    expect(actions).not.toContain('margin-left: auto');
  });

  it('aligns every detail row on one label column', () => {
    const fact = rule('.lead-detail-fact');
    expect(fact).toContain('grid-template-columns: 92px minmax(0, 1fr)');
    expect(fact).toContain('align-items: baseline');
    expect(fact).toContain('border-bottom: 1px solid');
    // Date and time are read first, in the gold block at the top.
    expect(rule('.lead-detail-slot')).toContain('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)');
    // The call button is a button, not a line of text.
    expect(rule('.lead-detail-call')).toContain('min-height: 46px');
    expect(rule('.lead-detail-service')).toContain('justify-content: space-between');
  });
});
