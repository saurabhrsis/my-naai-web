import { api } from './api';

// The salon account is created ON THE FREE PLAN, at the end of registration,
// before any money is mentioned.
//
// The client's order of events: "After a salon owner creates an account and
// completes registration, allow direct entry to the salon dashboard. Do not force
// subscription activation immediately after registration. The Naai Shop should be
// accessible without a booking subscription or trial." The dashboard and the shop
// are the business; the trial is an upsell that the owner starts later, from the
// activation page behind Customer queue / Booking requests / Booking history.
//
// So this helper does the one thing registration is for — create the salon — and
// sends no payment id, no order, no amount: `create-salon-with-plan` accepts a
// free plan on its own (the amount guard in docs/BACKEND-SALON-PLANS-API.md runs
// only when a `totalAmount` is present, and it refuses a free plan that carries
// one, because a free plan can never travel through the gateway). The caller still owns the fallback: a backend that refuses the
// free row must be able to send the partner to the plan screen rather than
// dead-end the registration, which is why every failure here is a thrown error
// with a sentence a partner can read.
export async function createSalonOnFreePlan({ payload, tempToken, deviceToken = '', planId = 'Free' } = {}) {
  if (!tempToken) throw new Error('Salon verification expired. Please sign in again.');
  // No `totalAmount` and no payment id on purpose: the amount guard refuses a
  // free plan that arrives with an amount (`"This plan is free — start it without
  // a payment."`), and the guard skips a request that carries no amount.
  const body = { ...payload, planType: planId };
  if (deviceToken) body.deviceToken = deviceToken;
  const response = await api.createSalon(body, { headers: { Authorization: `Bearer ${tempToken}` } });
  if (response?.status !== 'SUCCESS') {
    throw new Error(response?.message || 'Salon registration failed.');
  }
  const token = response.token || response.data?.token;
  if (!token) throw new Error('Salon registration completed without a login session.');
  const salonId = response.salonId
    || response.data?.salonId
    || response.salon?.salonId
    || response.data?.salon?.salonId;
  if (!salonId) throw new Error('Salon registration completed without a salon ID.');
  return {
    token,
    userId: salonId,
    planType: planId,
    // What the session stores: the profile the partner just filled in, plus the
    // ids. `isNewSalon: false` is what keeps `completeAuth` from bouncing a
    // finished registration back into the onboarding editor.
    user: {
      ...payload,
      planType: planId,
      salonId,
      salon: { ...payload, salonId, planType: planId },
      isNewSalon: false,
      profileCompleted: true,
    },
  };
}
