import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "ads carousel card, in laptop devices, images not showing correctly, it
// properly fit in mobile device, but laptop devices not look good."
//
// The creatives are 3:2 landscape (the three shipped ads are 6240×4160 and
// 1500×1000). A full-width strip on a 1440px laptop is ~4.5:1, and the old
// `object-fit: cover` filled it by scaling the artwork up about three times and
// cropping its top and bottom away — the headline ran out of the card and the
// call to action was sliced in half.
//
// The strip is now capped to the width the artwork's own ratio allows at the
// device's height budget, and centred, so the frame and the picture are the
// same shape at every size. `contain` then has nothing left to letterbox.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

// Slice a rule by its own declaration text. (The `[^{}]+{[^}]*}` sweep this
// repo uses elsewhere misses rules nested inside a media query once the file
// goes through the test transform, so index arithmetic is safer here.)
const ruleAround = marker => {
  const at = css.indexOf(marker);
  expect(at).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at) + 1);
};
// The selector sits BEFORE the declaration, so a rule that is checked by its
// body text needs a window on both sides of it.
const around = marker => {
  const at = css.indexOf(marker);
  expect(at).toBeGreaterThan(-1);
  return css.slice(Math.max(0, at - 200), css.indexOf('}', at) + 1);
};

describe('the promo strip fits the artwork on every device', () => {
  it('never crops the creative, at any width', () => {
    // One rule, `contain` — no breakpoint may put `cover` back on the image.
    const image = ruleAround('.ad-image {');
    expect(image).toContain('object-fit: contain');
    expect(image).not.toContain('cover');
    // …and there is only the one `.ad-image` sizing rule in the sheet.
    expect(css.split('.ad-image {').length - 1).toBe(1);
  });

  it('caps the strip to the shape its own ratio allows', () => {
    // height budget × the measured ratio, and never wider than the 760px the
    // search field beside it is capped at: a 3:2 ad makes a 760 × 507 card,
    // not the 1360 × 300 band that was cropping it.
    const cap = around('max-width: min(760px, calc(var(--ad-max-height) * var(--ad-ratio, 1.5)))');
    expect(cap).toContain('.ad-carousel-wrap');
    // Tablets and laptops only: a phone's screen is narrower than the cap, so
    // the mobile card the client approves keeps its full width.
    const capAt = css.indexOf('max-width: min(760px, calc(var(--ad-max-height)');
    expect(css.slice(css.lastIndexOf('@media', capAt), capAt)).toContain('min-width: 640px');
  });

  it('gives a laptop a hero budget, stated after the smaller ones', () => {
    const budgetAt = css.lastIndexOf('--ad-max-height: min(520px, 58vh)');
    expect(css.slice(Math.max(0, budgetAt - 400), budgetAt + 60)).toContain('.ad-carousel-wrap');
    // …and it comes after the phone/tablet/1200px numbers, so a laptop really
    // gets the 520px one.
    expect(budgetAt).toBeGreaterThan(css.lastIndexOf('--ad-max-height: min(420px, 46vh)'));
    expect(budgetAt).toBeGreaterThan(css.lastIndexOf('--ad-max-height: min(340px, 45vh)'));
    expect(budgetAt).toBeGreaterThan(css.lastIndexOf('--ad-max-height: 280px'));
  });

  it('keeps the frame and the image the same shape', () => {
    // The slide's ratio is the artwork's, so with the width cap the height is
    // exactly the budget — no letterbox bands, no blurred side panels.
    const slide = ruleAround('.ad-slide {');
    expect(slide).toContain('aspect-ratio: var(--ad-ratio, 1.5)');
    expect(slide).toContain('max-height: var(--ad-max-height, 280px)');
  });
});
