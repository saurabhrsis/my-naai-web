import React from 'react';
import { CalendarCheck2, Inbox, Rocket, ShoppingBag, UsersRound } from 'lucide-react';
import { Button } from './Shared';

// The page a partner sees when they tap Customer queue, Booking requests or
// Booking history before the booking side of the salon is live.
//
// Client's copy, verbatim:
//   Heading:     Get More Bookings with MyNaai
//   Description: Start your free trial to make your salon available for online
//                bookings.
//   Button:      Start Free Trial
//
// It replaces the old "choose a plan and pay before your dashboard opens" step
// at registration: the portal, the shop and the profile are already open, and
// this page is the only thing standing between the salon and its first booking.
// The shop stays one tap away in the footer, because wholesale is what most new
// partners come for first.
const ACTIVATION_COPY = {
  eyebrow: 'BOOKINGS',
  heading: 'Get More Bookings with MyNaai',
  description: 'Start your free trial to make your salon available for online bookings.',
  button: 'Start Free Trial',
};

const INCLUDED = [
  { label: 'Customer queue', icon: UsersRound },
  { label: 'Booking requests', icon: Inbox },
  { label: 'Booking history', icon: CalendarCheck2 },
];

export function BookingActivationScreen({ onStart, onOpenShop, starting = false }) {
  return (
    <div className="screen booking-activation-screen">
      <div className="booking-activation-card">
        <span className="booking-activation-mark" aria-hidden="true"><Rocket size={22} /></span>
        <span className="eyebrow">{ACTIVATION_COPY.eyebrow}</span>
        <h1>{ACTIVATION_COPY.heading}</h1>
        <p className="booking-activation-copy">{ACTIVATION_COPY.description}</p>
        <ul className="booking-activation-list">
          {INCLUDED.map(({ label, icon: Icon }) => (
            <li key={label}><Icon size={15} aria-hidden="true" /><span>{label}</span></li>
          ))}
        </ul>
        <Button className="booking-activation-start" onClick={onStart} loading={starting}>{ACTIVATION_COPY.button}</Button>
        <p className="booking-activation-note">No card needed. The Naai Shop stays open either way.</p>
        {onOpenShop && (
          <button type="button" className="booking-activation-shop" onClick={onOpenShop}>
            <ShoppingBag size={15} /> Go to the Naai Shop
          </button>
        )}
      </div>
    </div>
  );
}

export { ACTIVATION_COPY };
export default BookingActivationScreen;
