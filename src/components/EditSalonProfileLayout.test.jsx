import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EditSalonProfileScreen } from './SalonScreens';
import { ConfirmProvider } from './ConfirmDialog';

// "Edit Salon Profile, UI are disturbed — make it better like app."
//
// The top of the screen was three separate bordered bars stacked above the form
// (the plan strip, the "N required details still missing" bar and the
// required-fields note), and the sticky Cancel / Save sat on the last card.
// These guards pin the new shape: ONE summary card, the form after it, and the
// action bar as the last thing in the form with room reserved for it.
const { salonProfile } = vi.hoisted(() => ({ salonProfile: vi.fn() }));

vi.mock('../lib/api', async () => {
  const actual = await vi.importActual('../lib/api');
  return { ...actual, api: { ...actual.api, salonProfile } };
});

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const profile = {
  salonId: 'salon-1',
  salonName: 'Glamour Studio',
  ownerName: 'Ravi',
  phoneNumber: '9876543210',
  addressLine1: 'Sitabuldi, Nagpur',
  genderType: 'MALE',
  latitude: 21.12,
  longitude: 79.08,
  services: [{ serviceId: 's1', serviceName: 'Haircut', price: 250, durationMinutes: 30 }],
  businessHours: [{ openingTime: '10:00:00', closingTime: '20:00:00' }],
  profileCompleted: true,
  planType: 'Free',
  planStartDate: new Date().toISOString(),
  planEndDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
  isPlanActive: true,
};

const flush = async () => { await act(async () => { await Promise.resolve(); }); };

describe('the salon profile editor layout', () => {
  let container = null;
  let root = null;

  beforeEach(async () => {
    salonProfile.mockReset().mockResolvedValue({ status: 'SUCCESS', data: { salon: profile } });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <ConfirmProvider>
          <EditSalonProfileScreen
            params={{ profileData: profile }}
            session={{ userId: 'salon-1', user: { salon: profile }, isNewSalon: false }}
            navigate={() => {}}
            notify={() => {}}
            onSessionUpdate={() => {}}
          />
        </ConfirmProvider>,
      );
    });
    await flush();
  });

  afterEach(() => {
    if (root) act(() => root.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  it('puts the plan, the profile status and the legend in one summary card', () => {
    const overview = container.querySelector('.editor-overview');
    expect(overview).toBeTruthy();
    expect(overview.querySelector('.editor-plan-strip')).toBeTruthy();
    expect(overview.querySelector('.editor-status-bar')).toBeTruthy();
    expect(overview.querySelector('.required-legend')).toBeTruthy();
    // One card, not three: nothing in the overview draws its own frame.
    expect(overview.querySelectorAll('.editor-status-bar').length).toBe(1);
    // …and it is not inside the form, which now starts with the first section.
    expect(overview.closest('form')).toBeNull();
  });

  it('opens on the first section instead of a wall of chrome', () => {
    const form = container.querySelector('form.profile-editor');
    expect(form).toBeTruthy();
    const sections = form.querySelectorAll(':scope > .editor-section');
    expect(sections.length).toBeGreaterThan(3);
    // The form's first child is a section (the old layout started with a
    // standalone paragraph of legend text).
    expect(form.firstElementChild.classList.contains('editor-section')).toBe(true);
  });

  it('keeps Cancel and Save together in the sticky action bar, last in the form', () => {
    const form = container.querySelector('form.profile-editor');
    const actions = form.lastElementChild;
    expect(actions.classList.contains('editor-actions')).toBe(true);
    const labels = Array.from(actions.querySelectorAll('button')).map(node => node.textContent.trim());
    expect(labels.some(label => label.startsWith('Cancel'))).toBe(true);
    expect(labels.some(label => label.startsWith('Save'))).toBe(true);
  });
});
