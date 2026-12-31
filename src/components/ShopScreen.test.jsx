import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfirmProvider } from './ConfirmDialog';
import { ShopProductCard, ShopProductDetailScreen, ShopQuantityControl, ShopScreen } from './ShopScreen';
import { ShopCartScreen, ShopCheckoutScreen } from './ShopCartCheckout';
import { ShopOrderScreen, ShopOrdersScreen } from './ShopOrders';
import { addToCart, clearShopStorage, findOrder, placeOrder, readCart, readOrders, setOrderSyncState } from '../lib/shopOrders';
import { resetShopSettingsCache } from '../lib/shopSettings';

const { shopProductList, shopProductListPublic, shopSettingsGet, shopSettingsGetPublic, shopOrderCreate } = vi.hoisted(() => ({
  shopProductList: vi.fn(),
  shopProductListPublic: vi.fn(),
  shopSettingsGet: vi.fn(),
  shopSettingsGetPublic: vi.fn(),
  shopOrderCreate: vi.fn(),
}));

// The order is only real once `POST /api/shop-orders/create` accepts it, so the
// checkout tests drive that call. It is mocked at the sync layer (a real
// registration is covered in shopServerSync.test.js).
vi.mock('../lib/shopServerSync', async () => {
  const actual = await vi.importActual('../lib/shopServerSync');
  return { ...actual, registerServerOrder: shopOrderCreate };
});

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  // The shop now browses the company catalog (shop_products) — the mock
  // answers the new endpoint; the old marketplace one is left as-is.
  // shopSettingsGet answers the admin-managed shop rules (tests that need
  // custom rules re-mock it; the default is the historic 499/49 bill).
  // The public storefront endpoints (the ones the website calls with no token)
  // mirror the partner ones here, so a guest test never reaches the network.
  return {
    ...actual,
    api: { ...actual.api, shopProductList, shopProductListPublic, shopSettingsGet, shopSettingsGetPublic },
  };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PRODUCT_FIXTURES = [
  { productId: 'sp1', productName: 'Beard Oil 30ml', price: 199, rating: 4.5, isAvailable: true },
  { productId: 'sp2', productName: 'Keratin Shampoo 200ml', price: 499, mrp: 600, rating: 4.8, isAvailable: true },
  { productId: 'sp3', productName: 'Hair Clipper Pro', price: 1499, rating: 4.2, isAvailable: true },
  { productId: 'sp4', productName: 'Face Scrub', price: 399, rating: 4.0, isAvailable: true },
  { productId: 'sp5', productName: 'Out of stock wax', price: 99, isAvailable: false },
  // Two more hair-care items so the details page has same-category suggestions.
  { productId: 'sp6', productName: 'Argan Hair Serum 100ml', price: 449, mrp: 549, rating: 4.3, isAvailable: true },
  { productId: 'sp7', productName: 'Repair Hair Mask 250ml', price: 399, rating: 4.1, isAvailable: true },
  // Unavailable on purpose (grid stays at 6) but reachable by direct link —
  // it carries two photos so the details gallery has something to switch.
  { productId: 'sp8', productName: 'Twin Image Shampoo 100ml', price: 299, rating: 4.0, isAvailable: false, productImage: 'img-a.jpg, img-b.jpg' },
];

const SESSION = {
  role: 'SALON',
  userId: 'salon-1',
  user: {
    salon: {
      salonName: 'Golden Scissors',
      ownerName: 'Ramesh Kumar',
      phoneNumber: '9876543210',
      addressLine1: '12 Main Road',
      city: 'Nagpur',
      state: 'Maharashtra',
      pincode: '440010',
    },
  },
};

// The same shop, opened by a signed-in customer instead of a salon partner.
const CUSTOMER_SESSION = {
  role: 'USER',
  userId: 'user-9',
  user: { fullName: 'Sneha Waghmare', phoneNumber: '9876543210', city: 'Nagpur', state: 'Maharashtra', pincode: '440010' },
};

const flush = async () => { await act(async () => { await Promise.resolve(); }); };

async function render(element) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<ConfirmProvider>{element}</ConfirmProvider>);
  });
  await flush();
  return { container, root };
}

function buttonByText(label, root = document.body) {
  return Array.from(root.querySelectorAll('button')).find(node => node.textContent.trim().replace(/\s+/g, ' ') === label);
}

function buttonsContaining(text, root = document.body) {
  return Array.from(root.querySelectorAll('button')).filter(node => node.textContent.includes(text));
}

// The shop's phone behaviour is CSS-only (grid columns, image fit, the floating
// bar's geometry), so those guarantees are pinned by reading the stylesheet.
// The walker keeps each rule's enclosing `@media` in `context`, so an assertion
// can tell the phone rule from the laptop one.
function shopCssRules() {
  const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  let context = '';
  let selector = '';
  let buffer = '';
  let depth = 0;
  for (const char of css) {
    if (char === '{') {
      depth += 1;
      if (depth === 1 && /^\s*@/.test(buffer)) { context = buffer.trim(); selector = ''; } else selector = buffer.trim();
      buffer = '';
    } else if (char === '}') {
      if (selector) rules.push({ selector, context, body: buffer });
      depth -= 1;
      if (depth === 0) context = '';
      buffer = '';
      selector = '';
    } else buffer += char;
  }
  return rules;
}

beforeEach(() => {
  localStorage.clear();
  resetShopSettingsCache(); // each test re-fetches its own rules
  shopProductList.mockReset();
  shopProductList.mockResolvedValue({ status: 'SUCCESS', data: { products: PRODUCT_FIXTURES } });
  shopProductListPublic.mockReset();
  shopProductListPublic.mockImplementation(payload => shopProductList(payload));
  // Shop rules default to the historic bill (₹49 free delivery, above ₹499,
  // no discount, no COD limit) — tests that need other rules re-mock this.
  shopSettingsGet.mockReset();
  shopSettingsGet.mockResolvedValue({
    status: 'SUCCESS',
    data: { freeDeliveryAbove: 499, deliveryFee: 49, discountPercent: 0, codThreshold: 0, codCharges: 0 },
  });
  shopSettingsGetPublic.mockReset();
  shopSettingsGetPublic.mockImplementation(() => shopSettingsGet());
  // The backend accepts orders by default; a rejection test overrides this.
  shopOrderCreate.mockReset();
  shopOrderCreate.mockResolvedValue({ ok: true, code: 'OK', order: null });
  document.body.innerHTML = '';
});

describe('ShopScreen', () => {
  // Reported from the shop: the "Naai Shop" heading looked like a different
  // app's title, and there was an empty band above the search bar. The shop was
  // the only screen using PageHeader's `subtitleBelow` variant; it now renders
  // the plain header every other tab uses, with only a tighter gap below it.
  it('uses the same page header as every other tab', async () => {
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const header = container.querySelector('.page-header');

    expect(header).not.toBeNull();
    // The split variant (a separate top row + its own subtitle element) is the
    // thing that made the title lay out differently.
    expect(header.classList.contains('page-header-split')).toBe(false);
    expect(container.querySelector('.page-header-top')).toBeNull();
    expect(container.querySelector('.page-header-subtitle')).toBeNull();

    // The h1 lives in the shared leading block, like My bookings and Account,
    // so it inherits the same font size and family. There is no tagline under
    // it — page subtitles are gone from the whole app.
    const leading = header.querySelector('.page-header-leading');
    expect(leading.querySelector('h1').textContent).toBe('Naai Shop');
    expect(leading.querySelector('p')).toBeNull();
    // No wrapper row around the title.
    expect(header.firstElementChild).toBe(leading);
  });

  it('never restyles the title: no shop-scoped font or size rule', async () => {
    // The heading must inherit the shared `.page-header-leading h1` exactly.
    // Any `.shop-screen … h1` rule that sets a font or a size is the bug coming
    // back, so the stylesheet itself is checked.
    const { readFileSync } = await import('node:fs');
    const css = readFileSync(`${process.cwd()}/src/styles.css`, 'utf8');
    const rules = css.match(/[^{}]*\{[^}]*\}/g) || [];
    const offenders = rules.filter(rule => {
      const [selector, body] = rule.split('{');
      if (!/\.shop-/.test(selector) || !/h1/.test(selector)) return false;
      return /(^|;|\s)(font-size|font-family|font-weight|font)\s*:/.test(body);
    });
    expect(offenders).toEqual([]);
  });

  it('keeps the search field directly under the heading', async () => {
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const toolbar = container.querySelector('.shop-toolbar');
    expect(toolbar).not.toBeNull();
    // Header, then the toolbar — nothing (no subtitle row, no banner) between.
    expect(container.querySelector('.page-header').nextElementSibling).toBe(toolbar);
  });

  // Reported from the phone: Category and For shared a row and Price dropped to
  // a second one, so the strip read as two rows. The three facets are one line
  // at every width now — the phone rules shrink the box, never the layout.
  it('keeps all three filters on one line at every width', async () => {
    const rows = shopCssRules().filter(rule => /\.shop-filters-selects\b/.test(rule.selector) && /grid-template-columns/.test(rule.body));
    expect(rows.length).toBeGreaterThan(0);
    rows.forEach(rule => {
      const columns = rule.body.match(/grid-template-columns\s*:\s*([^;]+)/)[1].trim();
      expect(columns).toMatch(/^repeat\(3,/);
    });
  });

  it('shows the product photo whole on the card and the details page', () => {
    const fit = selector => shopCssRules()
      .filter(rule => selector.test(rule.selector) && /object-fit/.test(rule.body))
      .map(rule => rule.body.match(/object-fit\s*:\s*([^;]+)/)[1].trim());
    // `cover` cut the top/bottom/corner off every photo that was not exactly
    // the frame's ratio; `contain` never crops.
    expect(fit(/\.shop-card-image\b/)).toEqual(['contain']);
    expect(fit(/\.shop-detail-hero-image\b/)).toEqual(['contain']);
    expect(fit(/\.shop-detail-thumb img\b/)).toEqual(['contain']);
    // A hover zoom on a contained photo crops it again by definition.
    const zoom = shopCssRules().filter(rule => /\.shop-card.*image/.test(rule.selector) && /scale\(/.test(rule.body));
    expect(zoom).toEqual([]);
  });

  // Reported with a screenshot at ~1440px: on a laptop the details page was
  // ONE column — a 400px photo, then metre-wide cards holding a single line of
  // 12px copy — so most of the window was empty and the page read as a phone
  // screen stretched sideways. Photo left, buying copy right, from 900px.
  it('lays the product details page out in two columns on a laptop', async () => {
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp8' }} navigate={vi.fn()} notify={vi.fn()} />
    );
    const layout = container.querySelector('.shop-detail-layout');
    expect(layout).not.toBeNull();

    // Photo on the left; tags, name, price, quantity, About and Delivery on the
    // right. The DOM order is unchanged, so a phone still stacks them exactly
    // as before (gallery above the copy).
    const [gallery, info] = Array.from(layout.children);
    expect(gallery.className).toContain('shop-detail-gallery');
    expect(gallery.querySelector('.shop-detail-hero')).not.toBeNull();
    expect(gallery.querySelector('.shop-detail-thumbs')).not.toBeNull();
    expect(info.className).toContain('shop-detail-info');
    expect(info.querySelector('.shop-detail-tags')).not.toBeNull();
    expect(info.querySelector('.shop-detail-name').textContent).toBe('Twin Image Shampoo 100ml');
    expect(info.querySelector('.shop-detail-price-row')).not.toBeNull();
    expect(info.querySelector('.shop-detail-action')).not.toBeNull();
    expect(info.querySelectorAll('.shop-detail-card')).toHaveLength(2);

    // Nothing you act on is left under the photo.
    expect(gallery.querySelector('.shop-detail-name')).toBeNull();
    expect(gallery.querySelector('.shop-detail-price-row')).toBeNull();
    expect(gallery.querySelector('.shop-detail-action')).toBeNull();
    expect(gallery.querySelectorAll('.shop-detail-card')).toHaveLength(0);

    const rules = shopCssRules();
    const layoutRules = rules.filter(rule => /^\.shop-detail-layout$/.test(rule.selector));
    // One column by default — a phone is untouched...
    const base = layoutRules.find(rule => rule.context === '');
    expect(base.body).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    // ...and no `gap` on the stacked layout, which would double the 14px the
    // tag row already carries.
    expect(base.body).not.toMatch(/\bgap:/);
    // ...two from 900px, with the photo in a fixed column.
    const laptop = layoutRules.find(rule => /900px/.test(rule.context));
    expect(laptop.body).toMatch(/grid-template-columns:\s*clamp\(280px, 34%, 440px\) minmax\(0, 1fr\)/);

    // The page is capped and centred: 12px copy across the full 1384px of a
    // 1440px window is the unreadable line the screenshot showed.
    const capped = rules.find(rule => /^\.shop-detail-page$/.test(rule.selector) && /max-width/.test(rule.body));
    expect(capped.body).toMatch(/max-width:\s*1180px/);
    expect(capped.body).toMatch(/margin:\s*0 auto/);

    // In its own column the hero is square (the uploads are square) and the
    // last word on the frame is the laptop rule, not the old 360px cap.
    const heroRules = rules.filter(rule => /^\.shop-detail-hero$/.test(rule.selector) && /900px/.test(rule.context));
    expect(heroRules.at(-1).body).toMatch(/aspect-ratio:\s*1 \/ 1/);
    expect(heroRules.at(-1).body).toMatch(/max-height:\s*440px/);

    // The price and its rating sit together at the left instead of being
    // pushed to opposite ends of a very wide row.
    const priceRow = rules.filter(rule => /^\.shop-detail-price-row$/.test(rule.selector) && /900px/.test(rule.context));
    expect(priceRow.at(-1).body).toMatch(/justify-content:\s*flex-start/);

    // The photo still follows the copy down a long page.
    const sticky = rules.find(rule => /^\.shop-detail-gallery$/.test(rule.selector) && /position/.test(rule.body));
    expect(sticky.body).toMatch(/position:\s*sticky/);
  });

  // Reported with a screenshot: a portrait upload inside the wider frame left
  // two bands of the card's flat black around a white product shot, which read
  // as a broken image. The band became a blurred copy of the photo — and then the
  // client asked for a Flipkart-style catalogue, where the space around a photo
  // is simply the frame's own near-white card. The blurred layer stays in the
  // markup (it is the fallback the phone card can still use) but the catalogue
  // hides it, so the photo sits on the tile and nothing halos around a cut-out.
  it('sets the photo on the catalogue tile, not on a blurred copy of itself', async () => {
    const product = {
      id: 'p1', name: 'Ghar face wash', image: 'face-wash.jpg', price: 149, mrp: 229,
      category: 'skin-face', gender: 'unisex', rating: 4.9, available: true, salonName: '',
    };
    const { container } = await render(
      <ShopProductCard product={product} qty={0} onAdd={vi.fn()} onSetQty={vi.fn()} onOpen={vi.fn()} />
    );
    const card = container.querySelector('.shop-card');
    const backdrop = card.querySelector('.shop-card-backdrop');
    expect(backdrop).not.toBeNull();
    // The same file the <img> shows, used as a background.
    const source = card.querySelector('.shop-card-image').getAttribute('src');
    expect(source).toBeTruthy();
    expect(backdrop.getAttribute('style')).toContain(source);

    // A product with no photo keeps the plain frame (the placeholder is
    // already a designed tile — a blurred logo behind it would be noise).
    const blank = await render(
      <ShopProductCard product={{ ...product, image: '' }} qty={0} onAdd={vi.fn()} onSetQty={vi.fn()} onOpen={vi.fn()} />
    );
    expect(blank.container.querySelector('.shop-card-backdrop')).toBeNull();
    // Behind the photo and every overlay, inside the frame's own stacking
    // context — otherwise it would paint over the photo or under the card.
    const media = shopCssRules().find(rule => /\.shop-card-media\b/.test(rule.selector));
    expect(media?.body).toMatch(/isolation:\s*isolate/);
    const layer = shopCssRules().find(rule => /\.shop-card-backdrop\b/.test(rule.selector));
    expect(layer?.body).toMatch(/display:\s*none/);
    // …and the frame it sits on is the app's light product tile.
    expect(media?.body).toMatch(/background:\s*var\(--product-tile\)/);
  });

  // "Redesign the product card — our users are on mobile." Two per row IS the
  // shop on a phone, so the card is a fixed column of reserved rows: square
  // photo, two name lines, one brand line, one price line, one ADD. Nothing the
  // API sends can move a row, so a pair of cards always bottoms out level.
  it('reserves all five rows of the phone card', () => {
    const phone = selector => shopCssRules().filter(rule => rule.context.includes('max-width: 639px') && rule.selector === selector).pop();
    const expectPhone = (selector, pattern) => {
      const rule = phone(selector);
      expect(rule, selector).toBeTruthy();
      expect(rule.body, selector).toMatch(pattern);
    };

    // The grid's rows share one height, and every card fills its row.
    expectPhone('.shop-grid', /grid-auto-rows:\s*1fr/);
    expectPhone('.shop-card', /height:\s*100%/);
    // 4:3, not square: a square photo made the card as tall as it is wide and
    // pushed the buying copy into a stripe at the bottom.
    expectPhone('.shop-card-media', /aspect-ratio:\s*4\s*\/\s*3/);
    // The card's name is 13 Medium on a phone — two rungs down from the 16 it
    // used to fill the card with, so the price and ADD lead ("products ka naam
    // … thode chote", then "slightly decrease the product name").
    expectPhone('.shop-card-body h3', /font-size:\s*13px/);
    // No reserved second line: a one-line name used to leave a gap the height
    // of another line between the name and the brand line.
    expect(phone('.shop-card-body h3').body).not.toMatch(/min-height/);
    expectPhone('.shop-card-body h3', /line-height:\s*17px/);
    // "Product card, category font need same as app": the category/brand line
    // takes the app's label step from the base rule (`--text-micro`, Medium).
    // The phone block tunes only its line box, so it must not pin a size here.
    expect(phone('.shop-card-salon').body).not.toMatch(/font-size/);
    expectPhone('.shop-card-salon', /line-height:\s*1\.4/);
    // A long MRP ellipsises instead of wrapping the price onto a second line.
    expectPhone('.shop-card-price-row', /flex-wrap:\s*nowrap/);
    expectPhone('.shop-card-price-row', /min-height:\s*22px/);
    expectPhone('.shop-card-price-row s', /text-overflow:\s*ellipsis/);
    // One full-width 34px action, whatever it holds. The height, fill and type
    // come from the shared .shop-add-button rule (a laptop draws the same button);
    // the phone rule only sets the width-side padding and the 5px tap halo.
    const sharedAdd = shopCssRules().find(rule => rule.selector === '.shop-add-button' && !rule.context);
    expect(sharedAdd.body).toContain('min-height: 34px');
    expectPhone('.shop-card-action > .shop-add-button', /padding:\s*0 10px/);
    expectPhone('.shop-card-action > .shop-stepper', /min-height:\s*34px/);
    // A thumb presses the card in; the whole card is the target.
    expectPhone('.shop-card:active', /scale\(\.985\)/);
  });

  it('opens the product from anywhere on the card, except from its controls', async () => {
    const onOpen = vi.fn();
    const onAdd = vi.fn();
    const { container } = await render(
      <ShopProductCard
        product={{ id: 'p1', name: 'Beard Oil', image: 'oil.jpg', price: 199, mrp: 249, category: 'beard', rating: 4.5, available: true }}
        qty={0}
        onAdd={onAdd}
        onSetQty={vi.fn()}
        onOpen={onOpen}
      />
    );
    const body = container.querySelector('.shop-card-body');

    await act(async () => { body.click(); });
    expect(onOpen).toHaveBeenCalledTimes(1);

    // The name opens it once, not twice: it has no handler of its own.
    await act(async () => { container.querySelector('.shop-card h3').click(); });
    expect(onOpen).toHaveBeenCalledTimes(2);

    // ADD is a control inside the card: it adds, and never also navigates.
    await act(async () => { container.querySelector('.shop-add-button').click(); });
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('quiets a sold-out photo without fading the name, price or control', async () => {
    const rules = shopCssRules();
    // The card itself is no longer faded — only the picture, so the copy keeps
    // full contrast and the "Out of stock" pill explains it.
    expect(rules.some(rule => rule.selector === '.shop-card.out-of-stock' && /opacity/.test(rule.body))).toBe(false);
    const image = rules.find(rule => rule.selector === '.shop-card.out-of-stock .shop-card-image');
    expect(image?.body).toMatch(/opacity:\s*\.5/);

    // The pill is centred on the photo, where the rating pill (bottom-right)
    // cannot land on top of it.
    const veil = rules.find(rule => rule.selector === '.shop-stock-veil');
    expect(veil?.body).toMatch(/inset:\s*50% auto auto 50%/);
    expect(veil?.body).toMatch(/translate\(-50%,\s*-50%\)/);
  });

  it('loads every catalog page, not just the first 20 products', async () => {
    const pageOne = [{ productId: 'p1', productName: 'Page One Oil', price: 100, isAvailable: true }];
    const pageTwo = [{ productId: 'p2', productName: 'Page Two Wax', price: 200, isAvailable: true }];
    shopProductList.mockImplementation(({ page }) =>
      Promise.resolve({
        status: 'SUCCESS',
        data: {
          products: page === 1 ? pageOne : pageTwo,
          pagination: { page, limit: 1, totalProducts: 2, totalPages: 2 },
        },
      })
    );
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    expect(shopProductList).toHaveBeenCalledTimes(2);
    // Both pages are asked for with the SAME facet body — only the page number
    // moves. (A backend that echoed `pagination.applied` would have been asked
    // for page 1 only; this mock does not, so the whole catalog is read.)
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, searchString: '' }));
    // Both pages are in the grid — the second product is visible, not lost.
    expect(container.querySelectorAll('.shop-card')).toHaveLength(2);
    expect(container.textContent).toContain('Page One Oil');
    expect(container.textContent).toContain('Page Two Wax');
  });

  it('renders the catalog, hides out-of-stock items and adds to the cart', async () => {
    const navigate = vi.fn();
    const { container } = await render(<ShopScreen session={SESSION} navigate={navigate} notify={vi.fn()} />);
    expect(container.querySelectorAll('.shop-card')).toHaveLength(6);
    expect(container.textContent).not.toContain('Out of stock wax');
    // Header carries both the cart shortcut (beside My orders) and the
    // labelled filter row — no delivery banner, no sort control.
    expect(buttonsContaining('My cart', container).length).toBe(1);
    expect(buttonsContaining('My orders', container).length).toBe(1);
    // Three labelled selects: Category, For, Price. No Sort control.
    expect(container.textContent).toContain('Category');
    expect(container.textContent).toContain('For');
    expect(container.textContent).toContain('Price');
    expect(container.querySelector('.shop-hero-strip')).toBeNull();
    expect(container.querySelector('.shop-sort')).toBeNull();
    // Discount is shown on the card (badge + inline next to the price).
    expect(container.textContent).toContain('17% off');

    // First card after "Popular" sorting is the Keratin Shampoo (highest rating,
    // ₹499 — exactly on the free-delivery threshold, so no delivery fee).
    const addButtons = buttonsContaining('Add', container);
    expect(addButtons.length).toBe(6);
    await act(async () => { addButtons[0].click(); });
    const bar = container.querySelector('.shop-cart-bar');
    expect(bar).toBeTruthy();
    expect(bar.textContent).toContain('1 item');
    expect(bar.textContent).toContain('₹ 499');

    // The ADD morphed into a stepper; + bumps to 2, − back to 1.
    const stepper = container.querySelector('.shop-stepper');
    expect(stepper).toBeTruthy();
    const [minus, plus] = stepper.querySelectorAll('button');
    await act(async () => { plus.click(); });
    expect(container.querySelector('.shop-cart-bar').textContent).toContain('2 items');
    await act(async () => { minus.click(); });
    expect(container.querySelector('.shop-cart-bar').textContent).toContain('1 item');
    expect(readCart('salon-1')).toHaveLength(1);

    // View cart navigates to the cart screen.
    await act(async () => { bar.click(); });
    expect(navigate).toHaveBeenCalledWith('shopCart');
  });

  it('filters with the category, gender and price selects', async () => {
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const setFilter = async (label, value) => {
      const select = Array.from(container.querySelectorAll('select')).find(item => item.getAttribute('aria-label') === label);
      select.value = value;
      await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })); });
    };

    await setFilter('Category', 'beard-grooming');
    expect(Array.from(container.querySelectorAll('.shop-card h3')).map(node => node.textContent)).toEqual(['Beard Oil 30ml']);

    await setFilter('Category', 'all');
    expect(container.querySelectorAll('.shop-card')).toHaveLength(6);

    await setFilter('Gender', 'men');
    expect(Array.from(container.querySelectorAll('.shop-card h3')).map(node => node.textContent)).toEqual(['Beard Oil 30ml']);

    // The price range stacks on the other filters (₹499 counts as under ₹500;
    // default popular order = rating, high to low).
    await setFilter('Gender', 'all');
    await setFilter('Price', 'under500');
    expect(Array.from(container.querySelectorAll('.shop-card h3')).map(node => node.textContent)).toEqual(['Keratin Shampoo 200ml', 'Beard Oil 30ml', 'Argan Hair Serum 100ml', 'Repair Hair Mask 250ml', 'Face Scrub']);
  });

  it('has no Sort control and searches through the API, clearing with its own ✕', async () => {
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const selectByLabel = label => Array.from(container.querySelectorAll('select'))
      .find(item => item.getAttribute('aria-label') === label);
    const titles = () => Array.from(container.querySelectorAll('.shop-card h3')).map(node => node.textContent);

    // Popular is the catalog order; there is no Sort select to change it.
    expect(titles()[0]).toBe('Keratin Shampoo 200ml');
    expect(selectByLabel('Sort products')).toBeUndefined();
    // Category + For + Price, and nothing else.
    expect(container.querySelectorAll('.shop-filters-selects select')).toHaveLength(3);

    // A search narrows the grid AND travels to the API (once typing settles —
    // the field is debounced so a keystroke is not a request).
    const search = container.querySelector('input[aria-label="Search shop products"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(search, 'shampoo');
      search.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
    expect(titles()).toEqual(['Keratin Shampoo 200ml']);
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, searchString: 'shampoo' }));

    const clear = container.querySelector('.shop-search-clear');
    expect(clear).toBeTruthy();
    await act(async () => { clear.click(); });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 350)); });
    expect(titles()).toHaveLength(6);
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, searchString: '' }));
  });

  it('sends every facet to the API and starts again from page 1', async () => {
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const setFilter = async (label, value) => {
      const select = Array.from(container.querySelectorAll('select')).find(item => item.getAttribute('aria-label') === label);
      select.value = value;
      await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })); });
    };

    await setFilter('Category', 'beard-grooming');
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      category: 'beard-grooming',
      gender: '',
      priceRange: '',
      inStock: true,
    }));

    // A second facet stacks on the first, in one request.
    await setFilter('Price', 'under500');
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1,
      category: 'beard-grooming',
      priceRange: 'under500',
    }));

    // Clear filters resets every facet AND the page.
    await act(async () => { container.querySelector('.shop-clear-filters').click(); });
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({
      page: 1, category: '', gender: '', priceRange: '', searchString: '',
    }));
  });

  it('opens the product details page when a card is tapped', async () => {
    const navigate = vi.fn();
    const { container } = await render(<ShopScreen session={SESSION} navigate={navigate} notify={vi.fn()} />);
    const media = container.querySelector('.shop-card-media');
    await act(async () => { media.click(); });
    expect(navigate).toHaveBeenCalledWith('shopProduct', { productId: 'sp2' });
  });
});

describe('ShopProductDetailScreen', () => {
  it('shows the full details and adds to the cart from the page', async () => {
    const navigate = vi.fn();
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp2' }} navigate={navigate} notify={vi.fn()} />
    );
    expect(container.querySelector('.shop-detail-name').textContent).toBe('Keratin Shampoo 200ml');
    expect(container.textContent).toContain('Supplied by My Naai');
    expect(container.textContent).toContain('In stock');
    expect(container.textContent).toContain('₹ 600'); // struck-through MRP
    expect(container.textContent).toContain('Next-day delivery');
    expect(container.textContent).toContain('Cash on delivery');
    // Same-category suggestions.
    expect(container.textContent).toContain('You may also like');
    expect(container.textContent).toContain('Argan Hair Serum 100ml');
    expect(container.textContent).toContain('Repair Hair Mask 250ml');

    // The in-page control is the large one.
    const add = container.querySelector('.shop-add-button.large');
    expect(add).toBeTruthy();
    await act(async () => { add.click(); });
    const bar = container.querySelector('.shop-cart-bar');
    expect(bar).toBeTruthy();
    expect(bar.textContent).toContain('1 item');
    expect(bar.textContent).toContain('₹ 499');

    const stepper = container.querySelector('.shop-stepper.large');
    expect(stepper).toBeTruthy();
    const [, plus] = stepper.querySelectorAll('button');
    await act(async () => { plus.click(); });
    expect(container.querySelector('.shop-cart-bar').textContent).toContain('2 items');
    expect(readCart('salon-1')).toHaveLength(1);

    await act(async () => { bar.click(); });
    expect(navigate).toHaveBeenCalledWith('shopCart');
  });

  it('shows the delivery terms AFTER the description, with the exact lines', async () => {
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp2' }} navigate={vi.fn()} notify={vi.fn()} />
    );
    const cards = Array.from(container.querySelectorAll('.shop-detail-card'));
    const aboutIndex = cards.findIndex(card => card.textContent.includes('About this product'));
    const deliveryIndex = cards.findIndex(card => card.textContent.includes('Delivery'));
    expect(aboutIndex).toBeGreaterThan(-1);
    expect(deliveryIndex).toBeGreaterThan(aboutIndex); // terms are read with the description

    // sp2 is ₹499 — exactly on the free-delivery threshold, so FREE; COD is
    // unrestricted, so it is offered. (Session city Nagpur is named.)
    const deliveryCard = cards[deliveryIndex];
    expect(deliveryCard.textContent).toContain('Next-day delivery to Nagpur · FREE on this item');
    expect(deliveryCard.textContent).toContain('Cash on delivery available · online payment via UPI, cards & netbanking');
    expect(deliveryCard.textContent).toContain('Free cancellation until the order goes out for delivery');
  });

  it('follows the admin shop settings on the delivery card', async () => {
    // Free delivery only above ₹1,000 (so ₹499 is not FREE), COD only up to
    // ₹400 (so ₹499 is online-only) — the card must say so, not the default.
    shopSettingsGet.mockResolvedValue({
      status: 'SUCCESS',
      data: { freeDeliveryAbove: 1000, deliveryFee: 40, discountPercent: 0, codThreshold: 400, codCharges: 20 },
    });
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp2' }} navigate={vi.fn()} notify={vi.fn()} />
    );
    const deliveryCard = Array.from(container.querySelectorAll('.shop-detail-card'))
      .find(card => card.textContent.includes('Delivery'));
    expect(deliveryCard.textContent).toContain('· free above ₹ 1,000');
    expect(deliveryCard.textContent).not.toContain('FREE on this item');
    expect(deliveryCard.textContent).not.toContain('Cash on delivery available');
    expect(deliveryCard.textContent).toContain('Online payment via UPI, cards & netbanking');
    expect(deliveryCard.textContent).toContain('Free cancellation until the order goes out for delivery');
  });

  it('jumps to another product from the suggestions', async () => {
    const navigate = vi.fn();
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp2' }} navigate={navigate} notify={vi.fn()} />
    );
    const media = container.querySelector('.shop-card-media');
    await act(async () => { media.click(); });
    expect(navigate).toHaveBeenCalledWith('shopProduct', { productId: 'sp6' });
  });

  it('shows an unavailable state for an unknown product id', async () => {
    const navigate = vi.fn();
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'nope' }} navigate={navigate} notify={vi.fn()} />
    );
    expect(container.textContent).toContain('Product not available');
    expect(container.querySelectorAll('.shop-card').length).toBe(0);
    expect(container.querySelector('.shop-detail-name')).toBeNull();
  });

  it('switches the hero between multiple product photos', async () => {
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp8' }} navigate={vi.fn()} notify={vi.fn()} />
    );
    const hero = container.querySelector('.shop-detail-hero-image');
    expect(hero.src).toContain('img-a.jpg'); // cover first
    const thumbs = container.querySelectorAll('.shop-detail-thumb');
    expect(thumbs).toHaveLength(2);
    await act(async () => { thumbs[1].click(); });
    expect(container.querySelector('.shop-detail-hero-image').src).toContain('img-b.jpg');
    expect(container.querySelectorAll('.shop-detail-thumb')[1].className).toContain('active');
  });

  it('shows out-of-stock products with the control disabled', async () => {
    const { container } = await render(
      <ShopProductDetailScreen session={SESSION} params={{ productId: 'sp5' }} navigate={vi.fn()} notify={vi.fn()} />
    );
    expect(container.querySelector('.shop-detail-name').textContent).toBe('Out of stock wax');
    expect(container.textContent).toContain('Out of stock');
    expect(container.querySelector('.shop-add-button.large')).toBeNull();
    expect(container.querySelector('.shop-stock-chip')).toBeTruthy();
  });
});

describe('ShopQuantityControl', () => {
  it('shows ADD at zero and a stepper above zero', async () => {
    const onAdd = vi.fn();
    const onSet = vi.fn();
    const { container } = await render(<ShopQuantityControl qty={0} onAdd={onAdd} onSet={onSet} />);
    await act(async () => { buttonByText('Add', container).click(); });
    expect(onAdd).toHaveBeenCalledTimes(1);

    document.body.innerHTML = '';
    const second = await render(<ShopQuantityControl qty={2} onAdd={onAdd} onSet={onSet} />);
    const [minus, plus] = second.container.querySelectorAll('.shop-stepper button');
    await act(async () => { minus.click(); });
    await act(async () => { plus.click(); });
    expect(onSet).toHaveBeenNthCalledWith(1, 1);
    expect(onSet).toHaveBeenNthCalledWith(2, 3);
  });
});

describe('ShopCartScreen', () => {
  it('lists lines with steppers and proceeds to checkout', async () => {
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    addToCart('salon-1', { id: 'sp2', name: 'Keratin Shampoo 200ml', price: 499, mrp: 600, image: '', category: 'hair-care', gender: 'unisex' });
    const navigate = vi.fn();
    const { container } = await render(<ShopCartScreen session={SESSION} navigate={navigate} notify={vi.fn()} />);
    expect(container.querySelectorAll('.shop-cart-item')).toHaveLength(2);
    expect(container.textContent).toContain('MRP savings');
    expect(container.textContent).toContain('FREE'); // 698 is above the threshold
    // Blinkit-style footer: ITEM total + count + proceed CTA. Delivery is a
    // checkout charge and must not be baked into this figure.
    const footer = container.querySelector('.shop-cart-footer');
    expect(footer).toBeTruthy();
    expect(footer.textContent).toContain('Items total');
    expect(footer.textContent).toContain('₹ 698');
    expect(footer.textContent).toContain('2 items');
    expect(footer.textContent).toContain('delivery at checkout');
    const proceed = buttonsContaining('Proceed to checkout', container)[0];
    await act(async () => { proceed.click(); });
    expect(navigate).toHaveBeenCalledWith('shopCheckout');
  });

  it('steppers adjust quantities, line totals update, and lines can be removed', async () => {
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    addToCart('salon-1', { id: 'sp2', name: 'Keratin Shampoo 200ml', price: 499, mrp: 600, image: '', category: 'hair-care', gender: 'unisex' });
    const { container } = await render(<ShopCartScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    // Every line shows its running total beside the stepper.
    let items = container.querySelectorAll('.shop-cart-item');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.shop-cart-line-total').textContent).toBe('₹ 199');

    // + on the first line → line total ₹ 398; the cart total is the product
    // value only (398 + 499), with delivery billed at checkout.
    const [, plus] = items[0].querySelectorAll('.shop-stepper button');
    await act(async () => { plus.click(); });
    expect(container.querySelector('.shop-cart-item .shop-cart-line-total').textContent).toBe('₹ 398');
    expect(container.querySelector('.shop-cart-footer').textContent).toContain('₹ 897'); // 398 + 499 products

    // The free-delivery note switches to the "unlocked" state (₹1,197 > ₹499).
    expect(container.querySelector('.shop-delivery-note.unlocked')).toBeTruthy();

    // − on a qty-1 line removes it (Blinkit behaviour at zero).
    items = container.querySelectorAll('.shop-cart-item');
    const [minus] = items[1].querySelectorAll('.shop-stepper button');
    await act(async () => { minus.click(); });
    expect(container.querySelectorAll('.shop-cart-item')).toHaveLength(1);
    // Still the product value — the ₹49 fee belongs to the checkout step.
    expect(container.querySelector('.shop-cart-footer').textContent).toContain('₹ 398');
    expect(container.querySelector('.shop-delivery-note.unlocked')).toBeNull();

    // The explicit Remove button deletes the remaining line → empty state.
    const remove = container.querySelector('.shop-cart-item .shop-cart-remove');
    expect(remove).toBeTruthy();
    await act(async () => { remove.click(); });
    expect(container.textContent).toContain('Your cart is empty');
  });

  it('shows the empty state when the cart is empty', async () => {
    const { container } = await render(<ShopCartScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    expect(container.textContent).toContain('Your cart is empty');
  });

  // Reported from the phone: the "Proceed to checkout" bar floated in its own
  // band with a gap above the Bill details card (and, on the website, 66px of
  // empty screen under it, because that shell has no bottom nav). The bar is an
  // overlay now: the bill card runs a few pixels underneath it.
  it('floats the checkout bar over the bill details on a phone', () => {
    const rules = shopCssRules();
    const find = pattern => rules.find(rule => pattern.test(rule.selector));
    const padding = pattern => Number((find(pattern)?.body.match(/padding-bottom\s*:\s*(\d+)px/) || [])[1]);

    // The website has no bottom nav to clear, so the bar sits at the edge.
    expect(find(/\.guest-content \.shop-cart-footer\b/)?.body).toMatch(/bottom\s*:\s*max\(10px/);

    // Both shells trim the space reserved below the bill, so the card ends
    // underneath the bar instead of 176px above it (the old base padding).
    const appPad = padding(/\.workspace-content \.shop-cart-screen\b/);
    const sitePad = padding(/\.guest-content \.shop-cart-screen\b/);
    expect(appPad).toBeGreaterThan(0);
    expect(sitePad).toBeGreaterThan(0);
    expect(appPad).toBeLessThan(60);
    expect(sitePad).toBeLessThan(80);
    // The two shells reserve different amounts (100px vs 24px for their own
    // chrome), which is why the number below the card is not the same.
    expect(sitePad).toBeGreaterThan(appPad);
  });

  // The reported bug: one ₹99 product, and the cart strip showed ₹199 because
  // a delivery charge was added before checkout had even started. The strip now
  // quotes the product value; the fee appears on the checkout bill.
  it('never adds delivery to the cart or the cart bar — the fee appears at checkout', async () => {
    addToCart('salon-1', { id: 'sp9', name: 'Shaving Foam 100g', price: 99, mrp: 0, image: '', category: 'shaving', gender: 'men' });
    const cart = await render(<ShopCartScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const footer = cart.container.querySelector('.shop-cart-footer');
    expect(footer.textContent).toContain('₹ 99');
    expect(footer.textContent).not.toContain('₹ 148');
    const bill = cart.container.querySelector('.shop-bill-card');
    expect(bill.textContent).toContain('₹ 99');
    expect(bill.textContent).not.toContain('₹ 148');
    expect(bill.textContent).toContain('At checkout');

    // The shop's floating bar quotes the same product value.
    const shop = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const bar = shop.container.querySelector('.shop-cart-bar');
    expect(bar.textContent).toContain('₹ 99');
    expect(bar.textContent).toContain('delivery at checkout');

    // …and the checkout bill is where the fee finally lands.
    const checkout = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const summary = checkout.container.querySelector('.shop-checkout-summary');
    expect(summary.textContent).toContain('₹ 49');
    expect(summary.textContent).toContain('₹ 148');
    expect(summary.textContent).toContain('To pay');
  });

  it('bills the cart from the admin shop settings (discount, fee, threshold)', async () => {
    shopSettingsGet.mockResolvedValue({
      status: 'SUCCESS',
      data: { freeDeliveryAbove: 500, deliveryFee: 40, discountPercent: 10, codThreshold: 0, codCharges: 25 },
    });
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    const { container } = await render(<ShopCartScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    // ₹199 − 10% (₹20) = ₹179 of products. The cart does NOT add the ₹40 fee:
    // it shows the item total and says the fee is calculated at checkout.
    const bill = container.querySelector('.shop-bill-card');
    expect(bill.textContent).toContain('Order discount (10%)');
    expect(bill.textContent).toContain('− ₹ 20');
    expect(bill.textContent).toContain('Delivery fee');
    expect(bill.textContent).toContain('At checkout');
    expect(bill.textContent).not.toContain('₹ 40');
    expect(bill.textContent).toContain('₹ 179');
    expect(container.querySelector('.shop-cart-footer').textContent).toContain('₹ 179');
    // The free-delivery progress runs on the after-discount subtotal: 500 − 179.
    expect(container.querySelector('.shop-delivery-note').textContent).toContain('₹ 321');
    // COD is not chosen at cart level yet, so no COD charges line.
    expect(bill.textContent).not.toContain('COD charges');
  });
});

describe('ShopCheckoutScreen', () => {
  const seedCart = () => {
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    addToCart('salon-1', { id: 'sp2', name: 'Keratin Shampoo 200ml', price: 499, mrp: 600, image: '', category: 'hair-care', gender: 'unisex' });
  };

  it('asks for a confirmation box before placing a COD order', async () => {
    seedCart();
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    const place = buttonsContaining('Place order', container)[0];
    await act(async () => { place.click(); });
    await flush();

    // The confirmation box is up and NOTHING has been written yet.
    const sheet = document.querySelector('.confirm-sheet');
    expect(sheet).toBeTruthy();
    expect(sheet.textContent).toContain('Place this order with cash on delivery?');
    // 199 + 499 = ₹698, free delivery — the amount the partner will hand over.
    expect(sheet.textContent).toContain('₹ 698');
    expect(readOrders('salon-1')).toHaveLength(0);
    expect(readCart('salon-1')).toHaveLength(2);

    // "Go back" leaves the cart untouched and creates no order.
    await act(async () => { buttonByText('Go back', sheet).click(); });
    await flush();
    expect(document.querySelector('.confirm-sheet')).toBeNull();
    expect(readOrders('salon-1')).toHaveLength(0);
    expect(readCart('salon-1')).toHaveLength(2);
    expect(container.textContent).not.toContain('Order placed');
  });

  it('places a COD order after the confirmation box and shows the success card', async () => {
    seedCart();
    const navigate = vi.fn();
    const notify = vi.fn();
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={navigate} notify={notify} />);

    // Address prefills from the salon profile; select COD.
    expect(container.querySelector('input[value="online"]')?.checked).toBe(true);
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    const place = buttonsContaining('Place order', container)[0];
    await act(async () => { place.click(); });
    await flush();

    // Confirming in the sheet is what actually creates the order.
    const sheet = document.querySelector('.confirm-sheet');
    expect(sheet).toBeTruthy();
    await act(async () => { buttonByText('Place order', sheet).click(); });
    await flush();

    expect(container.textContent).toContain('Order placed');
    const orderId = readOrders('salon-1')[0].id;
    expect(orderId).toMatch(/^MN[A-Z0-9]+$/);
    expect(container.textContent).toContain(orderId);
    expect(readOrders('salon-1')[0].payment).toMatchObject({ method: 'COD', status: 'PENDING' });
    expect(readCart('salon-1')).toEqual([]);

    // Track order deep-links into the order screen.
    await act(async () => { buttonByText('Track order', container).click(); });
    expect(navigate).toHaveBeenCalledWith('shopOrder', { orderId });
  });

  it('hands the whole order to the backend call and marks it confirmed on success', async () => {
    seedCart();
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    await act(async () => { buttonsContaining('Place order', container)[0].click(); });
    await flush();
    await act(async () => { buttonByText('Place order', document.querySelector('.confirm-sheet')).click(); });
    await flush();

    expect(shopOrderCreate).toHaveBeenCalledTimes(1);
    const sent = shopOrderCreate.mock.calls[0][0];
    const orderId = readOrders('salon-1')[0].id;
    expect(sent.id).toBe(orderId);
    expect(sent.items).toHaveLength(2);
    expect(sent.items[0]).toMatchObject({ productId: 'sp1', price: 199, qty: 1 });
    expect(sent.address).toMatchObject({ name: 'Ramesh Kumar', phone: '9876543210', city: 'Nagpur', state: 'Maharashtra', pincode: '440010' });
    expect(sent.payment).toMatchObject({ method: 'COD', status: 'PENDING' });
    expect(sent.amounts.total).toBe(698);

    // The local copy now knows the backend has it (the wire body itself is
    // asserted in shopServerSync.test.js).
    expect(readOrders('salon-1')[0].syncState).toBe('synced');
    expect(container.textContent).toContain('Order placed');
  });

  it('shows the backend\u2019s refusal and leaves the cart intact', async () => {
    seedCart();
    shopOrderCreate.mockResolvedValue({ ok: false, code: 'VALIDATION', retryable: false, message: 'items.0.productId must be a valid GUID' });
    const notify = vi.fn();
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={notify} />);
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    await act(async () => { buttonsContaining('Place order', container)[0].click(); });
    await flush();
    await act(async () => { buttonByText('Place order', document.querySelector('.confirm-sheet')).click(); });
    await flush();

    // No success card, an explicit error, and NOTHING left behind as an order.
    expect(container.textContent).not.toContain('Order placed');
    expect(container.querySelector('.shop-order-error')).toBeTruthy();
    expect(container.querySelector('.shop-order-error').textContent).toContain('items.0.productId must be a valid GUID');
    expect(readOrders('salon-1')).toHaveLength(0);
    expect(readCart('salon-1')).toHaveLength(2);
    expect(notify).toHaveBeenCalledWith('error', expect.stringContaining('valid GUID'));

    // "Try again" re-sends the same placeable order.
    shopOrderCreate.mockResolvedValue({ ok: true, code: 'OK', order: null });
    await act(async () => { buttonByText('Try again', container).click(); });
    await flush();
    expect(shopOrderCreate).toHaveBeenCalledTimes(2);
    expect(readOrders('salon-1')).toHaveLength(1);
    expect(container.textContent).toContain('Order placed');
  });

  it('does not offer a pointless retry when the server cannot take customer orders', async () => {
    seedCart();
    shopOrderCreate.mockResolvedValue({
      ok: false,
      code: 'BUYER_SCHEMA',
      retryable: false,
      message: "My Naai's shop is not set up for customer orders on this server yet, so this order could not be saved.",
      detail: 'null value in column "salon_id" of relation "shop_orders" violates not-null constraint',
    });
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    await act(async () => { buttonsContaining('Place order', container)[0].click(); });
    await flush();
    await act(async () => { buttonByText('Place order', document.querySelector('.confirm-sheet')).click(); });
    await flush();

    const box = container.querySelector('.shop-order-error');
    expect(box).toBeTruthy();
    // Plain words, never the Postgres error …
    expect(box.textContent).toMatch(/not set up for customer orders/i);
    expect(box.textContent).not.toMatch(/salon_id|not-null/i);
    // … no "Try again" (nothing changes until the server is fixed), and the
    // cart is untouched.
    expect(buttonByText('Try again', container)).toBeUndefined();
    expect(box.textContent).toMatch(/call 8380017393/i);
    expect(readCart('salon-1')).toHaveLength(2);
    expect(readOrders('salon-1')).toHaveLength(0);
  });

  it('offers the state as a dropdown and prefills the salon\u2019s state', async () => {
    seedCart();
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    // City · State · Pincode share one row; the state is a <select>, not a
    // free-text input, and it shows the salon's saved state.
    const stateField = container.querySelector('.form-three-even select');
    expect(stateField).toBeTruthy();
    expect(stateField.value).toBe('Maharashtra');
    expect(stateField.textContent).toContain('Select state');
    expect(stateField.textContent).toContain('Maharashtra');
    expect(stateField.textContent).toContain('Karnataka');
    // No free-text state input is left behind.
    const stateInputs = Array.from(container.querySelectorAll('.form-three-even input'))
      .filter(input => input.getAttribute('autocomplete') === 'address-level1');
    expect(stateInputs).toHaveLength(0);

    // Choosing another state flows straight into the placed order.
    await act(async () => {
      stateField.value = 'Karnataka';
      stateField.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    await act(async () => { buttonsContaining('Place order', container)[0].click(); });
    await flush();
    const sheet = document.querySelector('.confirm-sheet');
    await act(async () => { buttonByText('Place order', sheet).click(); });
    await flush();
    expect(readOrders('salon-1')[0].address.state).toBe('Karnataka');
  });

  it('keeps a legacy state value selectable instead of showing it as unset', async () => {
    seedCart();
    // A profile saved before the dropdown existed carries the two-letter code.
    const legacy = { ...SESSION, user: { salon: { ...SESSION.user.salon, state: 'MH' } } };
    const { container } = await render(<ShopCheckoutScreen session={legacy} navigate={vi.fn()} notify={vi.fn()} />);
    const stateField = container.querySelector('.form-three-even select');
    expect(stateField.value).toBe('Maharashtra');
  });

  it('refuses to place an order with an incomplete address', async () => {
    seedCart();
    const notify = vi.fn();
    const broken = { ...SESSION, user: { salon: { salonName: 'Golden Scissors', ownerName: '', phoneNumber: '123', addressLine1: '', city: '', state: '', pincode: '' } } };
    const { container } = await render(<ShopCheckoutScreen session={broken} navigate={vi.fn()} notify={notify} />);
    await act(async () => { buttonsContaining('Pay', container)[0].click(); });
    await flush();
    expect(readOrders('salon-1')).toHaveLength(0);
    expect(notify).toHaveBeenCalledWith('error', expect.stringContaining('name'));
  });

  it('adds the admin-set COD charges only while COD is selected', async () => {
    shopSettingsGet.mockResolvedValue({
      status: 'SUCCESS',
      data: { freeDeliveryAbove: 499, deliveryFee: 49, discountPercent: 0, codThreshold: 0, codCharges: 25 },
    });
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    // Online by default: 199 + 49 = 248, no COD line.
    let summary = container.querySelector('.shop-checkout-summary');
    expect(summary.textContent).toContain('₹ 248');
    expect(summary.textContent).not.toContain('COD charges');

    // Choosing COD adds the ₹25 surcharge → 273, and the bill card says so.
    await act(async () => { container.querySelector('input[value="cod"]').click(); });
    summary = container.querySelector('.shop-checkout-summary');
    expect(summary.textContent).toContain('COD charges');
    expect(summary.textContent).toContain('₹ 25');
    expect(summary.textContent).toContain('₹ 273');
    expect(container.querySelector('.shop-pay-option.active .shop-pay-copy').textContent).toContain('Cash on delivery');
  });

  it('locks COD out when the order is above the admin COD threshold', async () => {
    shopSettingsGet.mockResolvedValue({
      status: 'SUCCESS',
      data: { freeDeliveryAbove: 499, deliveryFee: 49, discountPercent: 0, codThreshold: 100, codCharges: 25 },
    });
    addToCart('salon-1', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    const { container } = await render(<ShopCheckoutScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    // ₹199 > ₹100 limit → COD is disabled with the reason, and the bill stays online.
    const cod = container.querySelector('input[value="cod"]');
    expect(cod.disabled).toBe(true);
    expect(container.querySelector('input[value="online"]').checked).toBe(true);
    expect(container.textContent).toContain('Only for orders up to ₹ 100');
    expect(container.querySelector('.shop-checkout-summary').textContent).not.toContain('COD charges');
    expect(buttonsContaining('Pay', container)[0].textContent).toContain('₹ 248'); // online total, not 273
  });
});

describe('orders + tracker', () => {
  const seedOrder = () => {
    const placed = placeOrder('salon-1', {
      items: [{ productId: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men', qty: 1 }],
      address: { name: 'Ramesh Kumar', phone: '9876543210', line1: '12 Main Road', city: 'Nagpur', state: 'Maharashtra', pincode: '440010' },
      payment: { method: 'COD', status: 'PENDING', amount: 248 },
      amounts: { itemTotal: 199, savings: 0, deliveryFee: 49, total: 248 },
      salonName: 'Golden Scissors',
    });
    // The backend accepted it — that is what makes it a real order. The live
    // status arrives from the server, so the seed only carries the flag.
    return setOrderSyncState('salon-1', placed.id, 'synced') || placed;
  };

  it('lists orders in My orders with the live status', async () => {
    const order = seedOrder();
    const navigate = vi.fn();
    const { container } = await render(<ShopOrdersScreen session={SESSION} navigate={navigate} notify={vi.fn()} />);
    expect(container.textContent).toContain(order.id);
    expect(container.textContent).toContain('Order placed');
    await act(async () => { container.querySelector('.shop-order-card-main').click(); });
    expect(navigate).toHaveBeenCalledWith('shopOrder', { orderId: order.id });
  });

  it('shows the tracker on the order screen and honours the cancel confirmation', async () => {
    const order = seedOrder();
    const navigate = vi.fn();
    const notify = vi.fn();
    const { container } = await render(<ShopOrderScreen session={SESSION} params={{ orderId: order.id }} navigate={navigate} notify={notify} />);

    // No auto-generated arrival time: the tracker shows the status only.
    expect(container.textContent).not.toContain('Arriving by');
    expect(container.textContent).not.toMatch(/\bTomorrow,\s/);
    expect(container.querySelectorAll('.shop-tracker-step')).toHaveLength(4);
    expect(container.querySelectorAll('.shop-tracker-step.done')).toHaveLength(1);

    // Opening the confirm does not cancel yet.
    await act(async () => { buttonByText('Cancel order', container).click(); });
    await flush();
    expect(findOrder('salon-1', order.id).cancelledAt).toBeNull();
    expect(document.querySelector('.confirm-sheet')).toBeTruthy();

    // Answering "Cancel order" in the sheet cancels the order.
    await act(async () => { buttonByText('Cancel order', document.querySelector('.confirm-sheet')).click(); });
    await flush();
    expect(findOrder('salon-1', order.id).cancelledAt).toBeTruthy();
    expect(container.textContent).toContain('Order cancelled');
    expect(container.textContent).toContain('No amount was collected');
  });

  it('reports a missing order gracefully', async () => {
    const { container } = await render(<ShopOrderScreen session={SESSION} params={{ orderId: 'MN-MISSING' }} navigate={vi.fn()} notify={vi.fn()} />);
    expect(container.textContent).toContain('Order not found');
    clearShopStorage('salon-1');
  });
});

describe('the shop for customers and website visitors', () => {
  it('speaks to a customer, not to a salon', async () => {
    const { container } = await render(<ShopScreen session={CUSTOMER_SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    // No tagline under the title any more (the client removed every page
    // subtitle); what the page says about delivery is still the customer's,
    // and it is said at checkout, not in the header.
    expect(container.querySelector('.page-header p')).toBeNull();
    expect(container.textContent).not.toContain('for your salon');
    // The catalog is the same admin catalog the partners buy from.
    expect(container.textContent).toContain('Beard Oil 30ml');
  });

  it('keeps a customer cart in its own store, away from a salon cart', async () => {
    const { container } = await render(<ShopScreen session={CUSTOMER_SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    await act(async () => { buttonByText('Add', container).click(); });
    await flush();

    expect(readCart('user:user-9')).toHaveLength(1);
    expect(readCart('user-9')).toHaveLength(0); // not the salon namespace
    expect(readCart('guest')).toHaveLength(0);
  });

  it('lets a website visitor browse AND fill a cart, with no sign-in on ADD', async () => {
    const navigate = vi.fn();
    const notify = vi.fn();
    const { container } = await render(<ShopScreen session={null} navigate={navigate} notify={notify} />);

    // The whole catalog is public.
    expect(container.textContent).toContain('Beard Oil 30ml');
    expect(container.textContent).not.toContain('for your salon');
    // Nothing is said about accounts while they shop.
    expect(container.querySelector('.shop-guest-note')).toBeNull();

    await act(async () => { buttonByText('Add', container).click(); });
    await flush();
    // Added, not bounced to a login form: the account is asked for at checkout.
    expect(navigate).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalledWith('info', expect.stringMatching(/sign in/i));
    expect(readCart('guest')).toHaveLength(1);
    expect(container.querySelector('.shop-cart-bar').textContent).toContain('1 item');

    // …and the cart opens for a visitor too (public route, no gate).
    await act(async () => { container.querySelector('.shop-cart-bar').click(); });
    expect(navigate).toHaveBeenCalledWith('shopCart');
  });

  it('never shows a visitor the My orders shortcut — history lives in the dashboard', async () => {
    const navigate = vi.fn();
    const guest = await render(<ShopScreen session={null} navigate={navigate} notify={vi.fn()} />);
    expect(buttonsContaining('My orders', guest.container)).toHaveLength(0);
    // The cart shortcut is still there.
    expect(buttonsContaining('My cart', guest.container)).toHaveLength(1);
    await act(async () => { buttonsContaining('My cart', guest.container)[0].click(); });
    expect(navigate).toHaveBeenCalledWith('shopCart');

    // A signed-in account keeps both shortcuts.
    document.body.innerHTML = '';
    const signedIn = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    expect(buttonsContaining('My orders', signedIn.container)).toHaveLength(1);
  });

  it('reads the open storefront endpoint for a visitor, and falls back to the partner one', async () => {
    // The public door answers first — no token is involved. The two mocks are
    // separated here (the shared default delegates one to the other).
    shopProductListPublic.mockReset();
    shopProductListPublic.mockResolvedValue({ status: 'SUCCESS', data: { products: PRODUCT_FIXTURES } });
    shopProductList.mockReset();
    shopProductList.mockResolvedValue({ status: 'SUCCESS', data: { products: PRODUCT_FIXTURES } });
    await render(<ShopScreen session={null} navigate={vi.fn()} notify={vi.fn()} />);
    // The same facet body the signed-in screen sends: one query, two doors.
    expect(shopProductListPublic).toHaveBeenCalledWith(expect.objectContaining({ page: 1, searchString: '', sort: 'popular' }));
    expect(shopProductList).not.toHaveBeenCalled();

    // A backend that has not shipped `/api/shop-public/*` yet answers 404;
    // the visitor still gets the catalog through the old route instead of an
    // empty shop.
    document.body.innerHTML = '';
    shopProductListPublic.mockReset();
    shopProductList.mockReset();
    shopProductListPublic.mockRejectedValue(Object.assign(new Error('Request failed (404)'), { status: 404 }));
    shopProductList.mockResolvedValue({ status: 'SUCCESS', data: { products: PRODUCT_FIXTURES } });
    const { container } = await render(<ShopScreen session={null} navigate={vi.fn()} notify={vi.fn()} />);
    expect(container.textContent).toContain('Beard Oil 30ml');
    expect(container.querySelector('.shop-card')).toBeTruthy();
  });

  it('pages a server-filtered catalog one page at a time, without re-asking for page 1', async () => {
    const page = (n) => ({
      status: 'SUCCESS',
      data: {
        products: [{ productId: `pg${n}`, productName: `Catalog item ${n}`, price: 100 * n, rating: 5 - n, isAvailable: true }],
        // The server says it applied the facets — so the shop trusts its paging.
        pagination: { page: n, limit: 1, totalProducts: 2, totalPages: 2, applied: { searchString: '', category: '', gender: '', priceRange: '', sort: 'popular' } },
      },
    });
    shopProductList.mockImplementation(({ page: n }) => Promise.resolve(page(n)));

    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    expect(container.querySelectorAll('.shop-card')).toHaveLength(1);
    expect(shopProductList).toHaveBeenCalledTimes(1);

    const more = buttonsContaining('Show more products', container)[0];
    expect(more).toBeTruthy();
    await act(async () => { more.click(); });
    await flush();

    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
    expect(container.querySelectorAll('.shop-card')).toHaveLength(2);
    // Both pages are on screen and there is nothing left to ask for.
    expect(buttonsContaining('Show more products', container)).toHaveLength(0);
  });

  // "In shop Tab, add infinite scroll so that it load the product on scroll."
  // The catalog pages behind a sentinel at the foot of the grid, observed 500px
  // early, so the next page is already in the grid by the time the shopper gets
  // there. jsdom has no IntersectionObserver, so the stub below stands in for the
  // browser and lets the test say "the shopper scrolled this far".
  it('loads the next page by itself as the shopper scrolls, with no tap', async () => {
    const page = n => ({
      status: 'SUCCESS',
      data: {
        products: [{ productId: `sc${n}`, productName: `Shelf item ${n}`, price: 100 * n, rating: 4.5, isAvailable: true }],
        pagination: {
          page: n, limit: 1, totalProducts: 3, totalPages: 3,
          applied: { searchString: '', category: '', gender: '', priceRange: '', sort: 'popular' },
        },
      },
    });
    shopProductList.mockImplementation(({ page: n }) => Promise.resolve(page(n)));

    const observers = [];
    class FakeIntersectionObserver {
      constructor(callback, options) {
        this.callback = callback;
        this.options = options;
        this.targets = [];
        observers.push(this);
      }
      observe(node) { this.targets.push(node); }
      disconnect() { this.targets = []; }
      unobserve() {}
      // The browser tells the callback which boxes entered the viewport.
      enter() { this.callback(this.targets.map(target => ({ target, isIntersecting: true })), this); }
    }
    const hadObserver = 'IntersectionObserver' in globalThis;
    const previous = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = FakeIntersectionObserver;
    try {
      const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
      // Nothing has happened yet: one page, one card.
      expect(shopProductList).toHaveBeenCalledTimes(1);
      expect(container.querySelectorAll('.shop-card')).toHaveLength(1);

      const sentinel = container.querySelector('.shop-load-sentinel');
      expect(sentinel).toBeTruthy();
      // The sentinel sits BELOW the cards, after the grid, so it is a promise of
      // more rather than something above the fold that pages on load.
      const grid = container.querySelector('.shop-grid');
      expect(grid.compareDocumentPosition(sentinel) & 4).toBe(4);
      // It watches for the edge 500px early — the page arrives before the thumb.
      expect(observers).toHaveLength(1);
      expect(observers[0].options.rootMargin).toBe('500px 0px');
      expect(observers[0].targets).toContain(sentinel);

      // Scrolling the sentinel into view fetches page 2 with no click anywhere.
      await act(async () => { observers[observers.length - 1].enter(); });
      await flush();
      expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
      expect(container.querySelectorAll('.shop-card')).toHaveLength(2);

      // And again, for page 3.
      await act(async () => { observers[observers.length - 1].enter(); });
      await flush();
      expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 }));
      expect(container.querySelectorAll('.shop-card')).toHaveLength(3);
      // Last page reached: the sentinel and the fallback button both go, so
      // nothing keeps asking the API for a page that does not exist.
      expect(container.querySelector('.shop-load-sentinel')).toBeNull();
      expect(buttonsContaining('Show more products', container)).toHaveLength(0);
    } finally {
      if (hadObserver) globalThis.IntersectionObserver = previous;
      else delete globalThis.IntersectionObserver;
    }
  });

  it('keeps the button as the fallback when the browser cannot observe', async () => {
    // No IntersectionObserver in the environment (old browser, or jsdom): the
    // shop must still reach every product, through the button, and must not
    // throw on render.
    expect('IntersectionObserver' in globalThis).toBe(false);
    const page = n => ({
      status: 'SUCCESS',
      data: {
        products: [{ productId: `fb${n}`, productName: `Fallback item ${n}`, price: 100, rating: 4.5, isAvailable: true }],
        pagination: {
          page: n, limit: 1, totalProducts: 2, totalPages: 2,
          applied: { searchString: '', category: '', gender: '', priceRange: '', sort: 'popular' },
        },
      },
    });
    shopProductList.mockImplementation(({ page: n }) => Promise.resolve(page(n)));
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    // The sentinel is still in the DOM (CSS only, no behaviour without the API).
    expect(container.querySelector('.shop-load-sentinel')).toBeTruthy();
    const more = buttonsContaining('Show more products', container)[0];
    await act(async () => { more.click(); });
    await flush();
    expect(container.querySelectorAll('.shop-card')).toHaveLength(2);
  });

  // Reported from the shop, with a screenshot: pick a category after the first
  // load and only 2 products appear, yet the button underneath still says "Show
  // more products (88)" — eight times over. The total came from the server's
  // count for a SUPERSET query and was never re-read for the filter, so it
  // described a catalogue the grid was not showing. Now that the backend filters
  // in SQL (docs/BACKEND-SHOP-CATEGORY-FILTER.md) the count is the filtered one;
  // and if a deployment ever answers with a total that does not describe the
  // cards on screen, the number is dropped instead of lying.
  it('quotes a load-more count that describes the filtered grid', async () => {
    const shelf = (n) => ({
      status: 'SUCCESS',
      data: {
        products: [{ productId: `p${n}`, productName: `Beard balm ${n}`, price: 199, rating: 4.5, isAvailable: true }],
        // The server counted the shelf it was asked for: 3 beard products in
        // total, one per page.
        pagination: {
          page: n, limit: 1, totalProducts: 3, totalPages: 3,
          applied: { searchString: '', category: 'beard-grooming', gender: '', priceRange: '', sort: 'popular' },
        },
      },
    });
    shopProductList.mockImplementation(({ page: n }) => Promise.resolve(shelf(n)));

    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const setFilter = async (label, value) => {
      const select = Array.from(container.querySelectorAll('select')).find(item => item.getAttribute('aria-label') === label);
      select.value = value;
      await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })); });
    };

    await setFilter('Category', 'beard-grooming');
    // The filter went to the server, not into a client-side slice.
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, category: 'beard-grooming' }));
    expect(container.querySelectorAll('.shop-card')).toHaveLength(1);
    const more = buttonsContaining('Show more products', container)[0];
    expect(more.textContent.replace(/\s+/g, ' ')).toContain('Show more products (2)');

    await act(async () => { more.click(); });
    await flush();
    expect(shopProductList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, category: 'beard-grooming' }));
    expect(buttonsContaining('Show more products', container)[0].textContent.replace(/\s+/g, ' ')).toContain('Show more products (1)');

    await act(async () => { buttonsContaining('Show more products', container)[0].click(); });
    await flush();
    expect(container.querySelectorAll('.shop-card')).toHaveLength(3);
    expect(buttonsContaining('Show more products', container)).toHaveLength(0);
  });

  it('never prints a remaining count that the grid contradicts', async () => {
    // The old-shape answer: the server resolved the facet as a superset (88 rows
    // in total, one of which the grid cannot show under this category) while the
    // cards on screen are the client-narrowed few. The number must go, not shrink.
    shopProductList.mockResolvedValue({
      status: 'SUCCESS',
      data: {
        products: [
          { productId: 'only', productName: 'Beard Oil 30ml', price: 199, rating: 4.5, isAvailable: true },
          // A row the shelf does not claim — exactly what the superset query sent.
          { productId: 'stray', productName: 'Keratin Shampoo 200ml', price: 499, rating: 4.5, isAvailable: true },
        ],
        pagination: {
          page: 1, limit: 24, totalProducts: 88, totalPages: 4,
          applied: { searchString: '', category: 'beard-grooming', gender: '', priceRange: '', sort: 'popular' },
        },
      },
    });
    const { container } = await render(<ShopScreen session={SESSION} navigate={vi.fn()} notify={vi.fn()} />);
    const select = Array.from(container.querySelectorAll('select')).find(item => item.getAttribute('aria-label') === 'Category');
    select.value = 'beard-grooming';
    await act(async () => { select.dispatchEvent(new Event('change', { bubbles: true })); });

    const more = buttonsContaining('Show more products', container)[0];
    expect(more.textContent.replace(/\s+/g, ' ')).not.toMatch(/\(\d+\)/);
  });

  it('sends a visitor to the login page with one small line, not a dialog', async () => {
    addToCart('guest', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    sessionStorage.clear();
    const navigate = vi.fn();
    const { container } = await render(<ShopCartScreen session={null} navigate={navigate} notify={vi.fn()} />);

    // The cart itself carries no account copy — the login page says why.
    expect(container.querySelector('.shop-guest-note')).toBeNull();
    expect(container.textContent).not.toMatch(/sign in to place the order/i);

    await act(async () => { buttonsContaining('Proceed to checkout', container)[0].click(); });

    // Straight to the real login page: no dialog anywhere, and the checkout is
    // stashed so signing in lands back on it with the cart intact.
    expect(document.querySelector('.modal-card')).toBeNull();
    expect(navigate).toHaveBeenCalledWith('login', { returnTo: '/shopCheckout', role: 'USER', intent: 'shop' });
    expect(sessionStorage.getItem('mynaaiPendingRoute')).toBe('/shopCheckout');
    // …and the one line it will show is the small info the client asked for.
    expect(sessionStorage.getItem('mynaai:relogin-notice')).toMatch(/sign in to place this order/i);
    expect(sessionStorage.getItem('mynaai:relogin-notice')).toMatch(/cart is saved/i);
  });

  it('sends a direct /shopCheckout link to the login page too, over the bill', async () => {
    addToCart('guest', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    sessionStorage.clear();
    const navigate = vi.fn();
    const { container } = await render(<ShopCheckoutScreen session={null} navigate={navigate} notify={vi.fn()} />);

    // No address form for a visitor …
    expect(container.querySelector('input[autocomplete="name"]')).toBeNull();
    // … and no dialog: the page hands over to login on the first paint.
    expect(document.querySelector('.modal-card')).toBeNull();
    expect(navigate).toHaveBeenCalledWith('login', { returnTo: '/shopCheckout', role: 'USER', intent: 'shop' }, { replace: true });
    // The line that says why is on screen for the moment before the redirect.
    expect(container.querySelector('.shop-gate-redirect').textContent).toMatch(/sign in to place this order/i);
  });

  it('prefills a customer checkout from the customer profile, and keeps the salon one for partners', async () => {
    addToCart('user:user-9', { id: 'sp1', name: 'Beard Oil 30ml', price: 199, mrp: 0, image: '', category: 'beard-grooming', gender: 'men' });
    const { container } = await render(<ShopCheckoutScreen session={CUSTOMER_SESSION} navigate={vi.fn()} notify={vi.fn()} />);

    const name = container.querySelector('input[autocomplete="name"]');
    const phone = container.querySelector('input[autocomplete="tel"]');
    expect(name.value).toBe('Sneha Waghmare');
    expect(phone.value).toBe('9876543210');
    expect(container.textContent).toContain('Delivery to your address');
    expect(container.textContent).toContain('Delivery address');
    expect(container.textContent).not.toContain('Shop / salon address');
  });
});
