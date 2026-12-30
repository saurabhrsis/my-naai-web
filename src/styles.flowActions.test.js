// Two client notes from the same screenshot, both about a control at the end of
// a flow:
//
//   "In Some device select is not showing correctly."
//   "Continue button, Confirm Booking Button, Select service continue button,
//    make all Same and also decrease the width of button."
//
// The first is the native <select> popup, which belongs to the device — so the
// menu is drawn here, with single-line options on a panel clamped to the screen.
// The second is five different primary buttons that were three different sizes;
// one rule draws them all, sized by their own labels rather than by the bar.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = selector => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(',').some(one => one.trim() === selector))
  .map(([, , body]) => body.trim());
const rule = selector => rules(selector)[0] || '';

describe('the select menu', () => {
  it('is a panel of our own, not the platform popup', () => {
    expect(rule('.select-menu')).toContain('position: fixed');
    expect(rule('.select-menu')).toContain('overflow-y: auto');
    expect(rule('.select-menu')).toContain('background: var(--card)');
    // The native popup is kept only as the form value: 1px, transparent, and
    // never in the way of a thumb.
    expect(rule('.select-native')).toContain('opacity: 0');
    expect(rule('.select-native')).toContain('pointer-events: none');
  });

  it('never wraps an option onto a second line', () => {
    // "Chhattisg / arh" is the bug: the label must stay one line, and the panel
    // is wide enough for the longest one.
    expect(rule('.select-option')).toContain('white-space: nowrap');
    expect(rule('.select-option')).toContain('min-height: 42px');
    expect(rule('.select-trigger')).toContain('min-height: 50px');
    expect(rule('.select-trigger > span')).toContain('text-overflow: ellipsis');
    expect(rule('.select-trigger > span')).toContain('white-space: nowrap');
    // The trigger is a field, in the field's own colours.
    expect(rule('.select-trigger')).toContain('background: var(--black)');
    expect(rule('.select-trigger')).toContain('border-radius: 12px');
  });

  it('marks the chosen option in gold and keeps the trigger the same size', () => {
    expect(rule('.select-option.is-selected')).toContain('color: var(--gold)');
    // The checkout's phone field keeps its own 44px box.
    expect(css).toContain('.shop-address-card .field select, .shop-address-card .select-trigger { min-height: 44px;');
  });
});

describe('the flow primary action', () => {
  // Every rule as { selectors, body } — a sloppy `[^{]*` regex would read one
  // rule's declaration into the next selector's body.
  const blocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors, body }));
  const blocksFor = selector => blocks.filter(block => block.selectors.split(',').some(one => one.trim() === selector));

  it('is one rule for every continue at the foot of a step', () => {
    const sharedRule = blocks.find(block => block.selectors.includes('.sticky-continue .btn')
      && block.body.includes('font-size: 14px')
      && block.body.includes('width: fit-content')
      && block.body.includes('min-height: 44px'));
    expect(sharedRule, 'a shared flow-action rule').toBeTruthy();
    for (const selector of [
      '.sticky-continue .btn',
      // The review screen's bar IS this class now that the checkout is a screen
      // rather than a dialog with its own footer.
      '.schedule-total .btn',
      '.shop-proceed-button',
    ]) {
      expect(sharedRule.selectors).toContain(selector);
    }
    const shared = sharedRule.body;
    expect(shared).toContain('min-height: 44px');
    expect(shared).toContain('font-size: 14px');
    // Exactly as wide as its words — "buttons should not be large, make it
    // according to words". The old 208px floor made a short label into a slab.
    expect(shared).toContain('min-width: 0');
    expect(shared).not.toContain('min-width: 208px');
    expect(shared).toContain('width: fit-content');
    expect(shared).toContain('flex: none');
    // Positioning is per surface now: a shared `margin-inline: auto` parked the
    // booking bars pills in the middle of the space beside their copy.
    expect(shared).not.toContain('margin-inline: auto');
  });

  it('puts the booking bars pill at the right end, beside the copy', () => {
    // "Adjust it beside the content, correctly in right side" — one row at every
    // width, the copy taking the free space and the pill pinned to the right.
    const aligned = blocksFor('.sticky-continue .btn')
      .find(block => block.selectors.includes('.schedule-total .btn') && block.body.includes('margin-left: auto'));
    expect(aligned, 'the booking bars pill alignment').toBeTruthy();
    expect(aligned.body).toContain('margin-right: 0');
    // Neither bar is ever turned into a column — that is what centred the pill
    // under the label on a phone.
    for (const selector of ['.sticky-continue', '.schedule-total']) {
      for (const block of blocksFor(selector)) {
        expect(block.body, selector).not.toContain('flex-direction: column');
      }
    }
    // The copy yields the width instead, so the pair still shares one line.
    // `1 1 0` and not `1 1 auto`: a wrapped flex line is broken on the items'
    // BASE sizes, so an `auto` basis let a long label ("Pick services, a
    // specialist and a time slot") push the pill onto a second line before
    // anything shrank — the client's "Book Salon and Choose a time are not
    // beside the content" report. A zero basis takes only what is left.
    const copy = blocksFor('.sticky-continue > div')[0];
    expect(copy).toBeTruthy();
    expect(copy.body).toContain('flex: 1 1 0');
    expect(copy.body).not.toContain('flex: 1 1 auto');
    // And the bar itself must never wrap, at any width.
    for (const selector of ['.sticky-continue', '.schedule-total']) {
      const base = blocksFor(selector).find(block => block.body.includes('position: sticky'));
      expect(base, selector).toBeTruthy();
      expect(base.body).toContain('flex-wrap: nowrap');
    }
    expect(css).not.toMatch(/\.(sticky-continue|schedule-total)[^{]*\{[^}]*flex-wrap:\s*wrap/);
  });
});
