import React, { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleDollarSign,
  Clock3,
  ExternalLink,
  ImageOff,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import { getFileUrl } from '../lib/api';

export const GOLD = '#f1b96c';
export const GREEN = '#6ed19e';
export const RED = '#f27b74';

// ── Surface: "website" vs "app" ──────────────────────────────────────────────
// Several screens (home/discovery, the salon page, About/FAQ/Terms/Privacy,
// Contact) are rendered in BOTH places: the public marketing website for
// logged-out visitors, and inside the signed-in shell where the product must
// behave like the mobile app.
//
// The website sells — it ends pages with the testimonial carousel and the
// multi-column site footer. The app does not: inside the shell those blocks are
// dead weight below a bottom nav bar, so the shell marks itself as 'app' and
// the marketing blocks render nothing.
//
// Default is 'website' so a screen rendered outside any provider (the public
// pages, and every existing test that mounts a screen directly) keeps the
// marketing chrome it has today.
const SurfaceContext = createContext('website');

export function SurfaceProvider({ value = 'website', children }) {
  return <SurfaceContext.Provider value={value}>{children}</SurfaceContext.Provider>;
}

export function useSurface() {
  return useContext(SurfaceContext);
}

// True inside the signed-in shell (customer app or salon partner portal).
export function useIsAppSurface() {
  return useContext(SurfaceContext) === 'app';
}

export function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

export function firstName(value) {
  const name = String(value || '').trim().split(/\s+/)[0] || 'there';
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

// 'YYYY-MM-DD' is a calendar day, not an instant. `new Date('2026-12-04')`
// parses as UTC midnight, which prints as the day BEFORE in any timezone west
// of Greenwich (and is why a date-only value must never round-trip through
// toISOString either — see ScheduleScreen's bookingDate).
function parseCalendarDate(value) {
  const match = typeof value === 'string' ? value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value, options = {}) {
  if (!value) return '—';
  const parsed = parseCalendarDate(value) || new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  });
}

export function formatTime(value) {
  if (!value) return '—';
  const [hours, minutes] = String(value).slice(0, 5).split(':').map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return String(value);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatCurrency(value) {
  const number = Number(value);
  if (Number.isNaN(number)) return `₹ ${value || 0}`;
  return `₹ ${number.toLocaleString('en-IN')}`;
}

export function getInitials(value) {
  const words = String(value || 'My Naai').trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'MN';
}

// Distances live in src/lib/geo.js — one implementation for salon discovery,
// shop deliveries and the map previews, re-exported here because every screen
// already imports these names from Shared.
export { getDistanceInKm, normalizeDistanceInKm, formatDistanceInKm, formatCoordinates, mapsUrl, openStreetMapEmbedUrl, toPoint } from '../lib/geo';

// Salon open/closed status.
//
// When a salon has published timings, the status ALWAYS follows the Indian
// clock (Asia/Kolkata) — the viewer's device timezone is not the authority,
// so a phone set to any other zone still sees the right state. The API's
// `isOpen` flag is only honoured when no timings exist: that column defaults
// to `false` in the database (any salon that was never manually toggled
// carries the default), and trusting it as a boolean used to make every such
// salon read CLOSED in the middle of its working hours.
const WEEK_DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

// A weekly off is stored as either its name ("Sunday") or its index (0 = Sunday,
// the JS `getDay()` order): the partner editor writes `[Number(holiday)]`
// whenever the value looks numeric. Comparing only names meant a salon whose
// off-day was saved as `1` still read "Open now" every Monday.
function isHolidayDay(holidayDays, weekdayName) {
  const today = String(weekdayName || '').trim().toLowerCase();
  const todayIndex = WEEK_DAY_NAMES.indexOf(today);
  return (Array.isArray(holidayDays) ? holidayDays : []).some(day => {
    if (day === null || day === undefined || day === '') return false;
    const raw = String(day).trim().toLowerCase();
    if (raw === today) return true;
    const numeric = Number(raw);
    return Number.isFinite(numeric) && Math.trunc(numeric) === numeric && numeric >= 0 && numeric <= 6 && numeric === todayIndex;
  });
}

// "HH:MM[:SS]" → minutes past midnight, or null when the value is not a time.
function clockMinutes(value) {
  if (!value) return null;
  const parts = String(value).slice(0, 5).split(':').map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return null;
  return parts[0] * 60 + parts[1];
}

// A window that may run past midnight (20:00 → 02:00) counts as one stretch.
function withinWindow(currentMinutes, start, end) {
  const startMinutes = clockMinutes(start);
  const endMinutes = clockMinutes(end);
  if (startMinutes === null || endMinutes === null) return false;
  return endMinutes > startMinutes
    ? currentMinutes >= startMinutes && currentMinutes < endMinutes
    : currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

export function getSalonStatus(businessHours = [], explicitOpen, now = new Date()) {
  const schedule = Array.isArray(businessHours) ? businessHours[0] : businessHours;
  if (!schedule?.openingTime || !schedule?.closingTime) {
    if (typeof explicitOpen === 'boolean') return explicitOpen ? { isOpen: true, text: 'OPEN NOW', color: GREEN, reason: 'manual' } : { isOpen: false, text: 'CLOSED', color: RED, reason: 'manual' };
    return { isOpen: false, text: 'CLOSED', color: RED, reason: 'unknown' };
  }

  const nowParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', weekday: 'long', hour12: false,
  }).formatToParts(now);
  const currentDay = nowParts.find(part => part.type === 'weekday')?.value;
  // A few ICU versions report midnight as "24" under hour12:false (h24 cycle) —
  // fold it back to 00 so 12:05 am still reads as 5 minutes past midnight.
  let hourValue = Number(nowParts.find(part => part.type === 'hour')?.value || 0);
  if (hourValue === 24) hourValue = 0;
  const currentMinutes = hourValue * 60 + Number(nowParts.find(part => part.type === 'minute')?.value || 0);
  if (isHolidayDay(schedule.holidayDays, currentDay)) return { isOpen: false, text: 'CLOSED · HOLIDAY', color: RED, reason: 'holiday' };
  const isOpen = withinWindow(currentMinutes, schedule.openingTime, schedule.closingTime);
  // The salon publishes a break inside its own opening hours (lunch, a staff
  // change-over). The door is open but the chair is not, so a booking taken
  // then is a booking the salon cannot keep — the card must not say "Open now".
  if (isOpen && withinWindow(currentMinutes, schedule.breakStartTime, schedule.breakEndTime)) {
    return { isOpen: false, text: 'ON BREAK', color: RED, reason: 'break' };
  }
  return { isOpen, text: isOpen ? 'OPEN NOW' : 'CLOSED', color: isOpen ? GREEN : RED, reason: isOpen ? 'open' : 'hours' };
}

// The salon's own opening hours, as one line ("09:00 am – 09:00 pm"), or '' when
// the record carries no schedule. The salon card shows this where it used to
// advertise a waiting time: opening hours are a fact from the salon's record, a
// queue estimate is a guess that a walk-in customer invalidates the moment they
// sit down.
export function salonHoursLabel(businessHours) {
  const schedule = Array.isArray(businessHours) ? businessHours[0] : businessHours;
  if (!schedule?.openingTime || !schedule?.closingTime) return '';
  return `${formatTime(schedule.openingTime)} – ${formatTime(schedule.closingTime)}`;
}

export function normalizeSalon(item = {}) {
  const status = getSalonStatus(item.businessHours, item.isOpen);
  return {
    ...item,
    id: item.salonId || item.id,
    name: item.salonName || item.name || 'Unnamed salon',
    address: item.addressLine1 || item.address || item.city || 'Location not available',
    location: item.city || '',
    rating: Number(item.ratingAverage || item.rating || 0),
    reviews: Number(item.totalReviews || item.reviews || 0),
    image: item.imageUrl || item.imagesArray?.[0] || '',
    images: item.imagesArray || (item.imageUrl ? [item.imageUrl] : []),
    isOpen: status.isOpen,
    statusText: status.text,
    statusColor: status.color,
    // No `waitTime` any more: the portal does not quote a waiting time (salons
    // take walk-ins, so any number would be a guess). The salon's own opening
    // hours are shown instead — see salonHoursLabel.
  };
}

export function isBookingPassed(date, time) {
  if (!date) return false;
  const dateOnly = String(date).split('T')[0];
  const [year, month, day] = dateOnly.split('-').map(Number);
  const [hours, minutes] = String(time || '00:00').slice(0, 5).split(':').map(Number);
  const target = new Date(year, month - 1, day, hours || 0, minutes || 0, 0);
  return Date.now() >= target.getTime();
}

export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  return error?.data?.message || error?.message || fallback;
}

export function Spinner({ label = '', size = 22 }) {
  return <span className="spinner-wrap"><LoaderCircle className="spin" size={size} aria-hidden="true" />{label && <span>{label}</span>}</span>;
}

// The brand artwork used as a "no photo yet" placeholder is a transparent
// monogram. Filling a wide card frame with `object-fit: cover` cropped it, so a
// logo fallback is letterboxed on a branded gradient instead
// (`.image-fallback-tile`). Photo fallbacks still fill the frame.
function isLogoFallback(src, resolved, fallback) {
  if (src && resolved !== fallback) return false;
  return /(?:^|\/)(?:mynaai-[\w-]+\.png|naai-[\w-]+\.svg)$/i.test(String(resolved || '').split(/[?#]/)[0]);
}

// forwardRef so a caller can reach the underlying <img> — the ad carousel needs
// it to read `naturalWidth/Height` off an image that was already cached (whose
// onLoad therefore never fires).
export const ImageWithFallback = React.forwardRef(function ImageWithFallback({ src, fallback = '/assets/brand/mynaai-mark.png', alt = '', className = '', loading = 'lazy', decoding = 'async', ...props }, ref) {
  const [current, setCurrent] = useState(src ? getFileUrl(src) : fallback);
  useEffect(() => setCurrent(src ? getFileUrl(src) : fallback), [src, fallback]);
  const resolved = current || fallback;
  if (!resolved) return <span className={className} aria-hidden="true" />;
  return (
    <img
      ref={ref}
      src={resolved}
      alt={alt}
      className={cx(className, isLogoFallback(src, resolved, fallback) && 'image-fallback-tile')}
      loading={loading}
      decoding={decoding}
      onError={() => { if (fallback && current !== fallback) setCurrent(fallback); }}
      {...props}
    />
  );
});

// ── The page header ─────────────────────────────────────────────────────────
// A title, an optional eyebrow above it, and the page's controls on the right.
// There is no subtitle: the client asked for the line under every page title to
// go, everywhere. A page that needs to say who it is about says it in the
// eyebrow (a salon name, an order reference), and anything a person must read is
// body copy in the page itself — never a sentence that exists only to fill the
// space under an h1.
export function PageHeader({ title, onBack, action, eyebrow, compact = false }) {
  return (
    <header className={cx('page-header', compact && 'page-header-compact')}>
      <div className="page-header-leading">
        {onBack && <button className="icon-btn ghost" onClick={onBack} aria-label="Go back"><ArrowLeft size={19} /></button>}
        <div>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h1>{title}</h1>
        </div>
      </div>
      {action && <div className="page-header-action">{action}</div>}
    </header>
  );
}

export function IconButton({ label, children, className = '', ...props }) {
  return <button className={cx('icon-btn', className)} aria-label={label} title={label} {...props}>{children}</button>;
}

export function Button({ children, variant = 'primary', size = '', loading = false, className = '', ...props }) {
  return (
    <button className={cx('btn', `btn-${variant}`, size && `btn-${size}`, loading && 'is-loading', className)} disabled={loading || props.disabled} {...props}>
      {loading ? <Spinner size={17} /> : children}
    </button>
  );
}

export function StatusPill({ children, tone = 'neutral', dot = false }) {
  return <span className={cx('status-pill', `status-${tone}`)}>{dot && <i className="status-dot" />}{children}</span>;
}

export function EmptyState({ icon: Icon = ImageOff, title = 'Nothing here yet', message = '', action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon size={28} /></div>
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, size = '', closeOnOverlay = true, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = event => { if (event.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKeyDown);
    document.body.classList.add('modal-open');
    return () => { document.removeEventListener('keydown', onKeyDown); document.body.classList.remove('modal-open'); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={event => { if (closeOnOverlay && event.target === event.currentTarget) onClose?.(); }}>
      <section className={cx('modal-card', size && `modal-${size}`)} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header"><h2>{title}</h2><IconButton label="Close" className="ghost" onClick={onClose}><X size={19} /></IconButton></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </section>
    </div>
  );
}

// `required` renders the same red asterisk the mobile editor uses for the
// fields its validation enforces, so partners can see what must be filled in
// while every section stays collapsed.
export function Field({ label, hint, error, required = false, children, className = '' }) {
  return (
    <label className={cx('field', required && 'field-is-required', className)}>
      {label && (
        <span className="field-label">
          {label}
          {required && <em className="required-star" aria-hidden="true">*</em>}
          {required && <span className="sr-only"> (required)</span>}
        </span>
      )}
      {children}
      {hint && <small className="field-hint">{hint}</small>}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}

// ── Select ───────────────────────────────────────────────────────────────────
// A native <select> opens the DEVICE's own menu, and on some Androids that menu
// is a narrow popup that wraps every long option onto two lines — the client's
// screenshot of the state list read "Andhra / Pradesh" and "Chhattisg / arh".
// The width of that popup belongs to the platform, not to this stylesheet, so
// the menu is drawn here instead: the trigger on the theme's black, and one
// fixed-position panel whose width comes from the longest option and is clamped
// to the viewport. A state list then reads the same on every phone.
const SELECT_GUTTER = 12;

export function SelectField({ label, value, onChange, options = [], placeholder = 'Select', required = false, hint, error, className = '', ...props }) {
  const { 'aria-label': ariaLabel, disabled = false, autoFocus = false, ...nativeProps } = props;
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const [active, setActive] = useState(0);
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const currentValue = value === null || value === undefined ? '' : String(value);
  const current = options.find(option => String(option.value) === currentValue);
  const selectedIndex = options.findIndex(option => String(option.value) === currentValue);

  // Fixed positioning, measured from the trigger: an absolutely-positioned panel
  // inside a narrow grid column is exactly the squeeze this replaces.
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewport = window.innerWidth;
    const width = Math.min(Math.max(rect.width, 236), viewport - SELECT_GUTTER * 2);
    const left = Math.min(Math.max(SELECT_GUTTER, rect.left), viewport - width - SELECT_GUTTER);
    const wanted = Math.min(options.length * 44 + 12, 320);
    const below = window.innerHeight - rect.bottom - SELECT_GUTTER - 8;
    const above = rect.top - SELECT_GUTTER - 8;
    const flip = below < Math.min(wanted, 180) && above > below;
    setPos({
      left: Math.round(left),
      width: Math.round(width),
      maxHeight: Math.round(Math.max(132, Math.min(wanted, flip ? above : below))),
      ...(flip ? { bottom: Math.round(window.innerHeight - rect.top + 8) } : { top: Math.round(rect.bottom + 8) }),
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    place();
  }, [open, place]);

  // A menu is a popover: a tap outside, a resize or a page scroll closes it —
  // scrolling INSIDE the list must not, which is the one thing this filter is
  // for. Escape and Tab are handled on the trigger.
  useEffect(() => {
    if (!open) return undefined;
    const dismiss = event => {
      if (event?.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onPointerDown = event => {
      if (wrapRef.current?.contains(event.target)) return;
      dismiss(event);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open]);

  const choose = option => {
    onChange?.({ target: { value: option.value, name: nativeProps.name } });
    setOpen(false);
    triggerRef.current?.focus();
  };
  const openMenu = () => {
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  };
  const closeMenu = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const onKeyDown = event => {
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === 'Escape') { event.preventDefault(); closeMenu(); }
    else if (event.key === 'Tab') { setOpen(false); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(last, index + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
    else if (event.key === 'Home') { event.preventDefault(); setActive(0); }
    else if (event.key === 'End') { event.preventDefault(); setActive(last); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (options[active]) choose(options[active]); }
  };

  return (
    <Field label={label} required={required} hint={hint} error={error} className={className}>
      <span className={cx('select-wrap', open && 'is-open')} ref={wrapRef}>
        <button
          type="button"
          ref={triggerRef}
          className="select-trigger"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          aria-label={ariaLabel || undefined}
          aria-required={required || undefined}
          disabled={disabled}
          autoFocus={autoFocus}
          onClick={() => (open ? closeMenu() : openMenu())}
          onKeyDown={onKeyDown}
        >
          <span className={cx('select-value', !current && 'is-placeholder')}>{current ? current.label : placeholder}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        {/* The choice is still a real form value: a password manager, an
            autofill rule or a native <form> reads it exactly as before. */}
        <select className="select-native" value={currentValue} onChange={onChange} aria-required={required || undefined} tabIndex={-1} aria-hidden="true" {...nativeProps}>
          <option value="">{placeholder}</option>
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {open && pos && (
          <div className="select-menu" id={listId} role="listbox" aria-label={label || ariaLabel} ref={menuRef} style={pos}>
            {options.length
              ? options.map((option, index) => {
                const selected = String(option.value) === currentValue;
                return (
                  <button
                    key={option.value}
                    id={`${listId}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={cx('select-option', index === active && 'is-active', selected && 'is-selected')}
                    onPointerEnter={() => setActive(index)}
                    onClick={() => choose(option)}
                  >
                    <span>{option.label}</span>
                    {selected && <Check size={15} aria-hidden="true" />}
                  </button>
                );
              })
              : <p className="select-empty">No options</p>}
          </div>
        )}
      </span>
    </Field>
  );
}


export function Rating({ value = 0, reviews, light = false }) {
  return <span className={cx('rating', light && 'rating-light')}><Star size={14} fill="currentColor" /> <b>{Number(value || 0).toFixed(1)}</b>{reviews !== undefined && <small>({reviews})</small>}</span>;
}

export function LinkButton({ children, icon: Icon = ExternalLink, ...props }) {
  return <button className="text-link" {...props}>{children}<Icon size={14} /></button>;
}

export function DetailRow({ icon: Icon, label, value, action, tone = '' }) {
  return <div className={cx('detail-row', tone && `detail-${tone}`)}><span className="detail-icon"><Icon size={16} /></span><div><small>{label}</small><strong>{value}</strong></div>{action}</div>;
}

export function Toast({ toast, onClose }) {
  if (!toast) return null;
  const Icon = toast.type === 'error' ? CircleAlert : toast.type === 'success' ? CheckCircle2 : CircleDollarSign;
  return <div className={cx('toast', `toast-${toast.type || 'info'}`)} role="status"><Icon size={18} /><span>{toast.message}</span><button onClick={onClose} aria-label="Dismiss"><X size={15} /></button></div>;
}

export function SkeletonCard({ className = '' }) {
  return <div className={cx('skeleton-card', className)}><div className="skeleton skeleton-media" /><div className="skeleton-lines"><i className="skeleton" /><i className="skeleton short" /><i className="skeleton tiny" /></div></div>;
}

export function Toggle({ checked, onChange, label, disabled = false }) {
  return <label className={cx('toggle', disabled && 'disabled')}><input type="checkbox" checked={checked} onChange={event => onChange?.(event.target.checked)} disabled={disabled} /><span className="toggle-track"><i /></span>{label && <span>{label}</span>}</label>;
}

export function getBrowserLocation(options = {}) {
  const locate = requestOptions => new Promise(resolve => {
    if (!navigator.geolocation) return resolve({ value: null, code: 0 });
    navigator.geolocation.getCurrentPosition(
      position => resolve({ value: { latitude: position.coords.latitude, longitude: position.coords.longitude }, code: 0 }),
      error => resolve({ value: null, code: error?.code || 0 }),
      requestOptions,
    );
  });
  return locate({ enableHighAccuracy: false, timeout: 12000, maximumAge: 300000, ...options })
    .then(first => {
      if (first.value || first.code !== 3 || options.timeout) return first.value;
      // A cold Android/OEM fix often needs longer to wake the network provider.
      // Retry only a timeout, never a permission denial, so a blocked location
      // permission cannot trigger a second prompt or look like a new ask.
      return locate({ enableHighAccuracy: false, timeout: 25000, maximumAge: 600000, ...options }).then(next => next.value);
    });
}

export { Check, ChevronRight, Clock3, MapPin, RefreshCw, Star };
