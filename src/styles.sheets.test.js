import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

// "Edit Profile also not looking good, buttons goes behind the navigation menu."
//
// The customer's Edit Profile is a sheet anchored to the bottom of the screen,
// and the fixed bottom bar is drawn in exactly that strip — so its Cancel / Save
// were the last thing the bar covered. Two rules fix it and both are pinned here:
//
//  · a sheet owns the screen while it is open, so the bar stands down; and
//  · the sheet's actions live in the sheet's FOOTER, which never scrolls, so a
//    long form cannot push them into the bar's strip either.
const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const users = readFileSync(`${process.cwd()}/src/components/UserScreens.jsx`, 'utf8');

describe('a sheet owns the screen it opens on', () => {
  it('stands the bottom bar down while a sheet is open', () => {
    expect(css).toMatch(/body\.modal-open \.mobile-nav \{\s*display: none;?\s*\}/);
    // Scoped to the open sheet: the bar's own rules are untouched, so it is back
    // the moment the sheet closes (the only other `display: none` on the bar is
    // the desktop one, where the sidebar replaces it).
    expect(css).toMatch(/\.mobile-nav \{\s*position: fixed; z-index: 40;/);
    // The page behind it still cannot scroll.
    expect(css).toMatch(/body\.modal-open \{\s*overflow: hidden;?\s*\}/);
  });

  it('keeps the sheet’s actions in a pinned footer, not at the end of a scroll', () => {
    // The card is a column: header and footer `flex: none`, body the only scroller.
    const footer = /\.modal-footer \{([^}]*)\}/.exec(css);
    expect(footer).not.toBeNull();
    expect(footer[1]).toContain('flex: none');
    expect(footer[1]).toContain('justify-content: flex-end');
    // A sheet with a form gets the same treatment through `.modal-form-actions`
    // — but its two buttons are split: "Edit Profile, customer side button
    // alignment need one in left one in right." Cancel owns the left edge,
    // Save the right; neither is stretched, the row is only spread.
    const actions = /\.modal-form-actions \{([^}]*)\}/.exec(css);
    expect(actions).not.toBeNull();
    expect(actions[1]).toContain('display: flex');
    expect(actions[1]).toContain('justify-content: space-between');
    expect(actions[1]).not.toContain('justify-content: flex-end');
    expect(actions[1]).toContain('width: 100%');
  });

  it('puts the customer’s Cancel / Save in that footer', () => {
    // The two buttons are the sheet's `footer`, and Save reaches the form by id.
    expect(users).toMatch(/title="Edit Profile"\s*\n\s*footer=\{\(/);
    expect(users).toContain('form="customer-profile-form"');
    expect(users).toContain('id="customer-profile-form"');
    // The old in-body action row is gone from this sheet.
    expect(users).not.toMatch(/<Field label="Mobile Number"[\s\S]{0,400}<div className="form-actions">/);
  });
});
