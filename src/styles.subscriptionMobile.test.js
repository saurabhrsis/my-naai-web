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

  it('steps the card type down without restating its layout', () => {
    // The grid is the same on a phone and on a laptop (one rule, below); the
    // phone block only tunes the frame and the type.
    const card = /\.plan-card \{([^}]*)\}/.exec(phone)[1];
    expect(card).not.toContain('grid-template');
    expect(card).toContain('padding: 13px 14px');
    expect(phone).toMatch(/\.plan-card > strong \{[^}]*font-size: 24px/);
    expect(phone).toMatch(/\.plan-radio \{[^}]*width: 22px/);
  });

  it('stops the badge and the radio floating out of the card', () => {
    // Both are plain flow elements now — no corner, no negative offset — so the
    // phone rules are sizing only.
    const best = /\.plan-best \{([^}]*)\}/.exec(phone)[1];
    expect(best).not.toContain('position');
    expect(best).toContain('font-size: 11px');
    const radio = /\.plan-radio \{([^}]*)\}/.exec(phone)[1];
    expect(radio).not.toContain('position');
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

describe('the plan cards put the two controls in one place', () => {
  it('gives every card the same grid at every width, not a stack', () => {
    const card = baseRule('.plan-grid .plan-card');
    expect(card, 'the all-width grid is gone').toContain('display: grid');
    // Text first, then the circle's fixed 22px column at the card's right edge.
    expect(card).toContain('grid-template-columns: minmax(0, 1fr) 22px');
    // A control strip on top (circle | badge), then full-width text beneath it —
    // so the badge can never eat into the price or wrap the title.
    for (const area of ["'best  radio'", "'title title'", "'price price'", "'duration duration'", "'note note'"]) {
      expect(card, `${area} is missing from the template`).toContain(area);
    }
    // Every child is given its cell, so nothing auto-places into the circle's.
    expect(baseRule('.plan-grid .plan-card-title')).toContain('grid-area: title');
    expect(baseRule('.plan-grid .plan-card > strong')).toContain('grid-area: price');
    expect(baseRule('.plan-grid .plan-card > .plan-duration')).toContain('grid-area: duration');
    expect(baseRule('.plan-grid .plan-card > small')).toContain('grid-area: note');
  });

  it('keeps the circle in the right corner and puts the badge at the other end', () => {
    // "The circle in old space in right corner — that design was good": the
    // last cell of the strip, hard against the card's right edge, so its x and y
    // are the same in every card however long the title is.
    const radio = baseRule('.plan-grid .plan-radio');
    expect(radio).toContain('grid-area: radio');
    expect(radio).toContain('justify-self: end');
    // "We have to just adjust 'Best Value' text": the left end of the same line,
    // and the same 20px height as the circle so the strip — and every row under
    // it — is the same height in a card with a badge and one without.
    const best = baseRule('.plan-grid .plan-best');
    expect(best).toContain('grid-area: best');
    expect(best).toContain('justify-self: start');
    expect(best).toContain('min-height: 20px');
    for (const own of ['.plan-radio', '.plan-best']) {
      const body = baseRule(own);
      expect(body, `${own} is positioned`).not.toContain('position:');
      expect(body, `${own} still carries an offset`).not.toMatch(/(^|;)\s*(top|right|bottom|left):/);
    }
  });

  it('keeps the circle and the badge as direct children of the card', () => {
    // The grid places its children by name, so both must stay direct children of
    // the <button class="plan-card">: wrapped in another div they would fall into
    // the text column and the strip would break.
    const screen = readFileSync(`${process.cwd()}/src/components/SubscriptionScreen.jsx`, 'utf8');
    const card = /<button className=\{cx\('plan-card'[\s\S]*?<\/button>/.exec(screen);
    expect(card, 'the plan card markup moved').not.toBeNull();
    expect(card[0]).toContain('className="plan-radio"');
    expect(card[0]).toContain('className="plan-best"');
    // Exactly one badge, on the plan the catalog flags.
    expect(card[0]).toMatch(/\{plan\.best && <span className="plan-best">/);
  });

  it('leaves no absolute badge behind at any width', () => {
    // A negative top is how the badge hung off the card edge; nothing may bring
    // it back, in a media query either.
    expect(css).not.toMatch(/\.plan-best[^{]*\{[^}]*top:\s*-/);
    expect(css).not.toMatch(/\.plan-radio[^{]*\{[^}]*position:\s*absolute/);
    // The grid is written once, for every width: no media query restates it.
    const templateCount = (css.match(/grid-template-areas:\s*\n?\s*'best  radio'/g) || []).length;
    expect(templateCount).toBe(1);
  });
});
