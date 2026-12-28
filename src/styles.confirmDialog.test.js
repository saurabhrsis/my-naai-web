import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The confirmation sheet every logout goes through ("Logout Box, make buttons
// center aligned").
//
// The sheet is a centred composition — grip, icon, title and message all sit on
// the same axis — but its pair of buttons was pushed to the right edge, so the
// one box the client sees on every sign-out looked lopsided. The pair is centred
// now, in the row and in the narrow-phone column, while the pills stay sized to
// their words (an earlier note: "buttons should not be large, make it according
// to words" — no full-width slabs).
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const bodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(css))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};
const rule = selector => bodies(selector).join(' ');

// The narrow-phone block where the pair stacks. There is more than one
// `max-width: 380px` block in the file, so pick the one that actually carries
// the rule rather than the first one that matches.
const narrowBlock = (() => {
  const blocks = [];
  const opener = '@media (max-width: 380px) {';
  let cursor = css.indexOf(opener);
  while (cursor >= 0) {
    let depth = 0;
    let end = cursor;
    for (; end < css.length; end += 1) {
      if (css[end] === '{') depth += 1;
      else if (css[end] === '}') {
        depth -= 1;
        if (depth === 0) break;
      }
    }
    blocks.push(css.slice(cursor, end + 1));
    cursor = css.indexOf(opener, end + 1);
  }
  return blocks.find(block => block.includes('.confirm-actions')) || '';
})();

describe('the confirmation sheet centres its buttons', () => {
  it('puts the pair on the sheet axis instead of the right edge', () => {
    const actions = rule('.confirm-actions');
    expect(actions).toContain('justify-content: center');
    expect(actions).not.toContain('flex-end');
  });

  it('keeps them centred when a small phone stacks them', () => {
    expect(narrowBlock).toContain('.confirm-actions { flex-direction: column; align-items: center; }');
    expect(narrowBlock).not.toContain('align-items: flex-end');
  });

  it('keeps the pills sized to their words rather than full-width slabs', () => {
    const actions = rule('.confirm-actions');
    // Wrapping is what lets a long second label drop to its own centred line
    // instead of shrinking both buttons.
    expect(actions).toContain('flex-wrap: wrap');
    const button = rule('.confirm-btn');
    expect(button).not.toMatch(/flex:\s*1/);
    expect(button).not.toMatch(/width:\s*100%/);
    // Nothing forces the last pill to stretch into the column's width.
    expect(narrowBlock).not.toMatch(/\.confirm-(?:btn|ok|cancel)[^{]*\{[^}]*align-self:\s*stretch/);
  });

  it('leaves the rest of the sheet on the centre axis', () => {
    expect(rule('.confirm-sheet')).toContain('text-align: center');
    expect(rule('.confirm-icon')).toContain('margin: 0 auto 12px');
    expect(rule('.confirm-grip')).toContain('margin: 0 auto 12px');
  });
});
