import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect } from 'vitest';
import { LeadDetailSheet } from './LeadDetailSheet';
import { normalizeLead } from '../lib/bookingLeads';
import { formatCurrency } from './Shared';

// "Booking Details Page also not looking good and not showing all details
// properly. make it better and all details. currently all details are not
// showing perfectly."
//
// The sheet used to print six rows and leave out everything else the API sends:
// each service's price, the total, when the request came in, when its window
// closes and the request id. All of it is on the sheet now, in one label/value
// list under the slot.
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const flush = async () => { await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };

const fullLead = () => normalizeLead({
  bookingRequestId: 'req-42',
  customerName: 'Sana Khan',
  customerPhone: '9876500001',
  bookingDate: '2026-11-06',
  bookingTime: '18:30:00',
  status: 'ACCEPTED',
  createdAt: '2026-10-12T11:02:00.000Z',
  services: [
    { serviceName: 'Haircut', price: 300 },
    { serviceName: 'Beard trim', price: 150 },
  ],
});

async function renderSheet(lead) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<LeadDetailSheet lead={lead} open onClose={() => {}} />);
  });
  await flush();
  return { container, root };
}

describe('booking request details sheet', () => {
  it('shows every detail the request carries, not just the six it used to', async () => {
    const lead = fullLead();
    const { container } = await renderSheet(lead);
    const sheet = container.querySelector('.modal-card');
    expect(sheet).not.toBeNull();
    const text = sheet.textContent;

    // The slot is its own block at the top.
    expect(sheet.querySelector('.lead-detail-slot')).not.toBeNull();
    expect(text).toContain('Time slot');
    expect(text).toContain('6:30');

    // Every fact, on the label/value list.
    expect(text).toContain('Sana Khan');
    expect(text).toContain('9876500001');
    expect(text).toContain('Haircut');
    expect(text).toContain('Beard trim');
    expect(text).toContain(formatCurrency(300));
    expect(text).toContain(formatCurrency(150));
    expect(text).toContain(formatCurrency(450));
    expect(text).toContain('Requested');
    // Timestamps are epoch milliseconds on the wire: they must be read as
    // dates, never printed back as a 13-digit number.
    expect(text).not.toMatch(/\b1\d{12}\b/);
    expect(text).toContain('Request ID');
    expect(text).toContain('req-42');
    // Two services for a total: the prices are aligned on their own line each.
    expect(sheet.querySelectorAll('.lead-detail-service')).toHaveLength(2);
    expect(sheet.querySelectorAll('.lead-detail-fact').length).toBeGreaterThanOrEqual(5);
  });

  it('keeps the phone number tappable and adds a call button', async () => {
    const { container } = await renderSheet(fullLead());
    const links = Array.from(container.querySelectorAll('a[href="tel:9876500001"]'));
    expect(links.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.lead-detail-call')).not.toBeNull();
    expect(container.querySelector('.lead-detail-call').textContent).toContain('Call Sana');
  });

  it('never offers Accept or Reject — the answer stays on the card', async () => {
    const { container } = await renderSheet(fullLead());
    const labels = Array.from(container.querySelectorAll('button')).map(button => button.textContent.trim());
    expect(labels).not.toContain('Accept');
    expect(labels).not.toContain('Reject');
  });

  it('says what the request is missing instead of leaving the row blank', async () => {
    const lead = normalizeLead({ bookingRequestId: 'req-9', customerName: 'Guest', status: 'CANCELLED' });
    const { container } = await renderSheet(lead);
    const text = container.querySelector('.modal-card').textContent;
    expect(text).toContain('Not provided');
    expect(text).toContain('Any available specialist');
    expect(text).toContain('Salon service');
    // No call button for a number we do not have.
    expect(container.querySelector('.lead-detail-call')).toBeNull();
  });
});
