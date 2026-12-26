import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Registration must not end at a paywall. The salon is created on the free plan,
// with no payment id, no order and no amount — and the caller still gets an error
// it can act on when a backend refuses, so the partner lands on the plan screen
// instead of a dead end.
const { createSalon } = vi.hoisted(() => ({ createSalon: vi.fn() }));

vi.mock('./lib/api', async () => {
  const actual = await vi.importActual('./lib/api');
  return { ...actual, api: { ...actual.api, createSalon } };
});

import { createSalonOnFreePlan } from './lib/salonRegistration';

const payload = {
  salonName: 'Glow Studio',
  ownerName: 'Rita Rao',
  phoneNumber: '9876500000',
  addressLine1: '12 Market Road',
  services: [{ name: 'Hair cut' }],
};

describe('creating the salon at the end of registration', () => {
  beforeEach(() => createSalon.mockReset());

  it('sends the free plan and nothing to pay', async () => {
    createSalon.mockResolvedValue({ status: 'SUCCESS', token: 'session-token', data: { salonId: 'salon-9' } });

    const created = await createSalonOnFreePlan({ payload, tempToken: 'temp-token', planId: 'Free' });

    expect(createSalonCalls()).toHaveLength(1);
    const [body, options] = createSalonCalls()[0];
    expect(body.planType).toBe('Free');
    // The amount guard refuses a free plan that carries an amount, so neither an
    // amount nor a payment id may travel here.
    expect(body).not.toHaveProperty('totalAmount');
    expect(body).not.toHaveProperty('paymentId');
    expect(body).not.toHaveProperty('orderId');
    expect(body.salonName).toBe('Glow Studio');
    // The temporary registration token is the only credential.
    expect(options.headers.Authorization).toBe('Bearer temp-token');
    expect(created).toMatchObject({ token: 'session-token', userId: 'salon-9', planType: 'Free' });
  });

  it('returns a session that is already onboarded, so the dashboard opens', async () => {
    createSalon.mockResolvedValue({ status: 'SUCCESS', token: 'session-token', data: { salonId: 'salon-9' } });

    const { user } = await createSalonOnFreePlan({ payload, tempToken: 'temp-token' });

    expect(user.isNewSalon).toBe(false);
    expect(user.profileCompleted).toBe(true);
    expect(user.salonId).toBe('salon-9');
    expect(user.salon).toMatchObject({ salonId: 'salon-9', planType: 'Free', salonName: 'Glow Studio' });
  });

  it('passes a push token on when the device has one', async () => {
    createSalon.mockResolvedValue({ status: 'SUCCESS', token: 't', data: { salonId: 's' } });
    await createSalonOnFreePlan({ payload, tempToken: 'temp-token', deviceToken: 'fcm-1' });
    expect(createSalonCalls()[0][0].deviceToken).toBe('fcm-1');

    createSalon.mockReset().mockResolvedValue({ status: 'SUCCESS', token: 't', data: { salonId: 's' } });
    await createSalonOnFreePlan({ payload, tempToken: 'temp-token' });
    expect(createSalonCalls()[0][0]).not.toHaveProperty('deviceToken');
  });

  it('reads the salon id from either shape the API answers with', async () => {
    for (const response of [
      { status: 'SUCCESS', token: 't', salonId: 'top-level' },
      { status: 'SUCCESS', token: 't', data: { token: 'nest', salon: { salonId: 'nested' } } },
      { status: 'SUCCESS', token: 't', salon: { salonId: 'sibling' } },
    ]) {
      createSalon.mockReset().mockResolvedValue(response);
      const created = await createSalonOnFreePlan({ payload, tempToken: 'temp-token' });
      expect(created.userId).toBeTruthy();
      expect(created.token).toBeTruthy();
    }
  });

  it('fails with a sentence the partner can read, so the caller can fall back', async () => {
    createSalon.mockResolvedValue({ status: 'FAILED', message: 'This plan is free — start it without a payment.' });
    await expect(createSalonOnFreePlan({ payload, tempToken: 'temp-token' }))
      .rejects.toThrow('This plan is free — start it without a payment.');

    createSalon.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { salonId: 'salon-9' } });
    await expect(createSalonOnFreePlan({ payload, tempToken: 'temp-token' }))
      .rejects.toThrow(/without a login session/);

    createSalon.mockReset().mockResolvedValue({ status: 'SUCCESS', token: 't' });
    await expect(createSalonOnFreePlan({ payload, tempToken: 'temp-token' }))
      .rejects.toThrow(/without a salon ID/);

    createSalon.mockReset();
    await expect(createSalonOnFreePlan({ payload, tempToken: '' }))
      .rejects.toThrow(/sign in again/);
    expect(createSalon).not.toHaveBeenCalled();
  });
});

function createSalonCalls() {
  return createSalon.mock.calls;
}

// The wiring, not just the helper: the registration form's last step must create
// the salon itself, and the plan screen may only appear as a fallback.
describe('the registration step in App.jsx', () => {
  const app = readFileSync(`${process.cwd()}/src/App.jsx`, 'utf8');

  it('creates the salon on the free plan instead of sending the partner to plans', () => {
    expect(app).toContain('createSalonOnFreePlan({');
    // The plan screen is the catch, not the path.
    expect((app.match(/setStep\('plans'\)/g) || []).length).toBe(1);
    const catchAt = app.indexOf('catch (freePlanError)');
    const fallbackAt = app.indexOf("setStep('plans')");
    expect(catchAt).toBeGreaterThan(-1);
    expect(fallbackAt).toBeGreaterThan(catchAt);
  });

  it('says what the button does, and lands the owner in the shop', () => {
    expect(app).toContain('Create my salon');
    expect(app).not.toContain('Choose a plan <ChevronRight');
    expect(app).toContain("landing: 'shop'");
    // No payment step is reachable from the registration form itself.
    expect(app).not.toContain("onComplete({ role: 'SALON' }");
  });

  // "Salon account bante hi shop pe": the landing hand-over has to survive the
  // rest of `completeAuth`. The form collected the profile, so the account is
  // complete — and a slow (or failed) profile probe must not push it into the
  // onboarding editor on the way to the Shop.
  it('keeps the fresh salon complete and sends it to the shop', () => {
    expect(app).toContain('export function landingRouteForSession');
    expect(app).toContain('landingRouteForSession({');
    const completeAuth = app.slice(app.indexOf('const completeAuth'), app.indexOf('const requestOtpFromUser') > -1 ? app.indexOf('const requestOtpFromUser') : undefined);
    expect(completeAuth).toContain("sessionToStore.isNewSalon = false");
    expect(completeAuth).toContain('resolveResumeRoute(stored.role, popPendingRoute())');
  });
});
