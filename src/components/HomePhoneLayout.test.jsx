import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The customer home shows the WHOLE list: no "four cards then View All" cap, and
// the next page arrives while you scroll (the sentinel under the grid).
//
// Two things are pinned here that a stylesheet test cannot see:
//   1. every salon the API returned is rendered, in the API's own order, with the
//      heading showing the running count instead of a View All button;
//   2. the scroll sentinel really fetches — including the case that used to fail,
//      where the sentinel was already on screen while the first page was still
//      loading (the one-shot observer callback fired into a busy loader and was
//      never called again).
//
// The card's own metadata (open/closed, distance) is asserted here too, because
// it is the thing the customer reads before deciding to tap.

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return { ...actual, getFileUrl: value => value };
});

import { HomeScreen } from './UserScreens';
import { api } from '../lib/api';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });

let container;
let root;
let navigate;

// Deliberately NOT ordered by rating: the list keeps the API's (nearest-first)
// order, so a page that arrives later is appended instead of shuffling what the
// reader has already seen.
const salons = [
  { salonId: 'salon-1', salonName: 'Nearest First', addressLine1: 'Wardha Road', city: 'Nagpur', rating: 3.9, distance: 0.4, isOpen: true },
  { salonId: 'salon-2', salonName: 'Second Best', addressLine1: 'Dharampeth', city: 'Nagpur', rating: 4.4, distance: 1.2, isOpen: false },
  { salonId: 'salon-3', salonName: 'Best In Town', addressLine1: 'Sadar', city: 'Nagpur', rating: 4.9, distance: 2.6, isOpen: true },
  { salonId: 'salon-4', salonName: 'Fourth', addressLine1: 'Civil Lines', city: 'Nagpur', rating: 4.1, distance: 3.1, isOpen: true },
  { salonId: 'salon-5', salonName: 'Fifth', addressLine1: 'Ramdaspeth', city: 'Nagpur', rating: 4.6, distance: 4.8, isOpen: true },
];

// jsdom has no IntersectionObserver. The stub keeps every instance so a test can
// say "the bottom of the page is in view" the way a scroll would.
const observers = [];
class FakeObserver {
  constructor(callback) { this.callback = callback; observers.push(this); }
  observe() {}
  unobserve() {}
  disconnect() { const at = observers.indexOf(this); if (at !== -1) observers.splice(at, 1); }
}
const enterView = async () => {
  const last = observers[observers.length - 1];
  expect(last).toBeTruthy();
  await act(async () => { last.callback([{ isIntersecting: true }]); });
  await flush();
};

const setPhone = phone => {
  window.matchMedia = () => ({ matches: phone, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
};

const mount = async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<HomeScreen session={{ userId: 'user-1', user: { fullName: 'Saurabh' } }} navigate={navigate} notify={() => {}} />);
  });
  await waitFor(() => container.querySelector('.salon-card'));
};

const waitFor = async (predicate, timeout = 2000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  return Boolean(predicate());
};

const cardNames = () => Array.from(container.querySelectorAll('.salon-card h3')).map(node => node.textContent);
const metaText = index => container.querySelectorAll('.salon-card-meta')[index].textContent.replace(/\s+/g, ' ').trim();

beforeEach(() => {
  localStorage.clear();
  observers.length = 0;
  window.IntersectionObserver = FakeObserver;
  navigate = vi.fn();
  vi.spyOn(api, 'userSalonList').mockResolvedValue({ status: 'SUCCESS', data: { salons } });
  vi.spyOn(api, 'userSalonListPublic').mockResolvedValue({ status: 'SUCCESS', data: { salons } });
  vi.spyOn(api, 'userAds').mockResolvedValue({ status: 'SUCCESS', data: { ads: [] } });
});

afterEach(() => {
  if (root) act(() => root.unmount());
  container?.remove();
  root = null;
  container = null;
  delete window.matchMedia;
  delete window.IntersectionObserver;
  vi.restoreAllMocks();
});

describe('phone home — the whole list', () => {
  it('renders every salon, in the API order, with the running count', async () => {
    setPhone(true);
    await mount();

    expect(cardNames()).toEqual(['Nearest First', 'Second Best', 'Best In Town', 'Fourth', 'Fifth']);
    // Nothing is held back: no preview class, no View All button.
    expect(container.querySelector('.salon-grid').classList.contains('is-preview')).toBe(false);
    const head = container.querySelector('.home-app-section-head');
    expect(head.querySelector('h2').textContent).toBe('Salons near you');
    expect(head.querySelector('button')).toBeNull();
    expect(head.querySelector('.result-count').textContent).toBe('5 places');
  });

  it('shows open/closed and the distance on the card', async () => {
    setPhone(true);
    await mount();

    expect(metaText(0)).toBe('Open now 0.4 km away');
    // A closed salon is red and read as closed, not as "open now".
    expect(metaText(1)).toBe('Closed 1.2 km away');
    const statuses = Array.from(container.querySelectorAll('.salon-card .salon-status'));
    expect(statuses[0].classList.contains('open')).toBe(true);
    expect(statuses[1].classList.contains('closed')).toBe(true);
    // The dots are not the only signal — the words are there for screen readers
    // and for anyone who cannot see the colour.
    expect(statuses[1].textContent).toBe('Closed');
  });

  it('shows the rating on every salon card', async () => {
    setPhone(true);
    await mount();

    const ratings = Array.from(container.querySelectorAll('.salon-card-rating')).map(node => node.textContent.replace('Rated', '').trim());
    expect(ratings[0]).toBe('3.9');
    expect(ratings).toHaveLength(5);
  });

  it('gives the four app categories a tile each, and they do something', async () => {
    setPhone(true);
    await mount();

    const tiles = Array.from(container.querySelectorAll('.home-app-tiles button'));
    expect(tiles).toHaveLength(4);
    expect(tiles.map(tile => tile.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Salon Booking', 'Grooming', 'Beauty Care', 'MyNaai Shop',
    ]);

    // Grooming/Beauty Care are the Male/Female filter, one tap each.
    const female = container.querySelector('.gender-toggle button:nth-of-type(2)');
    expect(female.getAttribute('aria-pressed')).toBe('false');
    await act(async () => { tiles[2].click(); });
    await flush();
    expect(female.getAttribute('aria-pressed')).toBe('true');

    // …and the Shop tile opens the shop.
    await act(async () => { tiles[3].click(); });
    await flush();
    expect(navigate).toHaveBeenCalledWith('shop');
  });

  it('draws one promo card on a phone, the app-style banner', async () => {
    setPhone(true);
    await mount();

    const hero = container.querySelector('.home-app-hero');
    expect(hero).not.toBeNull();
    expect(hero.textContent).toContain('Your Style.');
    expect(hero.textContent).toContain('Your Choice.');
  });
});

describe('the list pages itself as you scroll', () => {
  it('fetches the next page when the bottom of the list comes into view', async () => {
    setPhone(true);
    api.userSalonList.mockImplementation(({ page }) => Promise.resolve({
      status: 'SUCCESS',
      data: page === 2
        ? { salons: [{ salonId: 'salon-6', salonName: 'Sixth', addressLine1: 'Sitabuldi', city: 'Nagpur', rating: 4.2, distance: 5.4, isOpen: true }], hasMore: false }
        : { salons, hasMore: true },
    }));
    await mount();

    expect(cardNames()).toHaveLength(5);
    // A page is waiting: the sentinel exists and the fallback button is there.
    expect(container.querySelector('.salon-load-sentinel')).not.toBeNull();
    expect(container.textContent).toContain('Load more salons');

    await enterView();
    await waitFor(() => cardNames().length === 6);

    expect(cardNames()[5]).toBe('Sixth');
    // The page was requested once, with page=2.
    expect(api.userSalonList).toHaveBeenCalledTimes(2);
    expect(api.userSalonList.mock.calls[1][0]).toMatchObject({ page: 2 });
    // End of the list: no sentinel left behind, and the count is honest.
    expect(container.querySelector('.salon-load-sentinel')).toBeNull();
    expect(container.querySelector('.salon-list-more small').textContent).toBe('6 shown');
    expect(container.textContent).not.toContain('Load more salons');
  });

  it('still fetches when the sentinel was already in view during the first load', async () => {
    // The reported "it does not fetch when I scroll" case: a short first page
    // means the sentinel is on screen before the request finishes, and the old
    // one-shot observer dropped that page for good.
    setPhone(true);
    api.userSalonList.mockImplementation(({ page }) => Promise.resolve({
      status: 'SUCCESS',
      data: page === 2
        ? { salons: [{ salonId: 'salon-6', salonName: 'Sixth', addressLine1: 'Sitabuldi', city: 'Nagpur', rating: 4.2, distance: 5.4, isOpen: true }], hasMore: false }
        : { salons: salons.slice(0, 2), hasMore: true },
    }));
    await mount();

    // The observer reports the sentinel as visible while the list is still
    // settling; the page must still arrive.
    await enterView();
    await waitFor(() => cardNames().length === 3);

    expect(cardNames()).toEqual(['Nearest First', 'Second Best', 'Sixth']);
  });
});

describe('desktop home — unchanged', () => {
  it('keeps the API order and the website heading', async () => {
    setPhone(false);
    await mount();

    expect(cardNames()).toEqual(['Nearest First', 'Second Best', 'Best In Town', 'Fourth', 'Fifth']);
    expect(container.querySelectorAll('.salon-card')).toHaveLength(5);
    expect(container.querySelector('.section-heading h2').textContent).toBe('Salons near you');
  });
});
