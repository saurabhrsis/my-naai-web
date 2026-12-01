import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The client's mobile-app screenshots are the reference for what a PHONE shows
// (docs/theme-reference.jpeg). On a phone the home page is the app's first
// screen: one promo card, four category tiles, then "Top Rated Salons" with
// View All. The four salons it lists are the best rated ones, so the list is
// ordered by rating on that breakpoint only — the desktop page keeps the API
// order and the website heading.
//
// CSS decides what is VISIBLE (all of it lives in the 639px block in
// styles.css); this file pins the parts JavaScript owns: the ordering, the
// View All cap, the tiles' actions and the rating on each card.

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return { ...actual, getFileUrl: value => value };
});

import { HomeScreen } from './UserScreens';
import { api } from '../lib/api';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// The page waits on the browser's location answer before drawing the list, so
// one microtask tick is not enough. Poll for the list instead of guessing a
// delay: the first mount in a cold test run can take longer than the rest.
const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 30)); });
const waitFor = async (predicate, timeout = 2000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await flush();
  }
  return Boolean(predicate());
};

let container;
let root;
let navigate;

// One salon per rating, deliberately listed WORST first so the phone order is
// visibly different from the API's.
const salons = [
  { salonId: 'salon-1', salonName: 'Nearest Unrated', addressLine1: 'Wardha Road', city: 'Nagpur', rating: 3.9, isOpen: true },
  { salonId: 'salon-2', salonName: 'Second Best', addressLine1: 'Dharampeth', city: 'Nagpur', rating: 4.4, isOpen: true },
  { salonId: 'salon-3', salonName: 'Best In Town', addressLine1: 'Sadar', city: 'Nagpur', rating: 4.9, isOpen: true },
  { salonId: 'salon-4', salonName: 'Fourth', addressLine1: 'Civil Lines', city: 'Nagpur', rating: 4.1, isOpen: true },
  { salonId: 'salon-5', salonName: 'Fifth', addressLine1: 'Ramdaspeth', city: 'Nagpur', rating: 4.6, isOpen: true },
];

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
  await waitFor(() => container.querySelector('.salon-card') || container.querySelector('.empty-state'));
};

const cardNames = () => Array.from(container.querySelectorAll('.salon-card h3')).map(node => node.textContent);

beforeEach(() => {
  localStorage.clear();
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
  vi.restoreAllMocks();
});

describe('phone home — the app screen', () => {
  it('orders the list by rating and caps it at four salons', async () => {
    setPhone(true);
    await mount();

    expect(cardNames()).toEqual(['Best In Town', 'Fifth', 'Second Best', 'Fourth', 'Nearest Unrated']);
    expect(container.querySelector('.home-app-section-head h2').textContent).toBe('Top Rated Salons');
    // The stylesheet hides cards five and up while the grid is a preview.
    expect(container.querySelector('.salon-grid').classList.contains('is-preview')).toBe(true);
  });

  it('opens the rest of the list with View All, and closes it again', async () => {
    setPhone(true);
    await mount();

    const button = () => container.querySelector('.home-app-section-head button');
    expect(button().textContent).toContain('View All');
    expect(button().getAttribute('aria-expanded')).toBe('false');

    await act(async () => { button().click(); });
    await flush();
    expect(button().textContent).toContain('Show Less');
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.salon-grid').classList.contains('is-preview')).toBe(false);

    await act(async () => { button().click(); });
    await flush();
    expect(container.querySelector('.salon-grid').classList.contains('is-preview')).toBe(true);
  });

  it('shows the rating on every salon card', async () => {
    setPhone(true);
    await mount();

    const ratings = Array.from(container.querySelectorAll('.salon-card-rating')).map(node => node.textContent.replace('Rated', '').trim());
    expect(ratings[0]).toBe('4.9');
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
    expect(tiles[2].getAttribute('aria-pressed')).toBe('true');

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
    expect(hero.querySelector('.home-app-hero-cta').textContent).toContain('Explore Now');
  });
});

describe('desktop home — unchanged', () => {
  it('keeps the API order and no View All cap', async () => {
    setPhone(false);
    await mount();

    // All five cards, in the order the API sent them.
    expect(cardNames()).toEqual(['Nearest Unrated', 'Second Best', 'Best In Town', 'Fourth', 'Fifth']);
    expect(container.querySelectorAll('.salon-card')).toHaveLength(5);
    // The website heading is still the one that reads on desktop.
    expect(container.querySelector('.section-heading h2').textContent).toBe('Salons near you');
  });
});
