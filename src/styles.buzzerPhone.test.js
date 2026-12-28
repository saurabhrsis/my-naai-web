import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The salon-partner page's "Hear the booking buzzer" card, as a phone layout.
//
// Reported: "this section from salon-partner page not responsive on mobile
// screens". The card is the permission row — icon, copy, action — and the action
// ("Test booking buzzer", ~155px wide) shared the same flex line as the sentence.
// At 360–414px that left the copy a 100–155px ribbon ~250px tall. The phone rule
// gives the sentence the measure and puts the action on its own full-width line.
//
// These are guards, not a snapshot: they check the layout rules exist and that
// the desktop row is untouched.
const raw = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

const bodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(css))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};
const media = query => {
  const blocks = [];
  let from = 0;
  for (;;) {
    const start = css.indexOf(`@media (${query}) {`, from);
    if (start === -1) return blocks.join('\n');
    let depth = 0;
    for (let i = css.indexOf('{', start); i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          blocks.push(css.slice(start, i + 1));
          from = i + 1;
          break;
        }
      }
    }
  }
};

// Everything outside any @media block — the desktop/base rules.
const stripMedia = source => {
  let out = source;
  for (;;) {
    const start = out.indexOf('@media');
    if (start === -1) return out;
    const open = out.indexOf('{', start);
    if (open === -1) return out;
    let depth = 0;
    let end = -1;
    for (let i = open; i < out.length; i += 1) {
      if (out[i] === '{') depth += 1;
      else if (out[i] === '}') {
        depth -= 1;
        if (depth === 0) { end = i; break; }
      }
    }
    if (end === -1) return out;
    out = out.slice(0, start) + out.slice(end + 1);
  }
};
const baseCss = stripMedia(css);
const baseBodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(baseCss))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};

const phone = media('max-width: 600px');
const phoneBody = selector => {
  const pattern = new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g');
  const found = [];
  let match;
  while ((match = pattern.exec(phone))) found.push(match[1].replace(/\s+/g, ' ').trim());
  return found;
};
const phoneSome = (selector, needle) => phoneBody(selector).some(text => text.includes(needle));

describe('The booking-buzzer card on a phone', () => {
  it('has a phone breakpoint at all, before the tablet layout', () => {
    expect(phone, 'a max-width:600px block styles this card').not.toBe('');
  });

  it('gives the sentence the whole width instead of a ribbon beside the button', () => {
    const row = phoneBody('.buzzer-test-card .perm-row').join(' ');
    expect(row).toContain('display: grid');
    // icon column + the copy taking everything that is left
    expect(row).toContain('grid-template-columns: 30px minmax(0, 1fr)');
    // The copy sits in that second column, on the first line with the icon.
    expect(phoneSome('.buzzer-test-card .perm-row-copy', 'grid-column: 2')).toBe(true);
    expect(phoneSome('.buzzer-test-card .perm-row-icon', 'grid-column: 1')).toBe(true);
  });

  it('drops the test button underneath, sized to its own words', () => {
    const button = phoneBody('.buzzer-test-card .buzzer-test-button').join(' ');
    // Its own line under the sentence — but a pill as wide as "Test booking
    // buzzer", not a full-width bar ("buttons should not be large").
    expect(button).toContain('grid-column: 1 / -1');
    expect(button).toContain('width: auto');
    expect(button).toContain('justify-self: start');
    expect(button).toContain('min-height: 44px');
    expect(button).not.toContain('width: 100%');
    // The label must be allowed to wrap rather than push the card wider.
    expect(button).toContain('white-space: normal');
  });

  it('sizes the section heading for the phone measure', () => {
    const heading = phoneBody('.partner-buzzer .section-heading h2').join(' ');
    expect(heading).toMatch(/font-size:\s*clamp\(/);
  });

  it('leaves the desktop row exactly as it was — one line, right-aligned action', () => {
    const base = baseBodies('.buzzer-test-card .perm-row').join(' ');
    expect(base).toContain('align-items: flex-start');
    expect(base).not.toContain('display: grid');
    expect(baseBodies('.buzzer-test-card').join(' ')).toContain('max-width: 460px');
    // On the partner page the card takes the page measure instead of 460px.
    expect(baseBodies('.partner-buzzer .buzzer-test-card').join(' ')).toContain('max-width: none');
    // The generic permission row keeps its flex behaviour for the other cards.
    expect(baseBodies('.perm-row').join(' ')).toContain('display: flex');
  });

  it('never introduces a horizontal scrollbar guard exception — no fixed pixel widths', () => {
    const row = phoneBody('.buzzer-test-card .perm-row').join(' ');
    // Only the 30px icon column may be fixed; the text column must be fluid.
    expect(row).not.toMatch(/grid-template-columns:\s*\d+px\s+\d+px/);
    expect(row).not.toContain('min-width: 320px');
  });
});
