import { beforeEach, describe, expect, it } from 'vitest';
import { peekPendingRoute, popPendingRoute, stashPendingRoute } from './pendingRoute';

// The guest's resume target is written when an account-gated action is tapped
// and read twice afterwards: once to draw the login page's "Browse salons" link
// (which must not use the value up) and once when the link is tapped.
describe('the pending guest route', () => {
  beforeEach(() => sessionStorage.clear());

  it('is visible to the link and still there for the tap', () => {
    stashPendingRoute('/salon/salon-9');

    expect(peekPendingRoute()).toBe('/salon/salon-9');
    expect(peekPendingRoute()).toBe('/salon/salon-9');
    expect(popPendingRoute()).toBe('/salon/salon-9');
    // …and only the tap uses it up.
    expect(peekPendingRoute()).toBe('');
    expect(popPendingRoute()).toBe('');
  });

  it('never holds the login page or an empty root', () => {
    stashPendingRoute('/login');
    stashPendingRoute('/login?returnTo=%2FshopCheckout');
    stashPendingRoute('/');
    stashPendingRoute('');

    expect(peekPendingRoute()).toBe('');
  });

  it('accepts a legacy hash route', () => {
    stashPendingRoute('#/salon/salon-4');
    expect(peekPendingRoute()).toBe('/salon/salon-4');
  });
});
