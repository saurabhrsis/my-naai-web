// Three notes from the client, and the stylesheet rules they pin:
//
//   "In Product Images, white background Like old Make same like old." — the
//   product frame is the app's `productTile` again (see styles.clientRequests).
//
//   "Make Salon Card background same black as app." — the card carried the
//   premium sheen, a 5.5% white gradient across its top plus a 1px light line,
//   so the page black under it read a shade lighter than the app's card.
//
//   "Slightly Decrease the Salon name in Salon details page." — the page title
//   on that one screen sits a notch under the shared step.
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
const all = selector => [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
  .filter(([, selectors]) => selectors.split(',').some(one => one.trim() === selector))
  .map(([, , body]) => body.trim());
// The last rule wins in the cascade; the first is the card's own definition.
const rule = selector => { const found = all(selector); return found[found.length - 1] || ''; };
const base = selector => all(selector)[0] || '';

describe('the salon card is the app black', () => {
  it('is flat black, with no sheen and no light line on its top edge', () => {
    expect(base('.salon-card')).toContain('background: var(--card)');
    expect(rule('.salon-card')).toContain('background-image: none');
    expect(rule('.salon-card')).toContain('box-shadow: none');
    // …and it is out of the two lists that used to paint the sheen and the
    // inset hairline onto every card.
    const sheenList = /\.product-card,[^{]*\.skeleton-card \{([^}]*)\}/.exec(css);
    expect(sheenList).toBeTruthy();
    expect(sheenList[0]).not.toContain('.salon-card');
    // Hover keeps its own lift — it must not bring the sheen back.
    expect(rule('.salon-card:hover')).not.toContain('background-image');
  });

  it('keeps a hairline, so a black card still reads on the black page', () => {
    expect(base('.salon-card')).toContain('border: 1px solid var(--line)');
  });
});

describe('the salon name on the salon details page', () => {
  it('sits one notch under the shared page-title step', () => {
    const phone = rule('.screen.detail-screen .page-header-leading h1');
    expect(phone).toContain('font-size: 18px');
    // The desktop step is its own, and smaller than the clamp every other page
    // title uses.
    expect(css).toMatch(/@media \(min-width: 640px\) \{\s*\.screen\.detail-screen \.page-header-leading h1 \{ font-size: 22px; \}/);
  });

  it('leaves every other page title at its own step', () => {
    // The shared phone step is untouched…
    expect(css).toContain('.page-header-leading h1 { font-size: 20px; }');
    // …and the desktop clamp is still there for the pages that keep it.
    expect(css).toContain('.page-header-leading h1 { font-size: clamp(25px, 1.9vw, 30px); }');
  });
});
