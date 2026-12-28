import { describe, it, expect } from 'vitest';
import { salonPublicUrl } from './routes';

// "/salon/<id> a salon's public page (the shareable link)" — the URL contract in
// routes.js. The partner's "copy salon page link" row and the customer's share
// button on a salon page must hand out the same address, so both ask this
// builder. The profile payload carries `salonId`, a list row carries `id`.
describe('salonPublicUrl', () => {
  it('builds the public page of a salon from either field name', () => {
    expect(salonPublicUrl({ salonId: 'abc 123' }, 'https://mynaai.in')).toBe('https://mynaai.in/salon/abc%20123');
    expect(salonPublicUrl({ id: 'salon-9' }, 'https://mynaai.in')).toBe('https://mynaai.in/salon/salon-9');
    // A record carrying both is one salon: the profile id wins.
    expect(salonPublicUrl({ salonId: 'salon-1', id: 'stale' }, 'https://mynaai.in')).toBe('https://mynaai.in/salon/salon-1');
  });

  it('does not double the slash when the origin ends in one', () => {
    expect(salonPublicUrl({ salonId: 'a1' }, 'https://mynaai.in/')).toBe('https://mynaai.in/salon/a1');
  });

  it('falls back to the current origin', () => {
    expect(salonPublicUrl({ salonId: 'a1' })).toBe(`${window.location.origin}/salon/a1`);
  });

  it('returns nothing at all when there is no id to link to', () => {
    // Better an empty string the caller can refuse than "/salon/undefined".
    expect(salonPublicUrl({}, 'https://mynaai.in')).toBe('');
    expect(salonPublicUrl(null, 'https://mynaai.in')).toBe('');
  });
});
