import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Your subscription has ended" + the renewal screen it opens, read on a phone.
//
// Two surfaces, one problem: both were laid out for a laptop column. The notice
// listed the closed tabs in a sentence, and its two exits sat at the end of the
// scrollable body; the renewal screen stacked a title, a price, a duration, a
// note, a corner radio and an absolutely-positioned "BEST VALUE" badge into a
// tall card, and put the button that actually pays below a screen of benefits,
// method notes and gateway status. These rules pin the phone versions.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[2] : '';
};

// Everything from the phone block that owns the renewal screen's sticky CTA.
const phone = css.slice(css.lastIndexOf('@media (max-width: 639px)', css.indexOf('.subscription-cta {')));

describe('the expired-subscription notice on a phone', () => {
  it('names the three closed tabs one per row, not in a sentence', () => {
    const list = rule('.subscription-ended-tabs');
    expect(list).toContain('display: flex');
    expect(list).toContain('flex-direction: column');
    expect(rule('.subscription-ended-tabs li')).toContain('align-items: center');
    // The name never pushes the row's icon out.
    const label = rule('.subscription-ended-tab-label');
    expect(label).toContain('min-width: 0');
    expect(label).toContain('text-overflow: ellipsis');
    // No padlock, anywhere: the client asked for a greyish expired state. The
    // dead `.subscription-ended-tab-lock` rule must not come back either.
    expect(css.includes('.subscription-ended-tab-lock')).toBe(false);
    expect(css).not.toMatch(/plan-locked[^{]*\{[^}]*color: var\(--gold\)/);
  });

  it('keeps the two exits in the sheet footer as small as their words', () => {
    const actions = rule('.subscription-ended-actions');
    expect(actions).toContain('flex-direction: column');
    // One per line, but each only as wide as its label — never a full-width
    // bar ("buttons should not be large, make it according to words").
    expect(actions).toContain('align-items: flex-start');
    const buttons = rule('.subscription-ended-actions .btn');
    expect(buttons).toContain('width: auto');
    expect(buttons).not.toContain('width: 100%');
    // 44px is a comfortable tap target, not a 32px laptop button.
    expect(buttons).toContain('min-height: 44px');
    // The old inline block carried its own top border and margin; the modal's
    // footer draws that edge now.
    expect(actions).not.toContain('border-top');
    expect(actions).not.toContain('margin-top');
  });

  it('keeps the copy readable, not the app-wide bold default', () => {
    expect(rule('.subscription-ended-body p')).toContain('font-size: 14px');
    // Body copy is 600 by default in this app; paragraphs opt back to 400.
    expect(rule('.subscription-ended-body p')).toContain('font-weight: 400');
    expect(rule('.subscription-ended-list li')).toContain('font-weight: 400');
  });
});

describe('the renewal screen on a phone', () => {
  it('puts the pay button on a sticky bar that clears the safe area', () => {
    const bar = /\.subscription-cta \{([^}]*)\}/.exec(phone)[1];
    expect(bar).toContain('position: sticky');
    expect(bar).toContain('bottom: max(10px, var(--safe-bottom))');
    // A surface of its own, so copy scrolling underneath cannot read through it.
    // The app's black, not a grey: the bar used to be a #0A0A0A slab.
    expect(bar).toContain('background: rgba(0, 0, 0, .92)');
    expect(bar).not.toContain('rgba(10, 10, 10');
    expect(bar).toContain('backdrop-filter: blur(16px)');
    // The pay button sits on that bar hugging its own label, not stretched
    // across the screen.
    expect(phone).toMatch(/\.subscription-cta \.subscription-continue \{[^}]*min-height: 44px/);
    expect(css).toMatch(/\.subscription-continue \{ width: auto;/);
    // …and the screen leaves room for it, so the Sign out footer is not covered.
    expect(phone).toMatch(/\.subscription-screen \{[^}]*padding-bottom: calc\(88px \+ max\(10px, var\(--safe-bottom\)\)\)/);
  });

  it('lays a plan out as one compact grid instead of a stack', () => {
    const card = /\.plan-card \{([^}]*)\}/.exec(phone)[1];
    expect(card).toContain('grid-template-columns: minmax(0, 1fr) auto');
    expect(card).toContain("'title radio'");
    expect(card).toContain("'price radio'");
    expect(card).toContain("'note note'");
    expect(card).toContain('min-height: 0');
    // The price is still the biggest thing on the card.
    expect(phone).toMatch(/\.plan-card > strong \{[^}]*font-size: 24px/);
  });

  it('stops the badge and the radio floating out of the card', () => {
    const best = /\.plan-best \{([^}]*)\}/.exec(phone)[1];
    expect(best).toContain('position: static');
    expect(best).toContain('border-radius: 999px');
    const radio = /\.plan-radio \{([^}]*)\}/.exec(phone)[1];
    expect(radio).toContain('position: static');
    expect(radio).toContain('width: 22px');
  });

  it('tightens the intro and the benefits instead of repeating the header', () => {
    expect(phone).toMatch(/\.subscription-intro \{[^}]*padding: 12px[^}]*margin-bottom: 14px/);
    expect(phone).toMatch(/\.subscription-intro strong \{[^}]*font-size: 14px/);
    expect(phone).toMatch(/\.plan-benefits \{[^}]*font-size: 11px/);
  });
});

// "Best Value in Subscription plan getting override to select button in some
// mobile devices."
//
// The badge used to be `position: absolute; top: -10px` and the select circle
// `position: absolute; top: 15px` — 1px apart, at the default font size only.
// Any device that enlarges the badge's line box (iOS landscape text inflation,
// Android font scale, browser zoom) grew it down over the circle, and every
// screen just above the 639px phone breakpoint kept the absolute layout. The
// compact grid the phone block already uses is now the layout at every width,
// scoped to the plan CHOICE cards (.plan-grid) so the salon account's own
// .plan-card keeps its different shape.
const stripMedia = text => {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const at = text.indexOf('@media', index);
    if (at === -1) { out += text.slice(index); break; }
    out += text.slice(index, at);
    let depth = 0;
    let cursor = at;
    for (; cursor < text.length; cursor += 1) {
      if (text[cursor] === '{') depth += 1;
      else if (text[cursor] === '}') { depth -= 1; if (depth === 0) { cursor += 1; break; } }
    }
    index = cursor;
  }
  return out;
};
const baseCss = stripMedia(css);
const baseRule = selector => {
  const match = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'm').exec(baseCss);
  return match ? match[2] : '';
};

describe('the Best Value badge cannot cover the select circle', () => {
  it('lays the choice card out as the same grid at every width, not as a stack', () => {
    const card = baseRule('.plan-grid .plan-card');
    expect(card, 'the all-width grid is gone').toContain('display: grid');
    expect(card).toContain('grid-template-columns: minmax(0, 1fr) auto');
    for (const area of ["'title radio'", "'price radio'", "'duration best'", "'note note'"]) {
      expect(card, `${area} is missing from the template`).toContain(area);
    }
    // Every child has to be given its cell: an unnamed one auto-places into the
    // radio's column, which is the collision the client saw.
    expect(baseRule('.plan-grid .plan-card-title')).toContain('grid-area: title');
    expect(baseRule('.plan-grid .plan-card > strong')).toContain('grid-area: price');
    expect(baseRule('.plan-grid .plan-card > .plan-duration')).toContain('grid-area: duration');
    expect(baseRule('.plan-grid .plan-card > small')).toContain('grid-area: note');
  });

  it('keeps both the radio and the badge in the flow, in their own cells', () => {
    for (const [selector, area, own] of [
      ['.plan-grid .plan-radio', 'radio', '.plan-radio'],
      ['.plan-grid .plan-best', 'best', '.plan-best'],
    ]) {
      expect(baseRule(selector), `${selector} is not given its cell`).toContain(`grid-area: ${area}`);
      // The shared rule is a flow element: no position, no offset a bigger font
      // could push it through. Absolute geometry is why the two overlapped.
      const body = baseRule(own);
      expect(body, `${own} is positioned`).not.toContain('position:');
      expect(body, `${own} still carries an offset`).not.toMatch(/(^|;)\s*(top|right|bottom|left):/);
    }
  });

  it('leaves no absolute badge behind at any width', () => {
    // A negative top is how the badge hung off the card edge; nothing may bring
    // it back, in a media query either.
    expect(css).not.toMatch(/\.plan-best[^{]*\{[^}]*top:\s*-/);
    expect(css).not.toMatch(/\.plan-radio[^{]*\{[^}]*position:\s*absolute/);
  });
});
