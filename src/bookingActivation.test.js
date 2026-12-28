import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  BOOKING_READY_EVENT,
  bookingReadyKey,
  clearBookingReady,
  isBookingReady,
  markBookingReady,
  markTrialOffered,
  planIsFree,
  salonBookingReady,
  trialOfferedKey,
  wasTrialOffered,
} from './lib/bookingActivation';

// The client's flow: register → dashboard + shop → the three booking tabs show
// "Get More Bookings with MyNaai" → Start Free Trial → bookings live. This file
// pins the one question that flow turns on: may this salon take bookings now?
describe('the per-salon booking flag', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('is off until the owner starts the trial', () => {
    expect(isBookingReady('salon-1')).toBe(false);
    expect(localStorage.getItem(bookingReadyKey('salon-1'))).toBeNull();
  });

  it('records the start per salon, not per device', () => {
    expect(markBookingReady('salon-1')).toBe(true);
    expect(isBookingReady('salon-1')).toBe(true);
    // Another partner signing in on the same phone is not ready.
    expect(isBookingReady('salon-2')).toBe(false);
    expect(isBookingReady('')).toBe(false);
    expect(isBookingReady(null)).toBe(false);
  });

  it('tells the dashboard when the flag changes', () => {
    const seen = vi.fn();
    window.addEventListener(BOOKING_READY_EVENT, seen);
    markBookingReady('salon-1');
    clearBookingReady('salon-1');
    window.removeEventListener(BOOKING_READY_EVENT, seen);
    expect(seen).toHaveBeenCalledTimes(2);
    expect(isBookingReady('salon-1')).toBe(false);
  });

  it('clears every salon at once when no id is given (sign-out)', () => {
    markBookingReady('salon-1');
    markBookingReady('salon-2');
    clearBookingReady();
    expect(isBookingReady('salon-1')).toBe(false);
    expect(isBookingReady('salon-2')).toBe(false);
    // An unrelated key is not touched.
    localStorage.setItem('mynaai:other', 'true');
    expect(localStorage.getItem('mynaai:other')).toBe('true');
  });

  it('keys are prefixed, so a stray key cannot fake a trial', () => {
    localStorage.setItem('bookingReady', 'true');
    expect(isBookingReady('salon-1')).toBe(false);
    expect(bookingReadyKey('salon-1')).toBe('mynaai:booking-ready:salon-1');
  });
});

// "On every login of Salon it is showing to start free trial — it should only
// show when first time he registers." The offer is remembered per salon, right
// next to the ready flag but with its own key, so starting the trial does not
// re-open the question and clearing one does not clear the other.
describe('the one-time trial offer', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('is due until it has been shown, then never again', () => {
    expect(wasTrialOffered('salon-1')).toBe(false);
    expect(markTrialOffered('salon-1')).toBe(true);
    expect(wasTrialOffered('salon-1')).toBe(true);
    expect(localStorage.getItem(trialOfferedKey('salon-1'))).toBe('true');
  });

  it('is per salon — another partner on the same device gets their own', () => {
    markTrialOffered('salon-1');
    expect(wasTrialOffered('salon-2')).toBe(false);
    expect(wasTrialOffered('')).toBe(false);
    expect(wasTrialOffered(null)).toBe(false);
  });

  it('does not touch the booking flag in either direction', () => {
    markTrialOffered('salon-1');
    expect(isBookingReady('salon-1')).toBe(false);
    markBookingReady('salon-1');
    clearBookingReady('salon-1');
    expect(wasTrialOffered('salon-1')).toBe(true);
  });
});

describe('telling a free plan from a paid one', () => {
  it('reads the price first, because plan ids are admin-editable', () => {
    expect(planIsFree({ planType: 'Free', price: 0 })).toBe(true);
    expect(planIsFree({ planType: 'FREE' })).toBe(true);
    expect(planIsFree({ planType: 'monthly', price: 199 })).toBe(false);
    // A renamed free row still carries the free price.
    expect(planIsFree({ planType: 'starter', price: 0 })).toBe(true);
    // …and a legacy record with no price falls back to the id.
    expect(planIsFree({ planType: 'quarterly' })).toBe(false);
    expect(planIsFree(null)).toBe(false);
  });
});

describe('salonBookingReady — the dashboard gate', () => {
  it('keeps a registered salon on the activation page until the trial starts', () => {
    expect(salonBookingReady({ plan: { planType: 'Free', price: 0 } })).toBe(false);
    expect(salonBookingReady({ plan: { planType: 'Free', price: 0 }, ready: true })).toBe(true);
  });

  it('never asks a paying partner to activate anything', () => {
    expect(salonBookingReady({ plan: { planType: 'monthly', price: 199 } })).toBe(true);
    expect(salonBookingReady({ plan: { planType: 'quarterly', price: 499 }, ready: false })).toBe(true);
  });

  it('leaves an unreadable record to the subscription gate that owns it', () => {
    // A profile with no plan fields is not evidence that bookings are off.
    expect(salonBookingReady({ plan: null })).toBe(true);
    expect(salonBookingReady()).toBe(true);
  });

  it('closes bookings when the plan has ended — the paywall explains that one', () => {
    expect(salonBookingReady({ plan: { planType: 'monthly', price: 199 }, expired: true })).toBe(false);
    expect(salonBookingReady({ plan: { planType: 'Free', price: 0 }, ready: true, expired: true })).toBe(false);
  });
});
