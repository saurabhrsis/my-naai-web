import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The home search field, as the client sees it on a phone.
//
// Reported: "when we type in Search Input the content font size is not proper,
// make it like the placeholder inside the input — decrease that font size."
//
// The cause was the iOS zoom guard: `@media (pointer: coarse)` forces every text
// input to 16px (four attribute selectors in `:not()`, so it outranks any class
// chain), while the search placeholder is 12.5px. The typed words therefore
// landed two sizes larger than the words they replaced. The home search row is
// exempted at the placeholder's size; every other field keeps its 16px.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const bodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(css))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};
const rule = selector => bodies(selector).join(' ');
const coarse = (() => {
  const start = css.indexOf('@media (pointer: coarse) {');
  if (start === -1) return '';
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i += 1) {
    if (css[i] === '{') depth += 1;
    else if (css[i] === '}') {
      depth -= 1;
      if (depth === 0) return css.slice(start, i + 1);
    }
  }
  return '';
})();

describe('search inputs on a phone', () => {
  it('types the value at the placeholder’s size, not the 16px zoom guard’s', () => {
    expect(coarse).toContain('.search-field input { font-size: 12px !important; }');
    // The guard itself stays: every other input keeps 16px so iOS does not zoom.
    expect(coarse).toContain('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea, select { font-size: 16px; }');
  });

  it('leaves the placeholder exactly where it was', () => {
    // Only the typed value shrank: the placeholder keeps its own 12px (the
    // app's ladder has no step between 11 and 12) and is never re-sized by the
    // value's rule.
    expect(css).toContain('.search-field input::placeholder { overflow: hidden; font-size: 12px;');
    expect(css).toContain('.search-field input::placeholder { font-size: 12px; }');
    const placeholder = rule('.search-field input::placeholder');
    expect(placeholder).not.toContain('16px');
    expect(placeholder).not.toContain('important');
  });

  it('covers every search box, not just the home one', () => {
    // Shop (`.shop-search`), Products (`.product-search`) and Select services
    // (`.service-search`) are all `.search-field`, so the same rule reaches the
    // boxes where the guard had never been overridden at all.
    expect(coarse).not.toContain('.home-search-row .search-field input');
    expect(css).toContain('.shop-search input { height: 42px; font-size: 12px; }');
    expect(rule('.search-field input')).toContain('font-size: 14px');
  });

  it('does not loosen the guard anywhere else — the exemption is search only', () => {
    // No document-wide small input size: `.field input`, the editor and the OTP
    // field are untouched by this change.
    expect(css).not.toMatch(/(^|\})\s*input\s*\{[^}]*font-size:\s*1[0-5]px/);
    expect(css).toContain('input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]), textarea, select { font-size: 16px; }');
  });

  it('keeps the search pill its own height while the text shrinks', () => {
    // The input's height is auto inside the 46px pill, so a smaller font can
    // never make the control look shorter than the filter beside it.
    expect(css).toContain('.home-search-row .search-field { order: 1; flex: 1 1 auto; min-width: 0; height: 46px; min-height: 46px;');
    expect(rule('.search-field input')).toContain('height: 44px');
  });
});
