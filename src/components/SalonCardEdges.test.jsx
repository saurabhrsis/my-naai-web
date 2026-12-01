import { existsSync } from 'node:fs';
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// The salon card has to survive whatever the API sends: a 40-character name, a
// one-word name, an address that fills a paragraph, "12.4 km", a salon that is
// closed, one on its weekly off, and one with no photo at all. The card is a
// fixed box on a phone, so every one of those cases is a way to push the Book
// button out of it — this suite renders each extreme and checks the box holds.

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return { ...actual, getFileUrl: value => value };
});

import { HomeScreen } from './UserScreens';
import { api } from '../lib/api';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const SALON_SHAPE = {
  addressLine1: 'Dharampeth, Nagpur',
  city: 'Nagpur',
  distance: 0.4,
  isOpen: true,
  rating: 4.6,
};

const ALL_DAY = [{ openingTime: '00:00:00', closingTime: '23:59:00', holidayDays: [] }];

const SALONS = [
  {
    ...SALON_SHAPE,
    salonId: 'long-name',
    salonName: 'The Absolutely Extraordinary Golden Scissors Family Grooming Studio And Spa',
    distance: 12.4,
    businessHours: ALL_DAY,
  },
  { ...SALON_SHAPE, salonId: 'short-name', salonName: 'A', rating: 0, distance: 0.4 },
  {
    ...SALON_SHAPE,
    salonId: 'long-address',
    salonName: 'Urban Cut Studio',
    addressLine1: 'Shop 14, Second Floor, Opposite The Big Market Gate, Dharampeth Main Road, Near The Water Tank, Nagpur',
    distance: 0.05,
  },
  { ...SALON_SHAPE, salonId: 'closed', salonName: 'Closed For The Day', isOpen: false },
  { ...SALON_SHAPE, salonId: 'no-distance', salonName: 'No Distance', distance: 0 },
  {
    ...SALON_SHAPE,
    salonId: 'broken-photo',
    salonName: 'Broken Photo Salon',
    imageUrl: 'https://cdn.example.invalid/broken.jpg',
  },
];

// The client's own salon interior, shipped with the app. Every place a salon
// photo can be missing points here.
const DEFAULT_SALON_PHOTO = '/assets/brand/default-salon.jpg';

let container;
let root;

const flush = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const waitFor = async (predicate, timeout = 2000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return true;
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  }
  return Boolean(predicate());
};

const mount = async () => {
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<HomeScreen session={{ userId: 'user-1', user: { fullName: 'Saurabh' } }} navigate={() => {}} notify={() => {}} />);
  });
  await waitFor(() => container.querySelectorAll('.salon-card').length === SALONS.length);
};

// Look the card up by its name: the screen is free to order the list (nearest
// first, once a location is known), and a positional index would silently test
// the wrong salon.
const card = id => {
  const salon = SALONS.find(item => item.salonId === id);
  return Array.from(container.querySelectorAll('.salon-card'))
    .find(node => node.querySelector('h3')?.textContent === salon.salonName);
};
const bodyParts = node => Array.from(node.querySelector('.salon-card-body').children).map(child => child.className.split(' ')[0]);

beforeEach(() => {
  localStorage.clear();
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  vi.spyOn(api, 'userSalonList').mockResolvedValue({ status: 'SUCCESS', data: { salons: SALONS, hasMore: false } });
  vi.spyOn(api, 'userSalonListPublic').mockResolvedValue({ status: 'SUCCESS', data: { salons: SALONS, hasMore: false } });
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

describe('every card is the same four rows', () => {
  it('keeps heading → meta → address → footer in that order, whatever the data', async () => {
    await mount();

    for (const salon of SALONS) {
      const node = card(salon.salonId);
      expect(node, salon.salonId).not.toBeNull();
      // A long name, a one-letter name, a long address, no distance, closed —
      // all of them render the same skeleton, so no card can look "half empty".
      expect(bodyParts(node), salon.salonId).toEqual(['salon-card-heading', 'salon-card-meta', 'salon-address', 'salon-card-footer']);
      // And the button is always the last thing in the card.
      expect(node.querySelector(':scope > .salon-card-body').lastElementChild.className).toContain('salon-card-footer');
    }
  });

  it('holds a 70-character name in two clamped lines', async () => {
    await mount();

    const title = card('long-name').querySelector('h3');
    expect(title.textContent).toBe('The Absolutely Extraordinary Golden Scissors Family Grooming Studio And Spa');
    // The clamp is CSS; the element must still be the whole string (a truncated
    // string in the DOM would break search and screen readers).
    expect(title.textContent.length).toBeGreaterThan(60);
  });

  it('shows a one-letter name without leaving the card looking empty', async () => {
    await mount();

    const node = card('short-name');
    expect(node.querySelector('h3').textContent).toBe('A');
    // The meta row and address are still there, so the card is not a lone
    // letter over half a screen of nothing.
    expect(node.querySelector('.salon-status').textContent).toBe('Open now');
    expect(node.querySelector('.salon-address').textContent).toContain('Dharampeth');
    // A rating of 0 is not advertised at all.
    expect(node.querySelector('.salon-card-rating')).toBeNull();
  });

  it('writes a long address into one ellipsised line', async () => {
    await mount();

    const address = card('long-address').querySelector('.salon-address span');
    expect(address.textContent).toContain('Shop 14');
    // The whole address stays in the DOM; CSS gives it one ellipsised line.
    expect(address.textContent.length).toBeGreaterThan(80);
  });
});

describe('distance and status', () => {
  it('prints the distance in its own bounded span', async () => {
    await mount();

    // "12.4 km" is the widest label the formatter produces and it still fits.
    expect(card('long-name').querySelector('.salon-distance-copy').textContent).toBe('12.4 km');
    // Under 100 m reads as "< 0.1 km", not "0 km".
    expect(card('long-address').querySelector('.salon-distance-copy').textContent).toBe('< 0.1 km');
  });

  it('always reads in km, however far away the salon is', async () => {
    await mount();

    for (const salon of SALONS) {
      if (!salon.distance) continue;
      const copy = card(salon.salonId).querySelector('.salon-distance-copy').textContent;
      // One compact label: "12.4 km", "0.4 km", "< 0.1 km" — never a bare
      // number and never metres.
      expect(copy, salon.salonId).toMatch(/^(< 0\.1|\d+(\.\d)?) km$/);
    }
  });

  it('shows nothing but the status when no distance can be worked out', async () => {
    await mount();

    const node = card('no-distance');
    // No kilometre figure to print, and no stand-in either: the space beside the
    // status pill stays empty rather than carrying a chip that admits the number
    // is missing.
    expect(node.querySelector('.salon-distance')).toBeNull();
    expect(node.querySelector('.salon-locate')).toBeNull();
    expect(node.querySelector('.salon-kind')).toBeNull();
    expect(node.querySelector('.salon-card-meta').children).toHaveLength(1);
    expect(node.querySelector('.salon-status').textContent).toBe('Open now');
  });

  it('puts the salon type on the photo, where the phone card can afford it', async () => {
    await mount();

    for (const salon of SALONS) {
      // "MEN" / "WOMEN" / "UNISEX" — the chip the phone card shows in place of
      // the uppercase line it has no room for.
      expect(card(salon.salonId).querySelector('.salon-type-badge').textContent, salon.salonId).toBe('UNISEX');
    }
  });

  it('disables the button on a closed salon, and says why', async () => {
    await mount();

    const node = card('closed');
    expect(node.querySelector('.salon-status').classList.contains('closed')).toBe(true);
    expect(node.querySelector('.salon-status').textContent).toBe('Closed');
    const cta = node.querySelector('.card-book-button');
    expect(cta.disabled).toBe(true);
    expect(cta.textContent).toBe('Closed');
    // The open ones are still bookable.
    expect(card('long-name').querySelector('.card-book-button').disabled).toBe(false);
  });
});

describe('the client’s default salon photo', () => {
  it('ships as a real file, so no card can render a broken frame', () => {
    expect(existsSync(`${process.cwd()}/public${DEFAULT_SALON_PHOTO}`)).toBe(true);
  });

  it('fills the photo frame of a salon that has not uploaded one', async () => {
    await mount();

    const image = card('short-name').querySelector('img.salon-card-image');
    expect(image.getAttribute('src')).toBe(DEFAULT_SALON_PHOTO);
    // A photograph fills its frame: it is not letterboxed like the old monogram.
    expect(image.className).not.toContain('image-fallback-tile');
  });

  it('replaces a photo that fails to load instead of leaving the frame blank', async () => {
    await mount();

    const image = card('broken-photo').querySelector('img.salon-card-image');
    expect(image.getAttribute('src')).toBe('https://cdn.example.invalid/broken.jpg');
    await act(async () => { image.dispatchEvent(new Event('error')); });
    await flush();

    expect(card('broken-photo').querySelector('img.salon-card-image').getAttribute('src')).toBe(DEFAULT_SALON_PHOTO);
  });
});

describe('the male / female filter is a mark, not a word', () => {
  it('draws an icon and keeps the word for a screen reader', async () => {
    await mount();

    const buttons = Array.from(container.querySelectorAll('.home-search-row .gender-toggle button'));
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.querySelector('svg')).not.toBeNull();
      // The visible label is gone; the accessible name and the sr-only text stay,
      // so the control still reads "Male" / "Female".
      expect(button.getAttribute('aria-label')).toBeTruthy();
      expect(button.querySelector('.sr-only')).not.toBeNull();
      expect(button.textContent).toBe(button.getAttribute('aria-label'));
    }
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['Male', 'Female']);
  });

  it('still filters the list by gender', async () => {
    await mount();

    const female = container.querySelectorAll('.home-search-row .gender-toggle button')[1];
    await act(async () => { female.click(); });
    await flush();

    expect(female.getAttribute('aria-pressed')).toBe('true');
    const last = api.userSalonList.mock.calls.at(-1)?.[0];
    expect(last?.genderType).toBe('female');
  });
});
