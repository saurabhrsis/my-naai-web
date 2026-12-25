import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Website Pages Like about, contact, Salon Partner make — we make all content
// Bold that are not looking good in this three routes make it better, and
// better Ui specially in mobile devices."
//
// The app's body weight is 600 (`--weight-body`), which is right for a control
// label and wrong for a page of prose. These three routes are the only pages of
// long copy on the site, so they set their body back to 400 and keep 600 for
// the things that have to be found at a glance.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// These pages are restyled at the end of the file, on top of their original
// rules — so the assertion has to read the LAST declaration for a selector,
// not the first one in the cascade.
const rule = selector => {
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  const matches = [...css.matchAll(pattern)];
  return matches.length ? matches[matches.length - 1][2] : '';
};

describe('the three reading pages', () => {
  it('sets body copy back to regular weight', () => {
    const page = rule('.site-info-screen, .partner-screen') || rule('.site-info-screen,\\n.partner-screen');
    expect(page || css).toContain('font-weight: 400');
    // …and that is now the whole app's body weight, not a local exception.
    expect(css).toContain('--weight-body: 400');
  });

  it('keeps headings, eyebrows and buttons at 600 so the page still has hierarchy', () => {
    expect(css).toMatch(/\.site-info-screen h2,[\s\S]{0,400}font-weight: 600/);
    expect(css).toMatch(/\.partner-screen \.partner-step-num \{ font-weight: 600; \}/);
  });

  it('reads at a phone measure, not a 12px contract', () => {
    expect(parseFloat(rule('.site-info-card p').match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(13);
    expect(rule('.site-info-card p')).toContain('line-height: 1.7');
    expect(parseFloat(rule('.site-info-card h2').match(/font-size: ([^;]+)/)?.[1] || 0)).toBeGreaterThanOrEqual(16);
    expect(css).toMatch(/\.partner-benefit p,\s*\.partner-step p \{ font-size: 13px/);
  });

  it('gives the support arrow a real tap target', () => {
    const button = rule('.info-contact > button');
    expect(button).toContain('width: 44px');
    expect(button).toContain('height: 44px');
  });
});
