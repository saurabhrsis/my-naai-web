import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "current version in laptop ads showing good but add the blank space in right
// that are not looking good. make something good"
//
// The banner can only be as wide as a 3:2 creative allows at the laptop height
// budget — 760px at 520px tall — so in a 1360px page a third of the hero was
// bare black to its right. From 1024px up the hero band is a two-column grid:
// banner left, greeting + search control in the column beside it.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const rule = selector => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(at + selector.length, css.indexOf('}', at));
};
// The query that wraps a rule, so "only on a laptop" is provable.
const enclosingQuery = marker => {
  const at = css.indexOf(marker);
  expect(at, marker).toBeGreaterThan(-1);
  return css.slice(css.lastIndexOf('@media', at), at);
};

describe('the laptop hero fills its width', () => {
  it('places the banner, the greeting and the search in one grid', () => {
    const band = rule('.home-hero-band.has-ads');
    expect(band).toContain('display: grid');
    // Banner column first, then a column wide enough for the search field and
    // the Male/Female pill to stay on one line.
    expect(band).toContain('grid-template-columns: minmax(0, 760px) minmax(440px, 1fr)');
    // A 1fr row above and below the search: that is what centres the copy
    // against the banner instead of floating it at the top of the band.
    expect(band).toContain('grid-template-rows: 1fr auto 1fr');
  });

  it('gives the banner the whole left column and the copy the right one', () => {
    const banner = rule('.home-hero-band.has-ads > .ad-carousel-wrap');
    expect(banner).toContain('grid-column: 1');
    expect(banner).toContain('grid-row: 1 / span 3');
    const copy = rule('.home-hero-band.has-ads > .home-topline');
    expect(copy).toContain('grid-column: 2');
    expect(copy).toContain('align-self: end');
    const search = rule('.home-hero-band.has-ads > .home-search-row');
    expect(search).toContain('grid-column: 2');
    expect(search).toContain('grid-row: 2');
  });

  it('is a laptop layout only — the phone and tablet stack stays', () => {
    expect(enclosingQuery('.home-hero-band.has-ads {')).toContain('min-width: 1024px');
    // No other breakpoint may turn the band into this grid.
    expect(css.split('.home-hero-band.has-ads {').length - 1).toBe(1);
  });

  it('only kicks in when a campaign exists', () => {
    // `.has-ads` is set from `ads.length > 0`; with no ads there is no banner
    // to sit beside, and the band stays the plain stack.
    expect(css.slice(0, css.indexOf('.home-hero-band.has-ads'))).not.toContain('.home-hero-band { display: grid');
  });
});
