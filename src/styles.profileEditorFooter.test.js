import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// The salon profile editor ("Complete salon profile" / "Edit salon profile"), as
// a phone layout.
//
// Reported: "remove unnecessary scroll in complete profile page of salon,
// buttons are not sticky, they are getting scrolled on black spaces."
//
// The Cancel / Save bar was already `position: sticky`, but the page under it
// reserved the floating bottom nav's 100px — and the editor is a utility screen
// the shell draws WITHOUT that nav. So the form ended 101px above the fold, the
// bar could not travel past its own container, and at the end of the scroll the
// buttons sat on an empty black band.
//
// These guards pin the fix: the utility shell stops reserving the bar it does
// not draw, the editor's actions stay sticky, and they are opaque (the old 94%
// #161616 slab let the section behind it ghost through — and it is grey, which
// this product does not use).
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const bodies = selector => {
  const found = [];
  const pattern = new RegExp(`(^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'gm');
  let match;
  while ((match = pattern.exec(css))) found.push(match[2].replace(/\s+/g, ' ').trim());
  return found;
};
const rule = selector => bodies(selector).join(' ');

describe('the salon profile editor footer', () => {
  it('keeps the Cancel / Save bar sticky on the floor of the screen', () => {
    const actions = rule('.editor-actions');
    expect(actions).toContain('position: sticky');
    expect(actions).toMatch(/bottom:\s*max\(8px,\s*var\(--safe-bottom\)\)/);
    // Above the sections it floats over, but under the nav / modals.
    expect(actions).toMatch(/z-index:\s*5/);
  });

  it('draws it as an opaque black slab, not a grey wash', () => {
    const actions = rule('.editor-actions');
    expect(actions).toContain('background: var(--black)');
    expect(actions).not.toContain('#161616');
    // No translucent fill: content scrolled underneath must not ghost through.
    expect(actions).not.toMatch(/background:\s*rgba\(/);
  });

  it('stacks the two buttons as full-width phone targets', () => {
    // The 1023px block is where every phone action row folds to one button per
    // line; the editor's pair is in that list.
    const phoneBlock = css.slice(css.indexOf('@media (max-width: 1023px)'));
    expect(phoneBlock).toContain('.editor-actions .btn, .delay-actions .btn');
    expect(phoneBlock).toContain('.editor-actions .btn, .delay-actions .btn, .request-actions > div .btn, .sticky-continue .btn, .schedule-total .btn { flex: 1 1 100%; width: 100%; }');
  });

  it('does not reserve 100px for a bottom nav the utility shell never draws', () => {
    const override = rule('.app-shell.utility-shell .workspace-content');
    expect(override).toContain('padding-bottom: max(16px, var(--safe-bottom))');
    // The base rule still holds the nav clearance for screens that DO show it.
    expect(rule('.workspace-content')).toContain('--nav-clear');
    // The override has to come after every workspace-content rule to win, in
    // particular the desktop one that re-declares the 100px.
    const overrideAt = css.indexOf('.app-shell.utility-shell .workspace-content');
    const desktopAt = css.indexOf('padding: 30px 34px calc(100px + var(--safe-bottom))');
    expect(desktopAt).toBeGreaterThan(-1);
    expect(overrideAt).toBeGreaterThan(desktopAt);
  });

  it('keeps the utility-shell rule scoped to the shell it describes', () => {
    // Only the no-nav shell loses the reserve; the signed-in app keeps it, or
    // the floating nav would cover the last card on every tab.
    // No bare `.workspace-content` rule gets the small padding — only the
    // utility shell, where there is no bar to clear.
    expect(css).not.toMatch(/(^|\})\s*\.workspace-content\s*\{[^}]*padding-bottom:\s*max\(16px/);
    // The guest shell keeps its own clearance for its own floating bar.
    expect(css).toContain('.guest-content { padding-bottom: max(calc(96px + var(--safe-bottom)), calc(var(--nav-clear) + 8px)); }');
  });
});
