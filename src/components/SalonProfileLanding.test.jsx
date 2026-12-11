import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditSalonProfileScreen } from './SalonScreens';
import { ConfirmProvider } from './ConfirmDialog';

// Where a partner lands after finishing the profile.
//
// The client's rule: "Salon side after creating account redirect it to shop
// tab." Registration already does it (`App.completeAuth` takes `landing:
// 'shop'`), but a brand-new partner can arrive through the onboarding editor
// instead — registration hands over with `isNewSalon` when the profile is still
// thin — and that save used to go to Account, not the Shop. Wholesale is the
// business; booking is the later upsell the Customer queue offers.

const { salonProfile, editSalonProfile } = vi.hoisted(() => ({ salonProfile: vi.fn(), editSalonProfile: vi.fn() }));

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return { ...actual, api: { ...actual.api, salonProfile, editSalonProfile } };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const fullProfile = {
  salonId: 'salon-1',
  salonName: 'Glamour Studio',
  ownerName: 'Ravi Kumar',
  phoneNumber: '9876543210',
  email: 'ravi@example.com',
  addressLine1: 'Sitabuldi, Nagpur',
  city: 'Nagpur',
  state: 'Maharashtra',
  pincode: '440012',
  genderType: 'MALE',
  latitude: 21.12,
  longitude: 79.08,
  services: [{ serviceId: 's1', serviceName: 'Haircut', price: 250, durationMinutes: 30 }],
  businessHours: [{ openingTime: '10:00:00', closingTime: '20:00:00', holidayDays: [] }],
  imagesArray: [],
  profileCompleted: true,
  planType: 'Free',
  isPlanActive: true,
  planStartDate: '2026-12-01',
  planEndDate: '2027-03-01',
};

const flush = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };

function submitButton(container, label) {
  return Array.from(container.querySelectorAll('button')).find(node => node.textContent.trim().startsWith(label));
}

async function renderEditor({ params }) {
  const navigate = vi.fn();
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <ConfirmProvider>
        <EditSalonProfileScreen
          params={params}
          session={{ userId: 'salon-1', user: { salon: fullProfile }, isNewSalon: Boolean(params?.isOnboarding) }}
          navigate={navigate}
          notify={() => {}}
          onSessionUpdate={() => {}}
          onLogout={() => {}}
        />
      </ConfirmProvider>,
    );
  });
  await flush();
  return { container, root, navigate };
}

describe('the profile editor landing', () => {
  let mounted = null;

  beforeEach(() => {
    localStorage.clear();
    salonProfile.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { salon: fullProfile } });
    editSalonProfile.mockReset().mockResolvedValue({ status: 'SUCCESS' });
  });

  afterEach(() => {
    if (mounted?.root) act(() => mounted.root.unmount());
    mounted?.container?.remove();
    mounted = null;
    vi.clearAllMocks();
  });

  it('opens the Naai Shop after a new partner completes the onboarding editor', async () => {
    mounted = await renderEditor({ params: { isOnboarding: 'true' } });

    const save = submitButton(mounted.container, 'Save and continue');
    expect(save, 'the onboarding button is on screen').toBeTruthy();
    await act(async () => { save.click(); });
    await flush();

    expect(editSalonProfile).toHaveBeenCalled();
    expect(mounted.navigate).toHaveBeenCalledWith('shop', {}, { replace: true });
    // Never the payment screen and never Account on the onboarding path.
    expect(mounted.navigate).not.toHaveBeenCalledWith('subscription', expect.anything(), expect.anything());
    expect(mounted.navigate).not.toHaveBeenCalledWith('account', expect.anything(), expect.anything());
  });

  it('still returns to Account for a routine edit', async () => {
    mounted = await renderEditor({ params: {} });

    const save = submitButton(mounted.container, 'Save profile');
    expect(save).toBeTruthy();
    await act(async () => { save.click(); });
    await flush();

    expect(mounted.navigate).toHaveBeenCalledWith('account', {}, { replace: true });
    expect(mounted.navigate).not.toHaveBeenCalledWith('shop', expect.anything(), expect.anything());
  });
});
