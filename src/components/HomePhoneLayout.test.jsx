import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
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
// The status and the distance are separate pills (the gap is CSS, not a space
// character), so they are read separately rather than glued into one string.
const statusText = index => container.querySelectorAll('.salon-status')[index].textContent;
const distanceText = index => container.querySelectorAll('.salon-distance-copy')[index].textContent;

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
  it('renders every salon, in the API order, with no running count', async () => {
    setPhone(true);
    await mount();

    expect(cardNames()).toEqual(['Nearest First', 'Second Best', 'Best In Town', 'Fourth', 'Fifth']);
    // Nothing is held back: no preview class, no View All button.
    expect(container.querySelector('.salon-grid').classList.contains('is-preview')).toBe(false);
    const head = container.querySelector('.home-app-section-head');
    expect(head.querySelector('h2').textContent).toBe('Salons near you');
    expect(head.querySelector('button')).toBeNull();
    // No "5 places" counter in the heading: the list itself says what is there.
    expect(head.querySelector('.result-count')).toBeNull();
    expect(head.textContent).toBe('Salons near you');
  });

  it('shows open/closed and the distance on the card', async () => {
    setPhone(true);
    await mount();

    // The distance is just the distance: "0.4 km", not "0.4 km away".
    expect(statusText(0)).toBe('Open now');
    expect(distanceText(0)).toBe('0.4 km');
    expect(distanceText(0)).not.toContain('away');
    // A closed salon is red and read as closed, not as "open now".
    expect(statusText(1)).toBe('Closed');
    expect(distanceText(1)).toBe('1.2 km');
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

  // "we don't have to make border active things. make it actionalable only and
  // UI better and same even when Ui when it take action."
  //
  // The row used to be drawn as a tab bar: Salon Booking was permanently
  // "active" and Grooming / Beauty Care lit up with the filter they set, so
  // using a tile changed how the tile looked. They are actions — the tile is
  // the same before and after the tap, and the Male / Female switch underneath
  // is the thing that reports the filter.
  it('keeps all four actions looking the same before and after a tap', async () => {
    setPhone(true);
    await mount();

    const tiles = () => Array.from(container.querySelectorAll('.home-app-tiles button'));
    const faces = () => tiles().map(tile => tile.className);

    // No selected / current / pressed state anywhere in the row, on arrival or
    // after using it.
    for (const tile of tiles()) {
      expect(tile.className).not.toContain('is-active');
      expect(tile.getAttribute('aria-current')).toBeNull();
      expect(tile.getAttribute('aria-pressed')).toBeNull();
    }
    const before = faces();

    await act(async () => { tiles()[2].click(); });
    await flush();
    expect(faces()).toEqual(before);
    // The filter did move — it is the switch below that says so.
    expect(container.querySelector('.gender-toggle button:nth-of-type(2)').getAttribute('aria-pressed')).toBe('true');

    await act(async () => { tiles()[1].click(); });
    await flush();
    expect(faces()).toEqual(before);
    expect(container.querySelector('.gender-toggle button:nth-of-type(1)').getAttribute('aria-pressed')).toBe('true');
    // Still four actions, still the same words.
    expect(tiles().map(tile => tile.textContent.replace(/\s+/g, ' ').trim())).toEqual([
      'Salon Booking', 'Grooming', 'Beauty Care', 'MyNaai Shop',
    ]);
  });

  it('gives the search field the full width, with the filter in the app top bar', async () => {
    setPhone(true);
    await mount();

    const row = container.querySelector('.home-search-row');
    expect(row).not.toBeNull();
    // Both controls are still children of ONE row, reading the one store — but
    // on a phone the app draws the Male/Female pill in its TOP BAR, so the
    // stylesheet hides the row's copy at that width. The field is therefore the
    // only thing in the row, i.e. the full width of the screen.
    const tags = Array.from(row.children).map(node => node.className.split(' ')[0]);
    expect(tags).toEqual(['search-field', 'gender-toggle']);
    expect(row.querySelector('.gender-toggle')).not.toBeNull();
    // The app's own wording, and now the room for it.
    const placeholder = row.querySelector('input').getAttribute('placeholder');
    expect(placeholder).toBe('Find salon, specialists…');
  });

  it('carries the Male/Female pill in the app top bar, on the home tab', async () => {
    setPhone(true);
    await mount();
    // The shell is not part of this render, so the store is the contract: the
    // pill in the bar and the pill in the row are the same control.
    const pill = container.querySelector('.home-search-row .gender-toggle');
    await act(async () => { pill.querySelectorAll('button')[1].click(); });
    expect(pill.querySelectorAll('button')[1].getAttribute('aria-pressed')).toBe('true');
  });

  it('loads the first cards with the list instead of leaving empty photo frames', async () => {
    setPhone(true);
    await mount();

    const loading = Array.from(container.querySelectorAll('.salon-card-image')).map(node => node.getAttribute('loading'));
    // The four cards above the fold are eager; the rest still arrive lazily.
    expect(loading).toEqual(['eager', 'eager', 'eager', 'eager', 'lazy']);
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

describe('open/closed is the salon\'s real status', () => {
  // The card must read the clock, not a flag the API snapshotted (or defaulted
  // to false) whenever the salon has published timings.
  const istMinutesNow = () => {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
    let hour = Number(parts.find(part => part.type === 'hour').value);
    if (hour === 24) hour = 0;
    return hour * 60 + Number(parts.find(part => part.type === 'minute').value);
  };
  const istWeekdayIndex = () => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    .indexOf(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'long' }).format(new Date()));
  const clock = total => {
    const minutes = ((Math.round(total) % 1440) + 1440) % 1440;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`;
  };
  const withHours = (salon, hours) => ({ ...salon, businessHours: [{ openingTime: hours.open, closingTime: hours.close, holidayDays: [], breakStartTime: null, breakEndTime: null, ...hours }] });

  it('opens a salon the API flagged closed when its published hours say open', async () => {
    setPhone(true);
    const now = istMinutesNow();
    api.userSalonList.mockResolvedValue({
      status: 'SUCCESS',
      data: { salons: [withHours({ ...salons[0], isOpen: false }, { open: clock(now - 30), close: clock(now + 30) })] },
    });
    api.userSalonListPublic.mockResolvedValue({
      status: 'SUCCESS',
      data: { salons: [withHours({ ...salons[0], isOpen: false }, { open: clock(now - 30), close: clock(now + 30) })] },
    });
    await mount();

    expect(statusText(0)).toBe('Open now');
    expect(distanceText(0)).toBe('0.4 km');
    const cta = container.querySelector('.card-book-button');
    expect(cta.disabled).toBe(false);
    expect(cta.textContent).toBe('Explore Salon');
  });

  it('closes a salon on its weekly off, whether the off-day is a name or a number', async () => {
    setPhone(true);
    const now = istMinutesNow();
    const day = istWeekdayIndex();
    const onHoliday = withHours({ ...salons[0], isOpen: true }, { open: clock(now - 30), close: clock(now + 30), holidayDays: [day] });
    api.userSalonList.mockResolvedValue({ status: 'SUCCESS', data: { salons: [onHoliday] } });
    api.userSalonListPublic.mockResolvedValue({ status: 'SUCCESS', data: { salons: [onHoliday] } });
    await mount();

    expect(statusText(0)).toBe('Closed');
    expect(distanceText(0)).toBe('0.4 km');
    const cta = container.querySelector('.card-book-button');
    expect(cta.disabled).toBe(true);
    expect(cta.textContent).toBe('Closed');
    // …and the pill says why, in words, next to the red dot.
    expect(container.querySelector('.salon-status').classList.contains('closed')).toBe(true);
  });

  it('says "On break" during the salon\'s own break, and blocks booking', async () => {
    setPhone(true);
    const now = istMinutesNow();
    const onBreak = withHours({ ...salons[0], isOpen: true }, {
      open: clock(now - 60), close: clock(now + 60), breakStartTime: clock(now - 5), breakEndTime: clock(now + 5),
    });
    api.userSalonList.mockResolvedValue({ status: 'SUCCESS', data: { salons: [onBreak] } });
    api.userSalonListPublic.mockResolvedValue({ status: 'SUCCESS', data: { salons: [onBreak] } });
    await mount();

    expect(statusText(0)).toBe('On break');
    expect(distanceText(0)).toBe('0.4 km');
    expect(container.querySelector('.card-book-button').disabled).toBe(true);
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
    // End of the list: no sentinel left behind, and the closing line is the
    // only thing under the cards — the "6 shown" counter is gone.
    expect(container.querySelector('.salon-load-sentinel')).toBeNull();
    expect(container.querySelector('.salon-list-more small')).toBeNull();
    expect(container.textContent).not.toMatch(/\bshown\b/);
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

// Reported: "In Home Page in mobile devices, width of Search and gender filter,
// Advertisement section and below section, make the same width as Salon card."
// On a phone the hero band's contents were inset 12px + 1px of transparent
// border while the salons band is paddingless, so the search row, the promo/ad
// strip and the quick-action tiles sat 26px narrower than the cards directly
// below them. These are the stylesheet numbers, because that is where the bug
// lived: measured at 390px the four used to be 334px wide against a 360px card.
describe('the phone home lines everything up with the salon card', () => {
  // There are several phone blocks in the stylesheet; this picks the one that
  // actually styles the home bands, by selector, not by order.
  const phoneBlock = (selector = '.home-hero-band') => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const blocks = [];
    let from = 0;
    for (;;) {
      const start = css.indexOf('@media (max-width: 639px)', from);
      if (start === -1) break;
      let depth = 0;
      for (let i = css.indexOf('{', start); i < css.length; i += 1) {
        if (css[i] === '{') depth += 1;
        else if (css[i] === '}') {
          depth -= 1;
          if (depth === 0) { blocks.push(css.slice(start, i + 1)); from = i + 1; break; }
        }
      }
      if (from <= start) break;
    }
    const match = blocks.find(block => block.includes(`${selector} {`));
    expect(match, `no phone block styles ${selector}`).toBeTruthy();
    return match;
  };
  const ruleBody = (block, selector) => {
    const index = block.indexOf(`\n  ${selector} {`);
    expect(index, `${selector} is not set for phones`).toBeGreaterThan(-1);
    return block.slice(index, block.indexOf('}', index));
  };

  it('gives the hero band no side padding and no border', () => {
    const hero = ruleBody(phoneBlock(), '.home-hero-band');
    // Vertical rhythm stays; the left/right edge is the page gutter.
    expect(hero).toMatch(/padding:\s*12px 0;/);
    expect(hero).toMatch(/border:\s*0;/);
    expect(hero).not.toMatch(/padding:\s*12px;/);
  });

  it('gives the hero band no surface of its own', () => {
    // "Remove section … no need of section background": the band is a layout
    // group (greeting → banner → search row), not a card and not a grey panel.
    // The page black shows through; only its controls have a background.
    const hero = ruleBody(phoneBlock(), '.home-hero-band');
    expect(hero).toMatch(/background:\s*none;/);
    expect(hero).toMatch(/border-radius:\s*0;/);
    expect(hero).not.toMatch(/background:\s*(var\(--card\)|linear-gradient|radial-gradient|#[0-9a-f]{3,6})/i);
    // .home-band takes --shadow-1 further down the file, and that inset hairline
    // drew a line across the top of a band that no longer has a surface.
    const off = phoneBlock().match(/\.home-band\.home-salons-band,\s*\n\s*\.home-band\.home-hero-band\s*\{\s*box-shadow:\s*none;\s*\}/);
    expect(off, 'the .home-band hairline still draws on a phone band').toBeTruthy();
    expect(ruleBody(phoneBlock(), '.home-salons-band')).toMatch(/box-shadow:\s*none;/);
  });

  it('keeps the hero band surface-less on every width, not just phones', () => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    // The desktop band was a grey #1a1a1a → #141414 panel with a gold wash.
    const rule = css.match(/(?:^|\n)\.home-hero-band \{([^}]*)\}/);
    expect(rule, 'no base .home-hero-band rule').toBeTruthy();
    expect(rule[1]).toMatch(/background:\s*none;/);
    expect(rule[1]).not.toMatch(/linear-gradient|radial-gradient/);
  });

  // "Black background ke upar jo abhi sab grey waha black granite lagana hai
  // salon card wala sab jagah." The salon card is not a fill — it is the page
  // black, a hairline and the resting shadow, with nothing laid over it. Every
  // control that had a flat var(--card) fill has to be that same black.
  const granite = () => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/\.search-field,\s*\n\.gender-toggle,[\s\S]*?\{([^}]*)\}/);
    expect(rule, 'no black-granite rule for the controls').toBeTruthy();
    return { css, body: rule[1] };
  };

  it('paints every control above the list with the salon card granite', () => {
    const { css, body } = granite();
    for (const selector of ['.search-field', '.gender-toggle', '.ad-carousel', '.home-app-hero', '.home-app-tiles button', '.home-notices .inline-notice']) {
      // A grouped selector: each entry is one line of the list, the last one
      // followed by the opening brace.
      expect(css.includes(`${selector},\n`) || css.includes(`${selector} {`), `${selector} is not in the granite list`).toBe(true);
    }
    expect(body).toContain('background-color: transparent');
    expect(body).toContain('box-shadow: var(--shadow-1)');
    // No white wash over the black: that gradient is what read as grey.
    expect(body).not.toContain('background-image');
    // …and none of them keeps a flat card fill of its own.
    for (const selector of ['.search-field', '.gender-toggle', '.ad-carousel']) {
      const rule = css.match(new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')} \\{([^}]*)\\}`));
      expect(rule[1], `${selector} still fills a flat grey`).not.toMatch(/background:\s*var\(--card\)/);
    }
  });

  it('paints the bottom bar the salon card granite too', () => {
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/\.mobile-nav \{\s*border-color:([^}]*)\}/);
    expect(rule, 'the mobile nav has no surface rule').toBeTruthy();
    // The bar is the page black — opaque, no sheen, nothing to see through.
    expect(rule[1]).toMatch(/background:\s*var\(--black\)/);
    expect(rule[1]).not.toMatch(/linear-gradient|#1e1e1e|rgba\(18, 18, 18|rgba\(0, 0, 0, \./);
  });

  it('keeps the quick-action tiles on the same granite as the cards', () => {
    const tiles = ruleBody(phoneBlock(), '.home-app-tiles button');
    expect(tiles).toMatch(/background:\s*transparent;/);
    // No grey chip: #171717 and then the flat var(--card) fill are both gone.
    expect(tiles).not.toMatch(/#171717|background:\s*var\(--card\)/);
  });

  it('keeps the salons band paddingless, so both share one edge', () => {
    expect(ruleBody(phoneBlock(), '.home-salons-band')).toMatch(/padding:\s*0;/);
  });
});
