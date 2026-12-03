import React from 'react';
import { ArrowRight, CalendarClock, History, Inbox, LockKeyhole, ShoppingBag, UsersRound } from 'lucide-react';
import { Button, Modal } from './Shared';

// The expired-plan notice, shown ONLY when a partner opens one of the three tabs
// a lapsed plan no longer covers — the Customer queue, the Booking requests and
// the Booking history.
//
// It used to be the other way round: an expired plan replaced the whole portal
// with a paywall, so a salon that had not renewed could not read its own profile
// or its shop orders either. Those are not the plan's features — the queue, the
// requests and the history are. The rest of My Naai now stays open, and this
// modal is the gate on the three that close.
//
// Two exits, exactly as the owner asked: renew (the renewal UI, `mode: 'RENEW'`)
// or cancel, which lands the partner in the Naai Shop — somewhere useful, rather
// than back on the tab they cannot open.
//
// Read on a phone: the three closed tabs are named one per row (an icon, the
// name, a lock) instead of being run together in a sentence, and the two exits
// live in the sheet's FOOTER — pinned under the copy, so the button that renews
// is never below the fold of a small screen.
const CLOSED_TABS = [
  { label: 'Customer queue', icon: UsersRound },
  { label: 'Booking requests', icon: Inbox },
  { label: 'Booking history', icon: History },
];

export function SubscriptionEndedModal({ open, onRenew, onCancel }) {
  if (!open) return null;
  return (
    <Modal
      open
      onClose={onCancel}
      title="Your subscription has ended"
      footer={(
        <div className="subscription-ended-actions">
          <Button onClick={onRenew}>Renew subscription <ArrowRight size={16} /></Button>
          <Button variant="secondary" onClick={onCancel}>Cancel</Button>
          <small className="subscription-ended-hint">Cancel opens the Naai Shop.</small>
        </div>
      )}
    >
      <div className="subscription-ended-body">
        <span className="subscription-ended-mark" aria-hidden="true"><LockKeyhole size={20} /></span>
        <p>
          <strong>These three tabs are closed until you renew.</strong>{' '}
          Renew your subscription to open this feature again.
        </p>
        <ul className="subscription-ended-tabs">
          {CLOSED_TABS.map(({ label, icon: Icon }) => (
            <li key={label}>
              <span className="subscription-ended-tab-icon" aria-hidden="true"><Icon size={15} /></span>
              <span className="subscription-ended-tab-label">{label}</span>
              <LockKeyhole size={13} className="subscription-ended-tab-lock" aria-hidden="true" />
            </li>
          ))}
        </ul>
        <ul className="subscription-ended-list">
          <li><CalendarClock size={15} aria-hidden="true" /> Everything else stays open — your profile, shop orders and account.</li>
          <li><ShoppingBag size={15} aria-hidden="true" /> No customer payments happen here; the plan is a partner subscription.</li>
        </ul>
      </div>
    </Modal>
  );
}

export default SubscriptionEndedModal;
