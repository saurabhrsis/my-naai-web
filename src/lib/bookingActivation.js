// Whether a salon's booking side is live.
//
// The client's rule: a partner who registers gets the dashboard and the Naai Shop
// straight away — wholesale is the business — and the booking tabs (Customer
// queue, Booking requests, Booking history) open an activation page until the
// owner starts the free trial from it. "The salon should become ready to receive
// online bookings only after the salon owner activates the trial."
//
// A paid plan is live on its own the moment it is bought. The free plan is the
// trial, and the trial starts when the owner presses the button — that press is
// recorded per salon, on this device, in the same way the shell already records
// `isNewSalon` (src/lib/session.js owns the session; this owns one flag).
const KEY = 'mynaai:booking-ready';
export const BOOKING_READY_EVENT = 'mynaai:booking-ready-changed';

const storage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const bookingReadyKey = salonId => `${KEY}:${String(salonId || '').trim()}`;

export function isBookingReady(salonId) {
  const store = storage();
  if (!store || !salonId) return false;
  try {
    return store.getItem(bookingReadyKey(salonId)) === 'true';
  } catch {
    return false;
  }
}

export function markBookingReady(salonId) {
  const store = storage();
  if (!store || !salonId) return false;
  try {
    store.setItem(bookingReadyKey(salonId), 'true');
  } catch {
    return false;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BOOKING_READY_EVENT));
  return true;
}

// ── The trial offer, shown once ──────────────────────────────────────────────
// "On every login of Salon it is showing to start free trial — it should not
// show that, it should only show when first time he registers."
//
// The activation page is a FIRST-RUN screen, so the salon is offered it once and
// the fact is remembered per salon on this device (a different browser or a
// cleared storage offers it once more, which is the same deal `isNewSalon` and
// `--card-raised`-style local flags already make). After that the booking tabs
// open normally and the trial can still be started from Salon account → plan.
const OFFERED_KEY = 'mynaai:trial-offered';

export const trialOfferedKey = salonId => `${OFFERED_KEY}:${String(salonId || '').trim()}`;

export function wasTrialOffered(salonId) {
  const store = storage();
  if (!store || !salonId) return false;
  try {
    return store.getItem(trialOfferedKey(salonId)) === 'true';
  } catch {
    return false;
  }
}

export function markTrialOffered(salonId) {
  const store = storage();
  if (!store || !salonId) return false;
  try {
    store.setItem(trialOfferedKey(salonId), 'true');
  } catch {
    return false;
  }
  return true;
}

export function clearBookingReady(salonId) {
  const store = storage();
  if (!store) return;
  try {
    if (salonId) store.removeItem(bookingReadyKey(salonId));
    else {
      Object.keys(store).filter(key => key.startsWith(`${KEY}:`)).forEach(key => store.removeItem(key));
    }
  } catch {
    /* storage is a cache here; the dashboard still works without it */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(BOOKING_READY_EVENT));
}

// A plan is the free trial when it costs nothing. Plan ids are admin-editable
// (`Free` is seeded, but a renamed row keeps its id), so the price is the honest
// test and the id is the fallback for a record that carries no price.
export function planIsFree(plan) {
  if (!plan) return false;
  if (Number(plan.price) === 0) return true;
  return /^free$/i.test(String(plan.planType || ''));
}

// The one question the dashboard asks: may this salon take bookings right now?
// `ready` is the owner's explicit trial start for a free plan. A record we cannot
// read (no plan fields at all) is never treated as inactive — the gates that own
// the paywall already answer that case, and an unclear profile must not lock a
// partner out of their own queue.
export function salonBookingReady({ plan, expired = false, ready = false } = {}) {
  if (expired) return false;
  if (!plan) return true;
  return planIsFree(plan) ? Boolean(ready) : true;
}
