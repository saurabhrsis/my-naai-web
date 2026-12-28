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
  it('is one rule for every "continue" at the foot of a step', () => {
    const blocks = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map(([, selectors, body]) => ({ selectors, body }));
    const sharedRule = blocks.find(block => block.body.includes('font-size: 14px') && block.body.includes('margin-inline: auto'));
    expect(sharedRule, 'a shared flow-action rule').toBeTruthy();
    for (const selector of [
      '.sticky-continue .btn',
      '.schedule-total .btn',
      '.booking-review-actions .btn:not(.btn-secondary)',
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
    expect(shared).toContain('margin-inline: auto');
    expect(shared).toContain('flex: none');
  });

  it('stacks on a phone so the label keeps its line', () => {
    expect(css).toContain('.sticky-continue,\n  .schedule-total { flex-direction: column; align-items: stretch; }');
  });
});
