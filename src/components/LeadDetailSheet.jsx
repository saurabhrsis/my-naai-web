import React from 'react';
import {
  AlarmClock,
  CalendarDays,
  CircleSlash,
  Clock3,
  Phone,
  UserRound,
  XCircle,
} from 'lucide-react';
import { LEAD_STATE, LEAD_STATE_LABEL, LEAD_STATE_TONE, bookingWindowLabel, leadView } from '../lib/bookingLeads';
import { Modal, StatusPill, formatCurrency, formatDate, formatTime } from './Shared';

// One request, read-only.
//
// This used to open the "New booking request" screen — the one a live push
// notification opens, with its countdown and Accept / Reject / Update
// time. Tapping "Details" on a request from last month therefore offered to
// accept a month-old lead, and its back button dropped the salon in the Queue
// tab. A request that is already accepted, rejected, cancelled or expired has
// exactly one thing to show: what the customer asked for. The answer buttons
// live on the card, where a live request can be answered in one tap inside its
// minute — not behind a screen.
//
// So: no countdown, no actions, no navigation. The sheet closes onto the list
// the salon opened it from.
//
// Reported after the first pass: "not showing all details properly". The slot
// is now its own block at the top (that is what the salon reads first), the
// facts below it are a label/value list that includes everything the API sends
// — mobile, specialist, each service with its price, the total, when the
// request came in, when it expires and the request id — and the number to call
// is a button, not a line of text to copy by hand.
// Requests carry timestamps as epoch milliseconds (createdAt / expiresAt), not
// as a clock string, so they are formatted here rather than pushed through
// formatTime — which reads the first five characters of a number and prints it
// back verbatim when they are not a time.
const dateTime = value => (value
  ? new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  : '');

export function LeadDetailSheet({ lead, now = Date.now(), open, onClose }) {
  if (!lead) return null;
  const view = leadView(lead, now);
  const state = view.state;
  const services = lead.services || [];
  const amount = lead.amount || 0;
  const askedAt = dateTime(lead.createdAt);
  // The window only matters while it is open (or while it is the reason the
  // request died); on an accepted request it is noise.
  const showWindow = lead.expiresAt > 0 && (state === LEAD_STATE.awaiting || state === LEAD_STATE.autoCancelled);

  return (
    <Modal open={open} onClose={onClose} title="Booking request">
      <div className="lead-detail">
        <header className="lead-detail-head">
          <div>
            <span className="eyebrow">CUSTOMER</span>
            <h3>{lead.customerName}</h3>
          </div>
          <StatusPill tone={LEAD_STATE_TONE[state] || 'neutral'} dot>{LEAD_STATE_LABEL[state] || state}</StatusPill>
        </header>

        {/* The slot: the two things the salon reads before anything else. */}
        <div className="lead-detail-slot">
          <div>
            <CalendarDays size={17} aria-hidden="true" />
            <span>
              <small>Date</small>
              <strong>{lead.bookingDate ? formatDate(lead.bookingDate) : 'Not set'}</strong>
            </span>
          </div>
          <div>
            <Clock3 size={17} aria-hidden="true" />
            <span>
              <small>Time slot</small>
              <strong>{lead.bookingTime ? formatTime(lead.bookingTime) : 'Not set'}</strong>
            </span>
          </div>
        </div>

        <dl className="lead-detail-facts">
          <div className="lead-detail-fact">
            <dt>Mobile</dt>
            <dd>
              {lead.customerPhone
                ? <a href={`tel:${lead.customerPhone}`}>{lead.customerPhone}</a>
                : 'Not provided'}
            </dd>
          </div>
          {/* A barber is only on a request when the customer picked one; "Any
              specialist" is what the salon allocates at accept time. */}
          <div className="lead-detail-fact">
            <dt>Specialist</dt>
            <dd>{lead.barberName || 'Any available specialist'}</dd>
          </div>
          <div className="lead-detail-fact">
            <dt>Services</dt>
            <dd>
              {services.length
                ? services.map((service, index) => (
                  <span key={`${service.id || service.name}-${index}`} className="lead-detail-service">
                    <span>{service.name}</span>
                    {service.price > 0 && <em>{formatCurrency(service.price)}</em>}
                  </span>
                ))
                : 'Salon service'}
            </dd>
          </div>
          {amount > 0 && (
            <div className="lead-detail-fact">
              <dt>Total</dt>
              <dd className="total">{formatCurrency(amount)}</dd>
            </div>
          )}
          {askedAt && (
            <div className="lead-detail-fact">
              <dt>Requested</dt>
              <dd>{askedAt}</dd>
            </div>
          )}
          {showWindow && (
            <div className="lead-detail-fact">
              <dt>Answer by</dt>
              <dd>{dateTime(lead.expiresAt)}</dd>
            </div>
          )}
          {lead.id && (
            <div className="lead-detail-fact">
              <dt>Request ID</dt>
              <dd className="id">{lead.id}</dd>
            </div>
          )}
        </dl>

        {lead.customerPhone && (
          <a className="lead-detail-call" href={`tel:${lead.customerPhone}`}>
            <Phone size={16} aria-hidden="true" /> Call {String(lead.customerName || '').split(' ')[0] || 'customer'}
          </a>
        )}

        {/* What happened, in the salon's words. No button is offered for any of
            these — the request is closed. */}
        <p className={`lead-detail-outcome ${state}`}>
          {state === LEAD_STATE.accepted && <>You accepted this request — it is in your <strong>customer queue</strong> as a booking.</>}
          {state === LEAD_STATE.rejected && <><XCircle size={14} aria-hidden="true" /> You rejected this request. The customer was told.</>}
          {state === LEAD_STATE.autoCancelled && <><AlarmClock size={14} aria-hidden="true" /> Nobody answered within {bookingWindowLabel}, so the request was cancelled automatically. It is not a rejection.</>}
          {state === LEAD_STATE.cancelled && <><CircleSlash size={14} aria-hidden="true" /> The customer withdrew this request.</>}
          {state === LEAD_STATE.delayed && <>You proposed a new time and the request is waiting on the customer.</>}
          {state === LEAD_STATE.awaiting && view.canAnswer && (
            <>This request is still open — answer it with <strong>Accept</strong> or <strong>Reject</strong> on the card. {view.countdown} left.</>
          )}
          {state === LEAD_STATE.awaiting && !view.canAnswer && (
            <>The {bookingWindowLabel} answer window for this request has closed. Refresh the list to see how the server recorded it.</>
          )}
        </p>

      </div>
    </Modal>
  );
}

export default LeadDetailSheet;
