import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Apple,
  ArrowRight,
  AlarmClock,
  Bell,
  BellRing,
  Banknote,
  Bookmark,
  BookmarkCheck,
  CalendarCheck2,
  CalendarDays,
  CalendarX2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock3,
  Compass,
  ExternalLink,
  Gem,
  Globe,
  Heart,
  HelpCircle,
  Info,
  LocateFixed,
  LogOut,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Play,
  Quote,
  Search,
  Scissors,
  Send,
  Share2,
  ShieldCheck,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Timer,
  UserRound,
  UsersRound,
  Wallet,
  X,
  Zap,
  Clock,
} from 'lucide-react';
import { api } from '../lib/api';
import { getErrorMessage as getApiError } from './Shared';
import { normalizeAdImages } from '../lib/ads';
import { describeOffset, toApiDate } from '../lib/bookingTime';
import { BOOKING_ACTION_WINDOW_MINUTES } from '../lib/bookingLeads';
import { closeNotification, getNotificationRoute, isActionableNotification } from '../lib/push';
import { armStoredReminders, cancelBookingReminder, remindersEnabled, scheduleBookingReminder, setRemindersEnabled } from '../lib/reminders';
import { stashPendingRoute } from '../lib/pendingRoute';
import { useSalonGender } from '../lib/salonGender';
import { salonPublicUrl, softNavigate } from '../lib/routes';
import { copyTextToClipboard } from '../lib/clipboard';

import { subscribeToLiveUpdates } from '../lib/socket';
import { LOGOUT_CONFIRM, useConfirm } from './ConfirmDialog';
import {
  Button,
  DetailRow,
  EmptyState,
  Field,
  GOLD,
  getBrowserLocation,
  formatDistanceInKm,
  getDistanceInKm,
  getErrorMessage,
  getInitials,
  normalizeDistanceInKm,
  getSalonStatus,
  salonHoursLabel,
  ImageWithFallback,
  Modal,
  normalizeSalon,
  PageHeader,
  Rating,
  SkeletonCard,
  Spinner,
  StatusPill,
  cx,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatTime,
  firstName,
  useIsAppSurface,
} from './Shared';
import { NotificationDiagnostics } from './NotificationDiagnostics';
import { CustomerBookingRequests } from './CustomerBookingRequests';
import { ASK_CHOICES, alertsPromptFallback, canAskForAlerts, promptsAvailable, readAskChoice, readPermission, rememberAskChoice, requestLocation, requestNotifications, watchPermission } from '../lib/permissions';
import { PermissionSheet } from './PermissionUI';
import { BuzzerTestCard } from './BuzzerTestCard';

const USER_FALLBACK_IMAGE = '/assets/brand/default-salon.jpg';
// On-brand placeholders for catalog items and specialists without an uploaded
// photo. The old defaults were stock pictures (an advert with a film roll, one
// specific barber's face repeated for every specialist), which looked like
// wrong data rather than "no photo yet". ImageWithFallback letterboxes these
// SVG tiles on a branded gradient (.image-fallback-tile).
const PRODUCT_PLACEHOLDER = '/assets/brand/product-placeholder.svg';
const PERSON_PLACEHOLDER = '/assets/brand/person-placeholder.svg';
// Salon cards without an uploaded photo show an on-brand scissors tile instead
// of the app logo — a list of identical logo tiles read as branding, not as a
// missing salon photo.
// The salon the customer sees when the salon has not uploaded a photo: the
// client's own interior shot, so an empty slot still looks like a salon instead
// of a grey box with a monogram.
const SALON_PLACEHOLDER = '/assets/brand/default-salon.jpg';

function getList(response, keys = []) {
  if (Array.isArray(response?.data)) return response.data;
  for (const key of keys) if (Array.isArray(response?.data?.[key])) return response.data[key];
  return [];
}

// The salon-list endpoints return 20 records per page (the same page size the
// mobile app works with) but the web only ever asked for page 1 — a city with
// more salons than that simply ended there. Every promise of "how much more is
// there" the API has ever been seen to send is read here: an explicit flag
// first, then page counts, then totals. When none of them are present the
// mobile app's own rule applies: a full page means there is probably another
// one (the caller still de-dupes by id, so a backend that ignores `page`
// cannot produce an endless list).
const SALON_PAGE_SIZE = 20;

function readSalonPagination(response, receivedCount, requestedPage) {
  const data = response?.data && !Array.isArray(response.data) ? response.data : {};
  const explicit = [data.hasMore, data.hasNextPage, data.has_more, data.isMore]
    .find(value => typeof value === 'boolean');
  const totalPages = Number(data.totalPages ?? data.totalPage ?? data.pages);
  const total = Number(data.totalCount ?? data.totalSalons ?? data.totalRecords ?? data.totalItems ?? data.total);
  const totalSalons = Number.isFinite(total) && total > 0 ? total : null;
  const totalPageCount = Number.isFinite(totalPages) && totalPages > 0 ? totalPages : null;
  let hasMore;
  if (typeof explicit === 'boolean') hasMore = explicit;
  else if (totalPageCount !== null) hasMore = requestedPage < totalPageCount;
  // With a known total, "more" means this page was full *and* the total is not
  // already covered by it — a five-salon town must not offer a Load more button.
  else if (totalSalons !== null) hasMore = receivedCount >= Math.min(SALON_PAGE_SIZE, totalSalons) && receivedCount < totalSalons;
  else hasMore = receivedCount >= SALON_PAGE_SIZE;
  return { hasMore, totalSalons, totalPages: totalPageCount };
}

// Saved salon first, then nearest-first. Stable, so the API's own ordering
// survives inside equal groups and appended pages keep their order.
function bySavedThenDistance(left, right) {
  if (left.isSaved !== right.isSaved) return left.isSaved ? -1 : 1;
  const leftDistance = Number.isFinite(left.distance) ? left.distance : Infinity;
  const rightDistance = Number.isFinite(right.distance) ? right.distance : Infinity;
  return leftDistance - rightDistance;
}

const BOOKING_ACTION_WINDOW_MS = 60 * 1000;

// When a notification was created, in ms. The list API is not consistent about
// the field name or the unit (ISO string vs. seconds vs. ms), so every shape it
// has ever sent is accepted here.
function notificationCreatedMs(item = {}) {
  const created = item.createdAt || item.created_at || item.timestamp || item.sentAt || item.createdAtTimestamp || item.updatedAt;
  let createdMs = created ? new Date(created).getTime() : 0;
  if (!Number.isFinite(createdMs) && /^\d+$/.test(String(created))) createdMs = Number(created);
  if (createdMs > 0 && createdMs < 1e12) createdMs *= 1000;
  return Number.isFinite(createdMs) && createdMs > 0 ? createdMs : 0;
}

function notificationBookingId(item = {}) {
  return item.bookingRequestId || item.bookingId || item.booking_request_id || item.data?.bookingRequestId || item.data?.bookingId || '';
}

function notificationType(item = {}) {
  return String(item.type || item.notificationType || item.notification_type || item.data?.type || '').toUpperCase();
}

// The salon's answer window for a booking request, as the list sees it:
// { state: 'open' | 'expired' | 'unknown', remainingMs }. 'unknown' is a
// notification with no usable timestamp — it is offered the actions, and the
// server has the final word.
export function bookingRequestWindow(item = {}, now = Date.now()) {
  const createdMs = notificationCreatedMs(item);
  if (!createdMs) return { state: 'unknown', remainingMs: 0, createdMs: 0 };
  const remainingMs = createdMs + BOOKING_ACTION_WINDOW_MS - now;
  return { state: remainingMs > 0 ? 'open' : 'expired', remainingMs: Math.max(0, remainingMs), createdMs };
}

function isFreshBookingRequest(item = {}) {
  // The server's notification list can contain old requests. Actions are only
  // offered for a live NEW booking, never for delay/update history.
  const window = bookingRequestWindow(item);
  return window.state === 'open' || window.state === 'unknown';
}

// What a booking request became once it has been answered. The server does not
// always echo the outcome on the notification row, so the words the API sends
// are read loosely; 'pending' means the request is still waiting.
function requestOutcome(details = {}) {
  const raw = String(details?.status || details?.bookingStatus || details?.requestStatus || details?.state || '').toLowerCase();
  if (!raw) return 'pending';
  if (/accept|confirm|approve|booked/.test(raw)) return 'accepted';
  if (/reject|declin|cancel/.test(raw)) return 'rejected';
  if (/expire|timeout|timed/.test(raw)) return 'expired';
  if (/delay/.test(raw)) return 'delayed';
  if (/complete|done/.test(raw)) return 'completed';
  return 'pending';
}

function getNotificationAction(item = {}, role = '') {
  const type = String(item.type || item.notificationType || item.notification_type || '').toUpperCase();
  const bookingRequestId = item.bookingRequestId || item.bookingId || item.booking_request_id || '';
  if (!type || !bookingRequestId || !isActionableNotification(type, role)) return null;
  if (String(role).toUpperCase() === 'SALON' && (type !== 'BOOKING_REQUEST' || !isFreshBookingRequest(item))) return null;
  const route = getNotificationRoute({ ...item, type, bookingRequestId }, role);
  if (!route?.name) return null;
  return {
    route,
    label: type === 'DELAY_TIME_PROPOSAL' ? 'Review delay' : type === 'DELAY_BOOKING' ? 'Open delay options' : 'Open booking request',
  };
}

function normalizeProduct(item = {}) {
  return {
    ...item,
    id: item.productId || item.id,
    name: item.productName || item.name || 'Unnamed product',
    price: item.price || 0,
    rating: Number(item.rating || 0),
    available: item.isAvailable ?? item.available ?? true,
    image: item.productImage || item.image || '',
    salonName: item.salon?.salonName || item.salonName || '',
  };
}

function getBookingStatus(item) {
  const passed = item?.bookingDate && new Date(`${String(item.bookingDate).split('T')[0]}T${String(item.bookingTime || '00:00').slice(0, 5)}:00`).getTime() < Date.now();
  const key = passed ? 'completed' : String(item?.status || 'pending').toLowerCase();
  return {
    key,
    // A pending booking is a request the salon has not answered yet. "Pending"
    // reads like a status the customer is supposed to chase; "Waiting for salon"
    // says what is actually happening and who the next move belongs to.
    label: key === 'confirmed' ? 'Confirmed' : key === 'completed' ? 'Completed' : key === 'cancelled' ? 'Cancelled' : 'Waiting for salon',
  };
}

function AdCarousel({ ads }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  // The frame follows the artwork's own shape instead of a guess. A fixed strip
  // cropped a third of every ad on a laptop; a guessed 3:2 box then letterboxed
  // the 16:9 ones.
  //
  // The ratio is measured PER SLIDE, not once for the whole carousel. Taking
  // the first image's shape and applying it to every ad meant any ad shaped
  // differently from the first was letterboxed — thick empty bands above and
  // below the artwork, which is what a tablet screenshot showed. Each slide now
  // sizes to its own image and the carousel takes the tallest, so no ad is
  // cropped and none floats in a half-empty box.
  const [ratios, setRatios] = useState({});
  const startX = useRef(0);
  const slides = Array.isArray(ads) ? ads.filter(item => typeof item === 'string' && item) : [];

  const measure = (key, image) => {
    const width = Number(image?.naturalWidth) || 0;
    const height = Number(image?.naturalHeight) || 0;
    if (!width || !height) return;
    const value = width / height;
    if (!Number.isFinite(value) || value <= 0) return;
    const clamped = Number(Math.min(2.4, Math.max(1.1, value)).toFixed(4));
    setRatios(current => (current[key] === clamped ? current : { ...current, [key]: clamped }));
  };
  // A cached image can finish loading before React attaches onLoad, in which
  // case the event never fires and the slide keeps the default ratio forever.
  // The ref callback reads `complete` to cover exactly that case.
  const slideRef = key => node => { if (node?.complete) measure(key, node); };
  const readRatio = key => event => measure(key, event?.currentTarget);
  // The frame is the tallest (smallest-ratio) ad, so switching slides never
  // makes the page jump.
  const values = Object.values(ratios);
  const ratio = values.length ? Math.min(...values) : 0;
  useEffect(() => {
    if (paused || slides.length < 2) return undefined;
    const timer = window.setInterval(() => setActive(index => (index + 1) % slides.length), 3000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);
  useEffect(() => { if (active >= slides.length) setActive(0); }, [active, slides.length]);
  if (!slides.length) return null;
  const go = offset => setActive(index => (index + offset + slides.length) % slides.length);
  return (
    <div className="ad-carousel-wrap" style={ratio ? { '--ad-ratio': ratio } : undefined}>
      <div
        className="ad-carousel"
        aria-label="Promotions"
        onPointerDown={event => { startX.current = event.clientX; setPaused(true); }}
        onPointerUp={event => {
          const delta = event.clientX - startX.current;
          if (delta > 40) go(-1);
          else if (delta < -40) go(1);
          setPaused(false);
        }}
        onPointerCancel={() => setPaused(false)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className="ad-track" style={{ transform: `translateX(-${active * 100}%)` }}>
          {slides.map((src, index) => (
            <div className="ad-slide" key={`${src}-${index}`}>
              {/* `contain` in a strip whose shape IS the artwork's — the FULL
                  picture, never cropped, on every device. The wrap is capped to
                  the width that ratio allows at the device's height budget and
                  centred (see the end of styles.css), so a laptop shows the
                  same complete creative a phone does, just larger. */}
              <span className="ad-backdrop" style={{ backgroundImage: `url("${src}")` }} aria-hidden="true" />
              <ImageWithFallback src={src} fallback="" alt="" className="ad-image" loading="eager" ref={slideRef(`${src}-${index}`)} onLoad={readRatio(`${src}-${index}`)} />
            </div>
          ))}
        </div>
      </div>
      {slides.length > 1 && (
        <div className="carousel-dots">
          {slides.map((src, index) => (
            <button key={`${src}-dot-${index}`} type="button" aria-label={`Show promotion ${index + 1}`} className={cx('carousel-dot', index === active && 'active')} onClick={() => setActive(index)} />
          ))}
        </div>
      )}
    </div>
  );
}

// Male / female as marks, not words.
//
// "Male" and "Female" are two wide words in a quarter-width control; the icons
// carry the same meaning in 16px and leave the search box the room it needs. The
// words are still inside each button for a screen reader (`.sr-only`), so the
// control reads "Male, toggle button, pressed" exactly as before — only the
// paint changed. Drawn here rather than imported because the icon set shipped by
// lucide has no Mars/Venus glyph.
function GenderMark({ gender }) {
  const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false' };
  return gender === 'male'
    ? <svg {...common}><circle cx="10" cy="14" r="5" /><path d="M13.5 10.5 20.5 3.5" /><path d="M15 3.5h5.5V9" /></svg>
    : <svg {...common}><circle cx="12" cy="9" r="5" /><path d="M12 14v7" /><path d="M9 18h6" /></svg>;
}

// Two faces, one control. In the search row it is the website's "SALONS FOR"
// switch — the symbol on each side. In the app's top bar it is the app's pill:
// the words Male and Female, the chosen one gold inside its own inset ring.
// `labelled` picks that second face without changing what the buttons say to a
// screen reader.
export function GenderToggle({ value, onChange, labelled = false, className }) {
  return <div className={cx('gender-toggle', labelled && 'is-labelled', className)} role="group" aria-label="Salon for male or female"><span className="gender-toggle-label">Salons for</span><button type="button" className={value === 'male' ? 'active' : ''} onClick={() => onChange('male')} aria-pressed={value === 'male'} aria-label="Male" title="Male">{labelled ? <span className="gender-toggle-text">Male</span> : <><GenderMark gender="male" /><span className="sr-only">Male</span></>}</button><button type="button" className={value === 'female' ? 'active' : ''} onClick={() => onChange('female')} aria-pressed={value === 'female'} aria-label="Female" title="Female">{labelled ? <span className="gender-toggle-text">Female</span> : <><GenderMark gender="female" /><span className="sr-only">Female</span></>}</button></div>;
}

// Every salon has its own route (`/salon/<id>`) which is what the share button
// copies/sends — a guest opening that link lands straight on that salon's page.
// The URL itself comes from lib/routes so the partner's "copy salon page link"
// in the salon account hands out byte-for-byte the same address. Native share
// sheet when available, clipboard copy otherwise.
export function salonShareUrl(salon) {
  return salonPublicUrl(salon);
}

async function shareSalon(salon, notify) {
  const url = salonShareUrl(salon);
  const name = salon.name || 'this salon';
  try {
    if (navigator.share) {
      await navigator.share({ title: `${name} on My Naai`, text: `Book ${name} on My Naai — join the queue without waiting at the shop.`, url });
      return;
    }
  } catch (shareError) {
    if (shareError?.name === 'AbortError') return; // user closed the share sheet
  }
  // Async clipboard first, the legacy textarea second (lib/clipboard); if even
  // that is refused, the link itself is the toast so the guest can copy it by
  // hand. No dialogs — those are banned app-wide.
  if (await copyTextToClipboard(url)) {
    notify?.('success', 'Salon link copied — share it anywhere.');
  } else {
    notify?.('info', url);
  }
}

// Open/closed is a reading of the clock, not a property of the salon record. A
// home page left open past closing time used to keep saying "Open now" until it
// was reloaded; one tick a minute (one re-render of the list, no requests) keeps
// every card honest, and flips a card the minute its break starts.
function useClock(intervalMs = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

function SalonCard({ salon, saved, now, priority = false, onSelect, onBook, onShare, onBookmark, userLocation }) {
  const calculatedDistance = userLocation ? getDistanceInKm(userLocation.latitude, userLocation.longitude, salon.latitude, salon.longitude) : null;
  const distance = calculatedDistance !== null ? calculatedDistance : normalizeDistanceInKm(salon.distance);
  const distanceLabel = distance === null ? '' : formatDistanceInKm(distance);
  const openMap = event => {
    event.stopPropagation();
    if (salon.latitude && salon.longitude) window.open(`https://www.google.com/maps/search/?api=1&query=${salon.latitude},${salon.longitude}`, '_blank', 'noopener,noreferrer');
  };
  // The card used to advertise a waiting time; it now shows when the salon is
  // open, which is a fact from the salon's own schedule — read fresh on every
  // render, so a weekly off saved as a day number and a lunch break are both
  // honoured (see getSalonStatus).
  const hoursLabel = salonHoursLabel(salon.businessHours);
  const status = getSalonStatus(salon.businessHours, salon.isOpen, now);
  const isOpen = status.isOpen;
  // The short form rides on the photo (see `.salon-type-badge`), so the salon's
  // type is on every card at every width — the phone card had to hide the
  // uppercase line above the name to keep its rows.
  const typeBadge = salon.genderType === 'MALE' ? 'MEN' : salon.genderType === 'FEMALE' ? 'WOMEN' : 'UNISEX';
  const statusLabel = isOpen ? 'Open now' : (status.reason === 'break' ? 'On break' : 'Closed');
  return (
    <article className="salon-card" onClick={() => onSelect(salon)}>
      <div className="salon-card-image-wrap">
        {/* The first cards in the list are above the fold: they load with the
            list instead of waiting for the lazy loader, which is what made the
            top of the page flash a column of empty photo frames. */}
        <ImageWithFallback src={salon.image} fallback={SALON_PLACEHOLDER} alt={salon.name} className="salon-card-image" loading={priority ? 'eager' : 'lazy'} />
        <span className="salon-type-badge">{typeBadge}</span>
        <button className={cx('bookmark-button', saved && 'saved')} onClick={event => { event.stopPropagation(); onBookmark(salon.id); }} aria-label={saved ? 'Remove bookmark' : 'Save salon'}>{saved ? <BookmarkCheck size={18} fill="currentColor" /> : <Bookmark size={18} />}</button>
      </div>
      <div className="salon-card-body">
        <div className="salon-card-heading"><div><span className="salon-type">{salon.genderType || 'UNISEX'} SALON</span><h3>{salon.name}</h3></div>{Number(salon.rating) > 0 && <span className="salon-card-rating"><Star size={12} fill="currentColor" aria-hidden="true" /> <span className="sr-only">Rated</span>{(Number(salon.rating) || 0).toFixed(1)}</span>}</div>
        {/* Open/closed and distance used to be two chips floating on the photo,
            where they covered the salon and disappeared on the phone layout.
            They are a metadata row under the name now: readable at every width,
            colour-coded (green open, red closed), and the distance keeps the
            gold pin that says "this is how far it is". */}
        <div className="salon-card-meta">
          <span className={cx('salon-status', isOpen ? 'open' : 'closed')}><i className="status-dot" aria-hidden="true" />{statusLabel}</span>
          {/* The distance, in km, and nothing else. A salon whose distance cannot
              be worked out (no location, or no pin on the salon) shows no second
              pill at all: an empty space is quieter than a chip that says the
              number is missing. */}
          {distanceLabel && <span className="salon-distance"><Navigation size={11} aria-hidden="true" /><span className="salon-distance-copy">{distanceLabel}</span></span>}
        </div>
        <button className="salon-address" onClick={openMap}><MapPin size={14} /> <span>{salon.address}</span></button>
        <div className="salon-card-footer">
          {hoursLabel && <span className="salon-hours-copy"><Clock3 size={16} /> {hoursLabel}</span>}
          <div className="salon-card-cta">
            <button className="card-share-button" aria-label={`Share ${salon.name}`} onClick={event => { event.stopPropagation(); onShare(salon); }}><Share2 size={15} /></button>
            <button className={cx('card-book-button', !isOpen && 'disabled')} disabled={!isOpen} onClick={event => { event.stopPropagation(); onBook(salon); }}>{isOpen ? 'Explore Salon' : (status.reason === 'break' ? 'On break' : 'Closed')}</button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HomeScreen({ session, navigate, notify }) {
  const [gender, setGender] = useSalonGender();
  const [search, setSearch] = useState('');
  const [salons, setSalons] = useState([]);
  const [ads, setAds] = useState([]);
  const [savedId, setSavedId] = useState(() => localStorage.getItem('mynaaiSavedSalonId') || null);
  const [location, setLocation] = useState(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationRequestNote, setLocationRequestNote] = useState('');
  // Booking alerts, asked from the page people actually land on. The home page
  // used to offer only the location ask, so a visitor who saw the location popup
  // had no way at all to trigger the notification one — "location shows,
  // notifications never does". This is a labelled row like every other ask in
  // the app: never a surprise popup, and "Not now" is remembered.
  const [alertsState, setAlertsState] = useState('checking');
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [alertsNote, setAlertsNote] = useState('');
  const [alertsInviteDismissed, setAlertsInviteDismissed] = useState(() => ['later', 'blocked', 'never'].includes(readAskChoice('notifications')));
  // A browser that has already denied location cannot show the native prompt
  // again. Keep the settings recovery sheet for that case; an embedded preview
  // that cannot prompt gets a small inline note instead of another popup.
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [locationSheetState, setLocationSheetState] = useState('denied');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [userName, setUserName] = useState(session?.user?.fullName || '');
  // Paging state. `page` is the page currently in the list, `hasMore` whether
  // another one exists, and the id set is the de-dupe guard that keeps a
  // backend which ignores `page` from looping the same 20 records.
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [totalSalons, setTotalSalons] = useState(null);
  const loadedIdsRef = useRef(new Set());
  const loadMoreSentinelRef = useRef(null);
  const requestId = useRef(0);
  const isGuest = !session?.userId;
  // The salon list is the page: every salon the API has is shown, and the next
  // page arrives while you scroll (see the sentinel below). The ref is what the
  // category tiles scroll to.
  const salonsRef = useRef(null);
  const revealSalons = () => { salonsRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); };

  // Ads are loaded once, independently of search/gender, matching NaaiDashboard.
  useEffect(() => {
    let cancelled = false;
    api.userAds()
      .then(response => { if (!cancelled) setAds(normalizeAdImages(response)); })
      .catch(() => { if (!cancelled) setAds([]); });
    return () => { cancelled = true; };
  }, []);

  // One page of one request. The payload contract is unchanged (page, search,
  // gender, optional coordinates) — only `page` is allowed to move now.
  const requestSalonPage = useCallback(async (pageNumber, currentLocation) => {
    const salonPayload = {
      page: pageNumber,
      searchString: search,
      genderType: gender,
      ...(currentLocation || {}),
    };
    // Guests get the token-free public list (same payload contract);
    // signed-in customers keep the personalized one (saved-flag etc.).
    const salonResult = await (session?.userId ? api.userSalonList(salonPayload) : api.userSalonListPublic(salonPayload));
    const decorated = getList(salonResult, ['salons', 'plans']).map(item => {
      const normalized = normalizeSalon(item);
      const distance = currentLocation
        ? getDistanceInKm(currentLocation.latitude, currentLocation.longitude, item.latitude, item.longitude)
        : null;
      return {
        ...normalized,
        // A server-side 0 is usually the missing-distance sentinel. Keep a
        // calculated zero (the salon really is within 50 m), but never carry
        // an unverified API zero to the card or nearest-first sort.
        distance: distance ?? normalizeDistanceInKm(item.distance),
        isSaved: item.isSaved ?? item.saved ?? item.isSavedSalon ?? false,
      };
    });
    // Match the mobile ordering: a saved salon remains prominent, then
    // listings with a known distance are nearest-first. When geolocation is
    // denied, the API response is intentionally retained as the fallback list.
    decorated.sort(bySavedThenDistance);
    return { decorated, pagination: readSalonPagination(salonResult, decorated.length, pageNumber) };
  }, [gender, search, session?.userId]);

  const loadData = useCallback(async (freshLocation = null) => {
    const id = ++requestId.current;
    setLoading(true);
    setLoadError('');

    // The mobile dashboard waits for the best available browser location before
    // building the salon-list body. That lets the API do its proximity work as
    // well as giving the UI a reliable distance to sort and display.
    //
    // The GPS prompt is only opened automatically when this visitor has already
    // granted location. If they have not, the list still loads (the API's own
    // ordering is the fallback) and the labelled "Use my location" button in the
    // notice below opens the browser prompt — never a prompt nobody asked for.
    //
    // `freshLocation` is passed by that button: the fix the user just granted
    // must be used immediately, without re-reading a permission the browser may
    // still be catching up on (which would silently reload the list unsorted).
    // It is validated rather than trusted, because the same function is also
    // wired straight to onClick handlers, which hand it a PointerEvent.
    const fix = Number.isFinite(Number(freshLocation?.latitude)) && Number.isFinite(Number(freshLocation?.longitude))
      ? { latitude: Number(freshLocation.latitude), longitude: Number(freshLocation.longitude) }
      : null;
    const permission = fix ? 'granted' : await readPermission('location');
    const currentLocation = fix || (permission === 'granted' ? await getBrowserLocation() : null);
    if (id !== requestId.current) return;
    setLocation(currentLocation);

    try {
      const { decorated, pagination } = await requestSalonPage(1, currentLocation);
      if (id !== requestId.current) return;

      loadedIdsRef.current = new Set(decorated.map(salon => salon.id));
      setSalons(decorated);
      setPage(1);
      setTotalSalons(pagination.totalSalons);
      // A full first page means there is more to fetch; the sentinel/button
      // below then walks the remaining pages as the visitor scrolls.
      setHasMore(pagination.hasMore);

      // Keep the single-bookmark state in step with the API, like the app's
      // savedSalonId (only one salon can be bookmarked at a time).
      const apiSavedId = decorated.find(salon => salon.isSaved)?.id;
      if (apiSavedId) {
        setSavedId(apiSavedId);
        localStorage.setItem('mynaaiSavedSalonId', String(apiSavedId));
      }

      // Profile loading should not turn a successful salon-list response into
      // an empty screen. Guests browse without a session — there is no profile
      // to greet, so the greeting stays generic below.
      if (session?.userId) {
        try {
          const profile = await api.userProfile({ userId: session.userId });
          if (id === requestId.current && profile?.status === 'SUCCESS') {
            setUserName(currentName => profile.data?.fullName || currentName);
          }
        } catch (profileError) {
          console.debug(getErrorMessage(profileError, 'Unable to refresh the customer greeting.'));
          // The discovery list remains useful if the optional greeting request fails.
        }
      }
    } catch (error) {
      if (id !== requestId.current) return;
      setLoadError(getErrorMessage(error, 'Could not reach the salon network.'));
      notify?.('error', 'Showing the latest available salon list.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [notify, requestSalonPage, session?.userId]);

  // "Load more": the next page of the very same endpoint the mobile app pages
  // through. Anything already on screen is dropped by id, so a backend that
  // ignores `page` ends the paging with an honest note instead of repeating
  // the same cards forever.
  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const id = requestId.current; // a new search bumps this and cancels us
    setLoadingMore(true);
    try {
      const { decorated, pagination } = await requestSalonPage(page + 1, location);
      if (id !== requestId.current) return;
      const fresh = decorated.filter(salon => !loadedIdsRef.current.has(salon.id));
      fresh.forEach(salon => loadedIdsRef.current.add(salon.id));
      if (fresh.length) setSalons(current => [...current, ...fresh]);
      setPage(page + 1);
      setTotalSalons(pagination.totalSalons ?? totalSalons);
      const knownTotal = pagination.totalSalons ?? totalSalons;
      setHasMore(Boolean(pagination.hasMore) && fresh.length > 0 && (knownTotal === null || loadedIdsRef.current.size < knownTotal));
      if (!fresh.length) notify?.('info', 'That is every salon we found near you.');
    } catch (error) {
      if (id !== requestId.current) return;
      notify?.('error', getErrorMessage(error, 'Could not load more salons.'));
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, location, notify, page, requestSalonPage, totalSalons]);

  useEffect(() => {
    const timer = window.setTimeout(loadData, search ? 350 : 0);
    return () => window.clearTimeout(timer);
  }, [loadData, search]);

  // Keep the alerts row honest: read the LIVE permission on arrival, the moment
  // the browser reports a change (the user flipping it in site settings), and
  // again when they come back to the tab.
  const refreshAlertsState = useCallback(async () => {
    const state = await readPermission('notifications');
    setAlertsState(state);
    return state;
  }, []);
  useEffect(() => { refreshAlertsState(); }, [refreshAlertsState]);
  useEffect(() => watchPermission('notifications', () => { refreshAlertsState(); }), [refreshAlertsState]);
  useEffect(() => {
    const recheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      refreshAlertsState();
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [refreshAlertsState]);

  // One labelled tap, and the browser's own prompt opens inside it (gesture-safe
  // — requestNotifications calls the API synchronously). When no popup can exist
  // here, the tap explains why instead of doing nothing.
  const enableAlerts = async () => {
    setAlertsBusy(true);
    setAlertsNote('');
    try {
      if (!canAskForAlerts()) {
        setAlertsNote(alertsPromptFallback());
        return;
      }
      const permission = await requestNotifications();
      if (permission === 'granted') {
        rememberAskChoice('notifications', ASK_CHOICES.allowed);
        setAlertsState('granted');
        notify?.('success', 'Booking alerts on — we will buzz you about bookings, delays and reminders.');
        return;
      }
      setAlertsState(permission === 'denied' ? 'denied' : permission === 'unsupported' ? 'unsupported' : 'default');
      setAlertsNote(alertsPromptFallback());
    } finally {
      setAlertsBusy(false);
    }
  };

  const dismissAlertsInvite = () => {
    rememberAskChoice('notifications', ASK_CHOICES.later);
    setAlertsInviteDismissed(true);
  };

  // Infinite scroll: the sentinel sits just under the grid, so the next page is
  // already arriving by the time a thumb reaches the bottom.
  //
  // The observer only reports CHANGES, which is why the answer is kept in state
  // and the request is made from an effect instead: a sentinel that was already
  // on screen while the first page was loading used to be ignored (the callback
  // fired once, `loadMore` was busy, and nothing retried) — the list looked
  // stuck until the reader scrolled away and back. With the flag in state the
  // page is fetched as soon as the screen is free, and again if the new page
  // still leaves the sentinel in view.
  const [sentinelVisible, setSentinelVisible] = useState(false);
  const now = useClock();
  useEffect(() => {
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => setSentinelVisible(entry.isIntersecting));
    }, { rootMargin: '600px 0px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading]);

  useEffect(() => {
    if (!sentinelVisible || !hasMore || loading || loadingMore) return;
    loadMore();
  }, [sentinelVisible, hasMore, loading, loadingMore, loadMore]);

  // Shown while alerts are off, and only when there is something honest to say:
  // never asked (the ask itself), or a state this row can explain. 'granted'
  // hides it for good, and "Not now" keeps it away.
  const alertsInviteVisible = !alertsInviteDismissed
    && ['default', 'denied', 'unsupported'].includes(alertsState)
    && (alertsState === 'default' || !canAskForAlerts());

  const visibleSalons = useMemo(() => {
    const query = search.trim().toLowerCase();
    return salons.filter(salon => !query || `${salon.name} ${salon.address} ${salon.location}`.toLowerCase().includes(query));
  }, [salons, search]);

  // The in-context location ask is made by one labelled tap. Call the native
  // API immediately from that tap; reading permission or frame policy first
  // spends the browser's user gesture and can suppress the prompt in Safari.
  const enableLocation = useCallback(async () => {
    setLocationBusy(true);
    setLocationRequestNote('');
    try {
      const result = await requestLocation();
      if (result.ok) {
        const fix = { latitude: result.latitude, longitude: result.longitude };
        setLocationRequestNote('');
        setLocation(fix);
        await loadData(fix);
        return;
      }
      if (result.state === 'denied') {
        // Keep the recovery route for a genuine site denial. An embedded
        // sandbox can refuse the API before a prompt exists; do not replace
        // that failed native prompt with an app sheet.
        if (!promptsAvailable('location')) {
          setLocationRequestNote('This preview cannot show the native location prompt. Try the live site.');
          return;
        }
        setLocationSheetState('denied');
        setLocationSheetOpen(true);
        return;
      }
      if (result.state === 'device-settings') {
        setLocationSheetState('device-settings');
        setLocationSheetOpen(true);
        return;
      }
      if (result.state === 'unsupported') {
        setLocationRequestNote('Location is not available in this browser.');
        return;
      }
      notify?.('info', 'We could not read your location this time. Salons are still listed — try again in a moment.');
    } finally {
      setLocationBusy(false);
    }
  }, [loadData, notify]);

  // Browsing is open to everyone; only booking intent and personal actions
  // (bookmark) require a login. The guest's exact page is stashed so auth
  // returns them straight back here after login/register.
  const openSalon = item => navigate('salon', { salonId: item.id, salon: item });

  const bookSalon = item => {
    if (isGuest) {
      stashPendingRoute(`/salon/${item.id}`);
      notify?.('info', 'Login to book this salon.');
      navigate('login');
      return;
    }
    openSalon(item);
  };

  const bookmark = async salonId => {
    if (isGuest) {
      stashPendingRoute('/');
      notify?.('info', 'Login to save a salon.');
      navigate('login');
      return;
    }
    // Mirror the mobile dashboard: only one salon can be bookmarked at a time.
    if (savedId && savedId !== salonId) {
      notify?.('info', 'Bookmark exists. Please remove the previously saved salon first.');
      return;
    }
    try {
      const response = await api.toggleSaveSalon({ salonId });
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Could not update saved salon.');
      const message = String(response?.message || '').toLowerCase();
      const next = message.includes('save') && !message.includes('unsave') ? salonId : null;
      setSavedId(next);
      if (next) localStorage.setItem('mynaaiSavedSalonId', String(next)); else localStorage.removeItem('mynaaiSavedSalonId');
      // Re-pin the saved salon to the top, like the app's post-toggle reload.
      setSalons(current => [...current].sort((left, right) => {
        if ((left.id === next) !== (right.id === next)) return left.id === next ? -1 : 1;
        const leftDistance = Number.isFinite(left.distance) ? left.distance : Infinity;
        const rightDistance = Number.isFinite(right.distance) ? right.distance : Infinity;
        return leftDistance - rightDistance;
      }));
      notify?.('success', next ? 'Salon saved.' : 'Salon removed from saved list.');
    } catch (error) { notify?.('error', getErrorMessage(error, 'Could not update saved salon.')); }
  };

  return (
    <div className="screen home-screen">
      {/* Section 1 — the discovery band. The same stacked order at every
          width: greeting, then the FULL-WIDTH ad banner (its height budget
          per device lives in the CSS), then the search + male/female filter
          row. */}
      <section className={cx('home-band', 'home-hero-band', ads.length > 0 && 'has-ads')} aria-label="Find a salon">
        <div className="home-topline"><div><span className="eyebrow">{isGuest ? 'SALON BOOKINGS, SIMPLIFIED' : 'NEARBY GROOMING'}</span><h1>{isGuest ? 'Find your salon' : `Hi ${firstName(userName)}`}</h1><p className="muted-line"><LocateFixed size={14} /> {location ? 'Using your current location' : isGuest ? 'Browse trusted salons around you — login only when you book' : 'Discover trusted specialists around you'}</p></div></div>
        {/* Phones only: the app's first screen starts with the search line, one
            promo card and four category tiles — no greeting block. The block
            above stays for the desktop/tablet reading of the page; the pieces
            below are hidden from 640px up. */}
        <div className="home-app-hero">
          <span className="home-app-hero-arc" aria-hidden="true" />
          <div className="home-app-hero-copy">
            <h2><span>Your Style.</span> <em>Your Choice.</em></h2>
            <p>Discover salons. Book appointments.<br />Shop beauty essentials.</p>
          </div>
          <button type="button" className="home-app-hero-cta" onClick={revealSalons}>Explore Now <ArrowRight size={15} /></button>
        </div>
        <AdCarousel ads={ads} />
        <div className="home-app-tiles" role="group" aria-label="Quick actions">
          {/* Four one-tap actions, not a tab bar. Nothing here holds a selected
              look: Salon Booking jumps to the list, Grooming / Beauty Care set
              the Male / Female filter (the filter itself says which one is on)
              and the shop tile opens the shop. All four keep the same face
              before and after they are used — the tap is the whole of it. */}
          <button type="button" onClick={revealSalons}><span className="home-app-tile-icon"><Scissors size={19} /></span><span className="home-app-tile-label">Salon Booking</span></button>
          <button type="button" onClick={() => { setGender('male'); revealSalons(); }}><span className="home-app-tile-icon"><Sparkles size={19} /></span><span className="home-app-tile-label">Grooming</span></button>
          <button type="button" onClick={() => { setGender('female'); revealSalons(); }}><span className="home-app-tile-icon"><Gem size={19} /></span><span className="home-app-tile-label">Beauty Care</span></button>
          <button type="button" onClick={() => navigate('shop')}><span className="home-app-tile-icon"><ShoppingBag size={19} /></span><span className="home-app-tile-label">MyNaai Shop</span></button>
        </div>
        <div className="home-search-row"><label className="search-field"><Search size={18} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Find salon, specialists…" aria-label="Search salons" />{search && <button onClick={() => setSearch('')} aria-label="Clear search"><X size={15} /></button>}</label><GenderToggle value={gender} onChange={setGender} /></div>
      </section>
      {/* Section 2 — the salon listings, on its own panel so the page reads as
          distinct website sections instead of one long app feed. */}
      <section className="home-band home-salons-band" aria-label="Salons near you" ref={salonsRef}>
        <div className="section-heading"><div><span className="eyebrow">CURATED FOR YOU</span><h2>Salons near you</h2></div></div>
        {/* Phone-only version of the heading above: the same words, nothing else.
            The running "15 places" / "20 of 25 places" counter is gone from both
            headings — it read as a number to decode before the list itself, and
            the list already shows what is there ("Load more salons" says when
            more exist). */}
        <div className="home-app-section-head">
          <h2>Salons near you</h2>
        </div>
        {loadError && <div className="inline-notice"><CircleAlert size={16} /> {loadError} <button onClick={() => loadData()}>Try again</button></div>}
        <div className="home-notices">
          {!loading && alertsInviteVisible && (
            <div className="inline-notice alerts-invite-notice">
              <BellRing size={16} />
              <span className="location-fallback-copy">
                <span>{alertsState === 'default'
                  ? 'Turn on booking alerts to hear about confirmations, delays and reminders — your browser will ask once.'
                  : 'Booking alerts are off. Turn them on so bookings, delays and reminders reach this phone.'}</span>
                {alertsNote && <small className="location-request-note" role="status">{alertsNote}</small>}
              </span>
              <button onClick={enableAlerts} disabled={alertsBusy}>{alertsBusy ? 'Asking…' : alertsState === 'default' ? 'Turn on' : 'How to allow'}</button>
              <button className="notice-dismiss" onClick={dismissAlertsInvite} aria-label="Not now">Not now</button>
            </div>
          )}
          {!loading && !location && <div className="inline-notice location-fallback-notice"><MapPin size={16} /> <span className="location-fallback-copy"><span>Location is off, so this list is not sorted by distance — optional, and browsing works without it.</span>{locationRequestNote && <small className="location-request-note" role="status">{locationRequestNote}</small>}</span><button onClick={enableLocation} disabled={locationBusy}>{locationBusy ? 'Checking…' : 'Use my location'}</button></div>}
        </div>
        {loading ? <div className="salon-grid">{[1, 2, 3, 4].map(item => <SkeletonCard key={item} />)}</div> : visibleSalons.length ? <>
          <div className="salon-grid">{visibleSalons.map((salon, index) => <SalonCard key={salon.id} salon={salon} saved={savedId === salon.id || salon.isSaved} now={now} priority={index < 4} onSelect={openSalon} onBook={bookSalon} onShare={item => shareSalon(item, notify)} onBookmark={bookmark} userLocation={location} />)}</div>
          {/* Paging footer: a full-width tap target on phones, an automatic
              next page on scroll (the sentinel above it), and an honest end
              line once every salon the API had has been shown. Nothing here
              counts what is on screen: the "15 shown" / "15 of 40 shown" line
              that used to sit under the button was removed on request, the same
              way the running count left the heading. */}
          {(hasMore || salons.length > SALON_PAGE_SIZE) && (
            <div className="salon-list-more">
              {hasMore
                ? <Button variant="secondary" loading={loadingMore} onClick={loadMore}>{loadingMore ? 'Loading salons' : 'Load more salons'}</Button>
                : <p className="salon-list-end">That&apos;s every salon we found near you.</p>}
            </div>
          )}
          {hasMore && <div className="salon-load-sentinel" ref={loadMoreSentinelRef} aria-hidden="true" />}
        </> : <EmptyState icon={Scissors} title="No salons found" message="Try another search or switch the salon type." />}
      </section>
      {/* The shop is part of the product, not a partner-only extra: a customer
          (or a visitor) meets it on the page they already land on. */}
      <section className="home-band home-shop-band" aria-label="Naai Shop">
        <div className="home-shop-copy">
          <span className="eyebrow">NAAI SHOP</span>
          <h2>Grooming products, delivered</h2>
          <p>Shampoo, beard oil, clippers — the same stock our partner salons use, sent to your door.</p>
        </div>
        <Button onClick={() => navigate('shop')}>Shop now <ChevronRight size={16} /></Button>
      </section>
      <div className="home-trust-row"><ShieldCheck size={16} /><span>Verified listings</span><i /><Clock3 size={16} /><span>Book in minutes</span><i /><Heart size={16} /><span>Made for your time</span></div>
      {/* Website chrome, website only. The multi-column footer is how the
          marketing site closes a page; inside the panel the Discovery tab ends
          at the salon list, and a second navigation block under a bottom bar is
          noise. The footer refuses the app surface itself (useIsAppSurface) —
          the rule is stated here as well, where the decision is made, so a
          signed-in customer never renders it even if the shell around them
          changes.
          The review wall is NOT on this page any more: the client asked for the
          reviews to leave the home page, which every visitor sees before signing
          in. The wall itself is unchanged and still closes the salon-partner
          page (/salon-partner), where a reader is already weighing the product. */}
      {isGuest && <SiteFooter />}
      <PermissionSheet
        open={locationSheetOpen}
        kind="location"
        state={locationSheetState}
        onClose={() => { setLocationSheetOpen(false); }}
        onGranted={async () => {
          setLocationSheetOpen(false);
          const current = await getBrowserLocation();
          if (current) {
            const fix = { latitude: current.latitude, longitude: current.longitude };
            setLocation(fix);
            await loadData(fix);
          }
        }}
      />
    </div>
  );
}

export function BookingsScreen({ session, notify, params }) {
  const confirm = useConfirm();
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState('');
  const [filter, setFilter] = useState('all');
  // 'bookings' | 'requests' — see the switch in the return below. A screen that
  // sends the customer here can ask for the request history by name
  // (`navigate('bookings', { tab: 'requests' })`), which is what "Request sent"
  // does: that is the side with the five-minute countdown on it.
  const [mode, setMode] = useState(params?.tab === 'requests' ? 'requests' : 'bookings');
  // A second "Watch the request" while this screen is already mounted (the
  // request page can link here twice) has to land on the same tab, not on the
  // one the customer last looked at.
  useEffect(() => { if (params?.tab === 'requests') setMode('requests'); }, [params?.tab]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.bookedSalonList({ userId: session.userId });
      const list = getList(response, ['bookings', 'salons']);
      setBookings(list);
      // The 30-minute reminder belongs to a booking the salon has ACCEPTED.
      // Arming it at request time promised a heads-up for a slot nobody had
      // agreed to yet, which is why a customer who had just sent a request was
      // being told "reminder set — 30 min before your visit" while the salon
      // still had to decide. A request that is still waiting arms nothing.
      if (remindersEnabled()) {
        list.forEach(item => {
          if (getBookingStatus(item).key !== 'confirmed') return;
          scheduleBookingReminder({
            bookingId: item.bookingId || item.id || '',
            bookingDate: item.bookingDate,
            bookingTime: item.bookingTime,
            salonName: item.salonName || 'Your salon',
          }).catch(() => {});
        });
      }
    } catch (error) { notify?.('error', getErrorMessage(error, 'Unable to load bookings.')); } finally { setLoading(false); }
  }, [notify, session.userId]);
  useEffect(() => { load(); }, [load]);

  // Live booking updates ride the shared portal socket (polling → WebSocket)
  // in the `user_<id>` room, exactly like the mobile app's ServicesScreen.
  useEffect(() => subscribeToLiveUpdates({ scope: 'user', id: session.userId, event: 'booking_status_updated', handler: () => load() }), [load, session.userId]);

  const filtered = bookings.filter(item => filter === 'all' || getBookingStatus(item).key === filter);
  const cancel = async bookingId => {
    // In-app sheet instead of window.confirm: inside an installed PWA the native
    // dialog is unstyled, says "website says", and on some Android builds never
    // appears at all (the call then returns false and the button looks broken).
    const confirmed = await confirm({
      title: 'Cancel this booking?',
      message: 'Your slot will be released to the salon. You can always book a new time.',
      confirmLabel: 'Cancel booking',
      cancelLabel: 'Keep it',
      tone: 'danger',
      icon: CalendarX2,
    });
    if (!confirmed) return;
    const previous = bookings;
    setBookings(items => items.filter(item => item.bookingId !== bookingId));
    setCancelling(bookingId);
    try {
      const response = await api.bookingRequestCancel(bookingId);
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Cancellation failed');
      cancelBookingReminder(bookingId);
      notify?.('success', 'Booking cancelled.');
    } catch (error) { setBookings(previous); notify?.('error', getErrorMessage(error, 'Could not cancel this booking.')); } finally { setCancelling(''); }
  };

  const waiting = bookings.filter(item => getBookingStatus(item).key === 'pending').length;
  // Bookings and requests live in the same tab because they answer the same
  // question — "what did I ask for, and what happened?" — but they are different
  // lists from different tables. `mode` switches between them; the request list
  // is read-only history (see CustomerBookingRequests.jsx).
  return <div className="screen bookings-screen"><PageHeader title="My bookings" action={<button className="refresh-text-button" onClick={load}><Zap size={15} /> Live updates</button>} /><div className="booking-mode-switch" role="tablist" aria-label="Bookings and requests"><button type="button" role="tab" aria-selected={mode === 'bookings'} className={mode === 'bookings' ? 'active' : ''} onClick={() => setMode('bookings')}>My bookings</button><button type="button" role="tab" aria-selected={mode === 'requests'} className={mode === 'requests' ? 'active' : ''} onClick={() => setMode('requests')}>Booking requests</button></div>{mode === 'requests' ? <CustomerBookingRequests session={session} notify={notify} /> : <>{!loading && waiting > 0 && <div className="booking-waiting-banner" role="status"><Clock3 size={16} /><span><strong>Waiting for the salon to accept.</strong> {waiting === 1 ? 'Your booking request has been sent' : `${waiting} booking requests have been sent`} — the salon will accept it or suggest another time, and you will get an alert either way.</span></div>}<div className="booking-tabs"><button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All <span>{bookings.length}</span></button><button className={filter === 'confirmed' ? 'active' : ''} onClick={() => setFilter('confirmed')}>Confirmed</button><button className={filter === 'pending' ? 'active' : ''} onClick={() => setFilter('pending')}>Pending</button><button className={filter === 'completed' ? 'active' : ''} onClick={() => setFilter('completed')}>Completed</button></div>{loading ? <div className="list-stack">{[1, 2, 3].map(item => <SkeletonCard key={item} className="booking-skeleton" />)}</div> : filtered.length ? <div className="booking-list">{filtered.map((item, index) => {
              const status = getBookingStatus(item);
              const canCancel = !['completed', 'cancelled'].includes(status.key);
              const when = new Date(item.bookingDate || Date.now());
              const month = when.toLocaleDateString('en-IN', { month: 'short' });
              const day = when.getDate();
              const weekday = when.toLocaleDateString('en-IN', { weekday: 'short' });
              return (
                <article className="booking-card" key={item.bookingId || item.id || index}>
                  <div className="booking-top">
                    <div className="booking-date" aria-hidden="true">
                      <span>{month}</span>
                      <strong>{day}</strong>
                      <small>{weekday}</small>
                    </div>
                    <div className="booking-ident">
                      <h3>{item.salonName || 'My Naai salon'}</h3>
                      <p>{item.salonCity || item.city || 'Nearby'}</p>
                    </div>
                    <StatusPill tone={status.key} dot>{status.label}</StatusPill>
                  </div>
                  <dl className="booking-facts">
                    <div className="booking-fact"><dt>Time</dt><dd>{formatTime(item.bookingTime)}</dd></div>
                    <div className="booking-fact"><dt>Specialist</dt><dd>{item.barberName || 'Any specialist'}</dd></div>
                    <div className="booking-fact"><dt>Service</dt><dd>{item.serviceName || item.services || 'Salon service'}</dd></div>
                  </dl>
                  {status.key === 'pending' && <p className="booking-waiting-note"><Clock3 size={13} /> Sent to the salon — waiting for their action. We will alert you when they respond.</p>}
                  {canCancel && <button className="cancel-booking" onClick={() => cancel(item.bookingId)} disabled={cancelling === item.bookingId}>{cancelling === item.bookingId ? <Spinner size={14} /> : <><X size={14} /> Cancel booking</>}</button>}
                </article>
              );
            })}
          </div> : <EmptyState icon={CalendarCheck2} title="No bookings yet" message="Your next good hair day is only a few taps away." />}</>}</div>;
}

export function ProductsScreen({ notify }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.userProductList({ page: 1, searchString: search });
      setProducts(getList(response, ['products']).map(normalizeProduct));
    } catch (error) { setProducts([]); notify?.('error', getErrorMessage(error, 'Unable to load products.')); } finally { setLoading(false); }
  }, [notify, search]);
  useEffect(() => { const timer = window.setTimeout(load, search ? 320 : 0); return () => window.clearTimeout(timer); }, [load, search]);
  const filtered = products.filter(product => `${product.name} ${product.salonName}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="screen products-screen"><PageHeader title="Products" action={<span className="catalog-label"><ShoppingBag size={15} /> Salon picks</span>} /><label className="search-field product-search"><Search size={17} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search products" aria-label="Search products" /></label>{loading ? <div className="product-grid">{[1, 2, 3, 4].map(item => <SkeletonCard key={item} />)}</div> : filtered.length ? <div className="product-grid">{filtered.map(product => <article className="product-card" key={product.id}><div className="product-image-wrap"><ImageWithFallback src={product.image} fallback={PRODUCT_PLACEHOLDER} alt={product.name} className="product-image" /><span className={cx('stock-label', product.available ? 'in-stock' : 'out-stock')}>{product.available ? 'Available' : 'Out of stock'}</span></div><div className="product-copy"><span className="product-salon">{product.salonName || 'My Naai partner'}</span><h3>{product.name}</h3><div className="product-price-row"><strong>{formatCurrency(product.price)}</strong><Rating value={product.rating} /></div></div></article>)}</div> : <EmptyState icon={ShoppingBag} title="No products found" message="Try a different product name." />}</div>;
}

export function AccountScreen({ session, navigate, onLogout, notify, onSessionUpdate }) {
  const confirm = useConfirm();
  const [profile, setProfile] = useState(session.user || {});
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState(session.user?.fullName || '');
  const [saving, setSaving] = useState(false);
  const onSessionUpdateRef = useRef(onSessionUpdate);
  onSessionUpdateRef.current = onSessionUpdate;

  // Same content as the app Account screen: name, phone, edit, About / FAQ /
  // Terms / help, then logout. Never replace the page with a spinner — session
  // already has the logged-in user, and refreshing profile must not loop.
  const load = useCallback(async () => {
    if (!session.userId) return;
    try {
      const response = await api.userProfile({ userId: session.userId });
      if (response?.status === 'SUCCESS' && response.data) {
        setProfile(current => ({ ...current, ...response.data }));
        onSessionUpdateRef.current?.(response.data);
      }
    } catch (error) {
      notify?.('error', getErrorMessage(error, 'Unable to load your profile.'));
    }
  }, [notify, session.userId]);
  useEffect(() => { load(); }, [load]);

  const save = async event => {
    event.preventDefault();
    if (!name.trim()) return notify?.('error', 'Name cannot be empty.');
    setSaving(true);
    try {
      const response = await api.updateProfile({ userId: session.userId, fullName: name.trim() });
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Update failed');
      const next = { ...profile, fullName: name.trim() };
      setProfile(next);
      onSessionUpdateRef.current?.(next);
      setEditOpen(false);
      notify?.('success', 'Profile updated successfully.');
    } catch (error) {
      notify?.('error', getErrorMessage(error, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  const menus = [
    // The shop is one tap from the account too: a customer who has bought
    // before should not have to hunt for their order.
    { label: 'Naai Shop', caption: 'Grooming products delivered to your door', icon: ShoppingBag, route: 'shop' },
    { label: 'My shop orders', caption: 'Track a delivery or cancel before dispatch', icon: Package, route: 'shopOrders' },
    { label: 'About', caption: 'Why we built a better way to book', icon: Info, route: 'about' },
    { label: 'FAQ', caption: 'Quick answers about bookings', icon: HelpCircle, route: 'faq' },
    { label: 'Terms & Conditions', caption: 'The important fine print', icon: ShieldCheck, route: 'terms' },
    { label: 'Want Help ? Call on : 8380017393', caption: 'Talk to My Naai support', icon: Phone, action: () => window.open('tel:8380017393') },
  ];

  // Booking reminders ride the same single notification permission as push
  // (one funnel, nothing extra to grant). Turning the toggle on while the
  // browser is still neutral is the permission-plea moment.
  const [remindersOn, setRemindersOn] = useState(() => remindersEnabled());
  const toggleReminders = async () => {
    const next = !remindersOn;
    if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      // The tap is the gesture, so the browser popup opens here (gesture-safe).
      try { await requestNotifications(); } catch { /* prompt may be blocked */ }
    }
    if (next) {
      // The live permission decides, not the page-load snapshot: somebody who
      // allowed alerts in browser settings a minute ago must not be told off.
      const state = await readPermission('notifications');
      if (state !== 'granted') {
        notify?.('info', state === 'denied'
          ? 'Reminders need notifications. Allow them for this site in your browser settings, then switch this on again.'
          : 'Reminders need notification permission — allow it in the browser prompt.');
        return;
      }
    }
    setRemindersEnabled(next);
    setRemindersOn(next);
    if (next) armStoredReminders();
    notify?.('success', next ? 'Booking reminders on — 30 min before every confirmed visit.' : 'Booking reminders off.');
  };

  return (
    <div className="screen account-screen">
      {/* The tab is "Profile" in the app, so the screen title says the same. */}
      <PageHeader title="Profile" />
      <section className="profile-card customer-profile-card">
        <div className="profile-copy">
          <h2>{profile.fullName || session.user?.fullName || 'User'}</h2>
          <p><Phone size={14} /> {profile.phoneNumber || session.user?.phoneNumber || ''}</p>
        </div>
        <button className="edit-profile-button" type="button" onClick={() => { setName(profile.fullName || session.user?.fullName || ''); setEditOpen(true); }}>
          Edit Profile
        </button>
      </section>
      <div className="account-card">
        <div className="account-menu-row reminder-toggle-row">
          <span className="account-menu-icon"><AlarmClock size={18} /></span>
          <span><strong>Booking reminders</strong><small>Get reminded 30 minutes before a confirmed slot</small></span>
          <button
            type="button"
            className={cx('switch-toggle', remindersOn && 'on')}
            role="switch"
            aria-checked={remindersOn}
            aria-label="Toggle booking reminders"
            onClick={toggleReminders}
          ><span /></button>
        </div>
        {menus.map(item => (
          <button className="account-menu-row" key={item.label} type="button" onClick={item.action || (() => navigate(item.route))}>
            <span className="account-menu-icon"><item.icon size={18} /></span>
            <span><strong>{item.label}</strong><small>{item.caption}</small></span>
            <ChevronRight size={17} />
          </button>
        ))}
      </div>
      <button
        className="logout-button customer-logout"
        type="button"
        onClick={async () => { if (await confirm(LOGOUT_CONFIRM)) onLogout(); }}
      >
        <LogOut size={16} /> Logout
      </button>
      <NotificationDiagnostics />
      {/* Cancel / Save live in the sheet's FOOTER, not at the end of the
          scrolling body: on a phone the body's last line sat exactly where the
          fixed bottom nav is, so the two buttons were drawn behind it. The
          footer is pinned to the sheet and the nav stands down while a sheet is
          open (`body.modal-open .mobile-nav`); the submit button reaches the
          form by id. */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile"
        footer={(
          <div className="modal-form-actions">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit" form="customer-profile-form" loading={saving}>Save</Button>
          </div>
        )}
      >
        <form id="customer-profile-form" className="modal-form" onSubmit={save}>
          <Field label="Name"><input value={name} onChange={event => setName(event.target.value)} placeholder="Name" autoFocus /></Field>
          <Field label="Mobile Number" hint="Your mobile number is used for OTP login."><input value={profile.phoneNumber || session.user?.phoneNumber || ''} disabled /></Field>
        </form>
      </Modal>
    </div>
  );
}

// Weekday helpers for the salon business-hours block. The partner editor
// stores the weekly off as a day index string ("0" = Sunday … "6" = Saturday)
// while older records may carry the day name itself — render either as a day
// name so the public page never shows a bare number.
const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function holidayDayName(day) {
  if (day === null || day === undefined || day === '') return '';
  const numeric = Number(day);
  if (Number.isFinite(numeric) && numeric >= 0 && numeric <= 6) return WEEK_DAYS[Math.trunc(numeric)];
  const label = String(day).trim();
  const named = WEEK_DAYS.find(name => name.toLowerCase() === label.toLowerCase());
  return named || label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
}

export function SalonDetailScreen({ session, params, navigate, notify }) {
  const [salon, setSalon] = useState(params?.salon || null);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(0);
  const [imageOpen, setImageOpen] = useState(false);
  const load = useCallback(async () => {
    // The freshest read also refreshes the booking cache, so stepping on to
    // services/schedule uses this record rather than a stale copy.
    try { const response = await api.salonByIdInfo({ salonId: params?.salonId }); if (response?.status === 'SUCCESS') { cacheSalon(response.data); setSalon(response.data); } else throw new Error(response?.message || 'Salon not found'); } catch (error) { notify?.('error', getErrorMessage(error, 'Unable to load salon details.')); } finally { setLoading(false); }
  }, [notify, params?.salonId]);
  useEffect(() => { load(); }, [load]);
  // The salon card the user tapped is handed over in route params, so the
  // detail page can paint instantly and swap in the fresher payload when it
  // lands. A full-page spinner here hid content that was already on screen.
  if (loading && !salon) return <div className="screen detail-screen"><PageHeader title="Salon details" onBack={() => navigate(-1)} /><div className="detail-loading"><Spinner label="Loading salon…" /></div></div>;
  if (!salon) return <div className="screen"><EmptyState title="Salon unavailable" message="This salon may have moved or closed." action={<Button onClick={() => navigate('home')}>Back to salons</Button>} /></div>;
  const normalized = normalizeSalon(salon);
  const details = { ...salon, ...normalized };
  const images = details.images?.length ? details.images : [details.image];
  const status = getSalonStatus(details.businessHours, details.isOpen);
  const isGuest = !session?.userId;
  // A deep-linked guest's route id is the one id that is always known — the
  // fetched salon payload may arrive later (or lack the field entirely).
  const salonRouteId = details.id || params?.salonId;
  // Booking intent is where the login requirement kicks in — the guest keeps
  // their exact salon page via the pending-route stash, and auth resumes it.
  const continueToBooking = () => {
    if (isGuest) {
      stashPendingRoute(`/salon/${salonRouteId}`);
      notify?.('info', 'Login is required to book this salon.');
      navigate('login');
      return;
    }
    navigate('services', { salon: details, salonId: salonRouteId });
  };
  // Every public detail the API knows about the salon, normalised once so the
  // sections below stay declarative.
  const services = details.services || [];
  const barbers = details.barbers || [];
  const schedules = (Array.isArray(details.businessHours) ? details.businessHours : [details.businessHours])
    .filter(entry => entry && (entry.openingTime || entry.closingTime));
  const primaryHours = schedules[0] || {};
  const holidayDays = [...new Set(schedules.flatMap(entry => (entry.holidayDays || []).map(holidayDayName)).filter(Boolean))];
  const openDays = WEEK_DAYS.filter(day => !holidayDays.includes(day));
  const fullAddress = [details.addressLine1 || details.address, details.addressLine2, details.city || details.location, details.state, details.pincode]
    .map(value => String(value || '').trim()).filter(Boolean).join(', ');
  const infoRows = [
    details.phoneNumber && { icon: Phone, label: 'Call the salon', value: `+91 ${details.phoneNumber}`, href: `tel:${details.phoneNumber}` },
    fullAddress && { icon: MapPin, label: 'Address', value: fullAddress, href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`, external: true },
    { icon: Store, label: 'Salon type', value: `${details.genderType || 'UNISEX'} salon` },
    details.ownerName && { icon: UserRound, label: 'Managed by', value: details.ownerName },
    details.email && { icon: Mail, label: 'Email', value: details.email, href: `mailto:${details.email}` },
  ].filter(Boolean);
  return (
    <div className="screen detail-screen" aria-busy={loading || undefined}>
      <PageHeader
        title={details.name}
        eyebrow={details.genderType ? `${details.genderType} salon` : undefined}
        onBack={() => navigate(-1)}
        action={<div className="detail-header-actions"><button className="icon-btn ghost" onClick={() => shareSalon(details, notify)} aria-label="Share salon"><Share2 size={18} /></button>{details.phoneNumber && <button className="icon-btn ghost" onClick={() => window.open(`tel:${details.phoneNumber}`)} aria-label="Call salon"><Phone size={18} /></button>}</div>}
      />
      <div className="detail-hero">
        <div className="detail-gallery">
          <ImageWithFallback src={images[active]} fallback={USER_FALLBACK_IMAGE} alt={details.name} className="detail-main-image" onClick={() => setImageOpen(true)} />
          <button className="gallery-expand" onClick={() => setImageOpen(true)} aria-label="Open image"><ExternalLink size={16} /></button>
          {images.length > 1 && <div className="gallery-thumbs">{images.map((image, index) => <button key={`${image}-${index}`} className={index === active ? 'active' : ''} onClick={() => setActive(index)}><ImageWithFallback src={image} fallback={USER_FALLBACK_IMAGE} alt="" /></button>)}</div>}
        </div>
        <div className="detail-overview">
          {/* The name is not repeated here: the page header above already carries the
            salon's name and its type, and two identical 20/600 lines a photo
            apart read as a mistake — the header is the title, this card starts
            with the facts (open now, hours, address). */}
          <div className="detail-status-line">
            <StatusPill tone={status.isOpen ? 'open' : 'closed'} dot>{status.text}</StatusPill>
            {primaryHours.openingTime && <span><Clock3 size={14} /> {formatTime(primaryHours.openingTime)} – {formatTime(primaryHours.closingTime)}</span>}
          </div>
          <button className="detail-location" onClick={() => window.open(fullAddress ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}` : `https://www.google.com/maps/search/?api=1&query=${details.latitude},${details.longitude}`, '_blank', 'noopener,noreferrer')}><MapPin size={17} /><span>{fullAddress || 'Address unavailable'}</span><ExternalLink size={14} /></button>
          {/* No "Current wait" tile. A waiting time is a claim about the chairs
              inside, and the salon takes walk-ins: an offline customer who sits
              down while the page is open makes any minute count wrong. The
              customer is told when to arrive by the salon's own confirmation
              instead of by a number this screen invented. */}
          <div className="detail-stat-grid">
            <div><Scissors size={17} /><span><small>Services</small><strong>{services.length || '—'} to choose</strong></span></div>
            <div><UsersRound size={17} /><span><small>Specialists</small><strong>{barbers.length || '—'}</strong></span></div>
          </div>
          <div className="arrival-note"><Zap size={16} /><span><strong>Before you arrive</strong> Come 10 minutes before your slot and follow the latest appointment status.</span></div>
          {/* No second "Book salon" button here. The page already ends in the
              floating booking bar (the `.sticky-continue` below the details),
              and a button under this note sat a screen and a half away from the
              one that actually books — the client removed it: "remove Book
              Salon button below Before you arrive … we need a Floating Book
              Salon button". */}
        </div>
      </div>

      {/* All public details of the salon. */}
      <section className="detail-section">
        <div className="section-heading compact"><div><span className="eyebrow">ABOUT THE SALON</span><h2>Salon details</h2></div></div>
        <div className="detail-info-card">
          {infoRows.map(row => (
            <a key={row.label} className="detail-info-row" href={row.href} target={row.external ? '_blank' : undefined} rel={row.external ? 'noopener,noreferrer' : undefined}>
              <span className="detail-info-icon"><row.icon size={16} /></span>
              <span className="detail-info-copy"><small>{row.label}</small><strong>{row.value}</strong></span>
              {row.href && <ChevronRight size={16} className="detail-info-chev" />}
            </a>
          ))}
        </div>
      </section>

      {/* Every service the salon lists — never just a preview. */}
      <section className="detail-section">
        <div className="section-heading compact"><div><span className="eyebrow">SERVICES & PRICES</span><h2>All services</h2></div><span className="result-count">{services.length} services</span></div>
        {services.length ? (
          <div className="detail-service-list">
            {services.map(service => {
              const serviceKey = service.serviceId || service.id || service.serviceName || service.name;
              const duration = Number(service.durationMinutes || service.duration || 0);
              return (
                <div className="detail-service-row" key={serviceKey}>
                  <span className="service-select-icon"><Scissors size={16} /></span>
                  <span className="detail-service-copy"><strong>{service.serviceName || service.name}</strong><small>{[duration ? `${duration} min` : '', service.description || ''].filter(Boolean).join(' · ') || 'Salon service'}</small></span>
                  <b>{formatCurrency(service.price)}</b>
                </div>
              );
            })}
          </div>
        ) : <p className="detail-empty-note">This salon has not listed its services yet — call the salon for the latest prices and offerings.</p>}
      </section>

      {/* Business hours and the days the salon works, when the owner set them. */}
      <section className="detail-section">
        <div className="section-heading compact"><div><span className="eyebrow">TIMINGS</span><h2>Business hours & days</h2></div><StatusPill tone={status.isOpen ? 'open' : 'closed'} dot>{status.text}</StatusPill></div>
        {schedules.length ? (
          <div className="detail-hours-card">
            {schedules.map((entry, index) => (
              <div className="detail-hours-row" key={entry.businessHourId || entry.id || index}>
                <span className="detail-info-icon"><Clock3 size={16} /></span>
                <span className="detail-info-copy"><small>{schedules.length > 1 ? `Schedule ${index + 1}` : 'Working hours'}</small><strong>{formatTime(entry.openingTime)} – {formatTime(entry.closingTime)}</strong></span>
              </div>
            ))}
            {(primaryHours.breakStartTime || primaryHours.breakEndTime) && (
              <div className="detail-hours-row"><span className="detail-info-icon"><AlarmClock size={16} /></span><span className="detail-info-copy"><small>Break time</small><strong>{formatTime(primaryHours.breakStartTime)} – {formatTime(primaryHours.breakEndTime)}</strong></span></div>
            )}
            <div className="detail-days-block">
              <small>{holidayDays.length ? 'Open days' : 'Open all days of the week'}</small>
              <div className="detail-days-row">
                {openDays.map(day => <span key={day} className="day-chip">{day}</span>)}
                {holidayDays.map(day => <span key={day} className="day-chip off">{day} — weekly off</span>)}
              </div>
            </div>
          </div>
        ) : <p className="detail-empty-note">The salon has not shared its timings yet — call the salon before you visit.</p>}
      </section>

      {/* The team — the barbers a customer can pick during booking. */}
      <section className="detail-section">
        <div className="section-heading compact"><div><span className="eyebrow">THE TEAM</span><h2>Barbers & specialists</h2></div><span className="result-count">{barbers.length} specialists</span></div>
        {barbers.length ? (
          <div className="detail-barber-grid">
            {barbers.map(barber => {
              const barberKey = barber.barberId || barber.id || barber.fullName || barber.name;
              return (
                <div className="detail-barber-card" key={barberKey}>
                  <ImageWithFallback src={barber.profileImageUrl || barber.image} fallback={PERSON_PLACEHOLDER} alt={barber.fullName || barber.name} className="detail-barber-image" />
                  <strong>{barber.fullName || barber.name}</strong>
                  <span className={barber.isAvailable ? 'available' : 'unavailable'}><i />{barber.isAvailable ? 'Available' : 'Away'}</span>
                  <small><Star size={12} fill="currentColor" /> {barber.ratingAverage || barber.rating || '0.0'}</small>
                </div>
              );
            })}
          </div>
        ) : <p className="detail-empty-note">No specialists added yet — any available barber will take care of you.</p>}
      </section>

      {/* Website only — the same rule as the Discovery tab. */}
      {isGuest && <SiteFooter />}
      {/* The one booking action on this page, and it floats: the bar is
          `position: sticky` on the floor of the screen, so it rides above the
          gallery, the services and the team while the page scrolls. The pill
          sits at the RIGHT end of the row, beside the copy. */}
      <div className="sticky-continue detail-book-bar">
        <div><span>Ready when you are?</span><small>{isGuest ? 'Login is required to book this salon' : 'Pick services, a specialist and a time slot'}</small></div>
        <Button onClick={continueToBooking}>{isGuest ? 'Login to book' : 'Book salon'} <ArrowRight size={17} /></Button>
      </div>
      <Modal open={imageOpen} onClose={() => setImageOpen(false)} title={details.name} size="image"><ImageWithFallback src={images[active]} fallback={USER_FALLBACK_IMAGE} alt={details.name} className="modal-full-image" /></Modal>
    </div>
  );
}

// The salon being booked, kept in memory between the booking steps.
//
// The screens used to receive the whole salon record as an in-memory route param
// and nothing else, so a browser Back re-parsed the URL with no salon at all:
// "I go back from the schedule to change a service and the services are gone".
// They now take the id from the URL (see routeToPath) and fall back to this cache
// — populated the moment the salon is opened — so stepping back paints instantly,
// while a reload or a shared link still loads the record from the API.
const bookingSalonCache = new Map();
// What was picked on the services screen, by salon. Stepping back from the
// schedule to change one service should show the others still ticked rather than
// an empty menu the customer has to rebuild. In-memory, and cleared the moment
// the request is sent.
const bookingSelectionCache = new Map();

function cacheSalon(salon) {
  const id = salon?.salonId || salon?.id;
  if (id) bookingSalonCache.set(String(id), salon);
  return salon;
}

/**
 * The salon a booking step needs, from the record handed over in-session, the
 * cache, or the API — in that order. `loading` is true only while the third
 * option is in flight.
 */
function useBookingSalon(params) {
  const paramSalon = params?.salon || null;
  const salonId = params?.salonId || paramSalon?.salonId || paramSalon?.id || '';
  const [salon, setSalon] = useState(() => paramSalon || (salonId ? bookingSalonCache.get(String(salonId)) || null : null));
  const [loading, setLoading] = useState(() => !paramSalon && Boolean(salonId) && !bookingSalonCache.has(String(salonId)));

  useEffect(() => {
    if (paramSalon) { setSalon(cacheSalon(paramSalon)); setLoading(false); return undefined; }
    if (!salonId) { setSalon(null); setLoading(false); return undefined; }
    const cached = bookingSalonCache.get(String(salonId));
    if (cached) { setSalon(cached); setLoading(false); return undefined; }
    let alive = true;
    setLoading(true);
    api.salonByIdInfo({ salonId })
      .then(response => {
        if (!alive) return;
        setSalon(response?.status === 'SUCCESS' && response.data ? cacheSalon(response.data) : null);
      })
      .catch(() => { if (alive) setSalon(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [paramSalon, salonId]);

  return { salon, loading, salonId };
}

export function ServicesScreen({ params, navigate, notify }) {
  const { salon: loadedSalon, loading, salonId } = useBookingSalon(params);
  const salon = loadedSalon || {};
  const services = salon.services || [];
  const [selected, setSelected] = useState([]);
  // Coming back from the schedule: re-tick what was chosen last time.
  useEffect(() => {
    const id = salonId || params?.salonId;
    if (!id) return;
    const picks = bookingSelectionCache.get(String(id));
    if (picks?.length) setSelected(picks);
  }, [salonId, params?.salonId, loadedSalon]);
  const toggle = item => setSelected(current => current.some(value => (value.serviceId || value.id) === (item.serviceId || item.id)) ? current.filter(value => (value.serviceId || value.id) !== (item.serviceId || item.id)) : [...current, item]);
  const total = selected.reduce((sum, item) => sum + Number(item.price || 0), 0);
  // "We have a lot of services — let the customer search." The list is filtered
  // in place, and every word of the query has to appear somewhere in the
  // service (name, description or category), so "spa" finds "Hair spa" and
  // "hair spa" finds "Hair Spa (Loreal/Matrix)". Ticks live in `selected`, not
  // in the filtered list, so a service that scrolls out of the search stays
  // chosen.
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const searchedServices = useMemo(() => {
    const tokens = needle.split(/\s+/).filter(Boolean);
    if (!tokens.length) return services;
    return services.filter(item => {
      const haystack = [item.serviceName, item.name, item.description, item.category, item.serviceCategory]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return tokens.every(token => haystack.includes(token));
    });
  }, [services, needle]);
  // A reload, a Back or a shared link has the salon's id and nothing else: load
  // it instead of rendering an empty "no services listed" page.
  if (loading) return <div className="screen services-screen"><PageHeader title="Select services" eyebrow={salon.salonName || salon.name} onBack={() => navigate(-1)} /><div className="detail-loading"><Spinner label="Loading services…" /></div></div>;
  if (!loadedSalon) return <div className="screen services-screen"><PageHeader title="Select services" onBack={() => navigate(-1)} /><EmptyState icon={Scissors} title="Services unavailable" message="We could not load this salon's services. Please open the salon again." action={<Button onClick={() => navigate('home')}>Back to salons</Button>} /></div>;
  return <div className="screen services-screen"><PageHeader title="Select services" eyebrow={salon.salonName || salon.name} onBack={() => navigate(-1)} /><div className="selection-summary"><span><Scissors size={17} /> Pick one or more</span><strong>{selected.length ? `${selected.length} selected · ${formatCurrency(total)}` : 'Nothing selected yet'}</strong></div>{services.length > 0 && <label className="search-field service-search"><Search size={17} aria-hidden="true" /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search services" aria-label="Search services" enterKeyHint="search" autoComplete="off" spellCheck={false} />{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear service search"><X size={15} /></button>}</label>}{needle && <p className="service-search-meta" role="status" aria-live="polite"><span><strong>{searchedServices.length}</strong> of {services.length} services</span>{searchedServices.length === 0 && <button type="button" onClick={() => setQuery('')}>Clear search</button>}</p>}{services.length ? (searchedServices.length ? <div className="select-service-grid">{searchedServices.map(item => { const itemId = item.serviceId || item.id; const active = selected.some(value => (value.serviceId || value.id) === itemId); return <button key={itemId} className={cx('select-service-card', active && 'active')} onClick={() => toggle(item)}><span className="service-select-icon">{active ? <Check size={17} /> : <Scissors size={17} />}</span><span className="service-card-copy"><strong>{item.serviceName || item.name}</strong><small>{item.durationMinutes || item.duration || 30} min · {item.description || 'Professional salon service'}</small></span><b>{formatCurrency(item.price)}</b></button>; })}</div> : <EmptyState icon={Search} title="No service matches" message={`Nothing for “${query.trim()}”. Try another word, or clear the search to see all ${services.length} services.`} action={<Button variant="secondary" onClick={() => setQuery('')}>Clear search</Button>} />) : <EmptyState icon={Scissors} title="No services listed" message="Please check back with this salon." />}{selected.length > 0 && <div className="sticky-continue"><div><span>{selected.length} service{selected.length > 1 ? 's' : ''}</span><small>Next, choose a barber and time</small></div><Button onClick={() => { const id = salonId || salon.salonId || salon.id; bookingSelectionCache.set(String(id), selected); navigate('schedule', { salon: cacheSalon(salon), salonId: id, selectedServices: selected }); }}>Choose a time <ArrowRight size={17} /></Button></div>}</div>;
}

function getServiceDurationMinutes(service = {}) {
  const value = service.durationMinutes ?? service.duration;
  const duration = Number.parseFloat(String(value));
  return Number.isFinite(duration) && duration > 0 ? duration : 30;
}

function createTimeSlots(open = '09:00', close = '21:00') {
  const [openHour, openMinute] = String(open).slice(0, 5).split(':').map(Number);
  const [closeHour, closeMinute] = String(close).slice(0, 5).split(':').map(Number);
  let start = openHour * 60 + openMinute;
  let end = closeHour * 60 + closeMinute;
  if (end <= start) end += 24 * 60;
  const slots = [];
  for (let minutes = start; minutes < end; minutes += 10) {
    const normal = minutes % (24 * 60);
    const hour = Math.floor(normal / 60);
    const minute = normal % 60;
    slots.push({ value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, label: formatTime(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`) });
  }
  return slots;
}

export function ScheduleScreen({ params, navigate, notify }) {
  // Same rule as the services list: the record in-session, else the cache, else
  // the API by the id in the URL — so Back-then-Forward, a reload and a shared
  // link all show the salon instead of an empty schedule.
  const { salon: loadedSalon, loading: salonLoading, salonId } = useBookingSalon(params);
  const salon = loadedSalon || {};
  // The chosen services come from the in-session hand-over, or — after a reload —
  // from the ids in the URL, resolved against the salon's own menu so names and
  // prices are the salon's, not a stale copy.
  const services = useMemo(() => {
    if (Array.isArray(params?.selectedServices) && params.selectedServices.length) return params.selectedServices;
    const ids = Array.isArray(params?.serviceIds) ? params.serviceIds : [];
    if (!ids.length) return [];
    return (salon.services || []).filter(item => ids.includes(String(item.serviceId || item.id)));
  }, [params?.selectedServices, params?.serviceIds, salon.services]);
  // What the visit is expected to cost: the sum of the chosen services. It is
  // the amount the checkout quotes for "Pay at Salon" and the amount the
  // confirmation repeats — always the estimate, since the salon sets the
  // final bill (Terms §4).
  const total = services.reduce((sum, item) => sum + Number(item.price || 0), 0);
  const [dayOffset, setDayOffset] = useState(0);
  const [barber, setBarber] = useState(null);
  const [time, setTime] = useState('');
  const [loading, setLoading] = useState(false);
  // How the customer intends to pay. "Pay at Salon" is the only method the
  // booking flow offers — My Naai takes no booking payment (Terms §4) — so it
  // is preselected and the request never asks for card, UPI or bank details.
  // It is a real control, not a label, so the day an online option exists this
  // is where it goes, and the checkout already reads like a payment step.
  const [paymentMode, setPaymentMode] = useState('payAtSalon');
  // The checkout: everything the customer chose, on one card, BEFORE the
  // request leaves. Until this existed the sticky bar went from "Confirm
  // booking" straight to the API call — the salon, the services, the slot and
  // the amount were only ever shown across four sections the customer had to
  // remember scrolling past. The request is sent from inside this card, so the
  // last thing read before it leaves is what is actually being asked for.
  const [reviewOpen, setReviewOpen] = useState(false);
  const schedule = {
    openingTime: '09:00:00',
    closingTime: '21:00:00',
    holidayDays: [],
    ...((Array.isArray(salon.businessHours) ? salon.businessHours[0] : salon.businessHours) || {}),
  };
  const date = new Date(Date.now() + dayOffset * 86400000);
  // The LOCAL calendar day, never `toISOString()`.
  //
  // `toISOString()` renders the instant in UTC, and India is UTC+5:30, so every
  // request sent between 00:00 and 05:29 local carried YESTERDAY's date: pick
  // "Today" at 1:11 AM and the payload said bookingDate 2026-12-03 while the
  // date tab and the checkout both read 4 December. The backend then refused it
  // as a back-dated request ("Booking allowed only for 3 days"), and the
  // customer could not book at all in the small hours. `toApiDate` formats the
  // same wall-clock date the customer picked.
  const bookingDate = toApiDate(date);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long' });
  const holiday = (schedule.holidayDays || []).some(day => String(day).toLowerCase() === weekday.toLowerCase());
  const slots = useMemo(() => createTimeSlots(schedule.openingTime, schedule.closingTime), [schedule.openingTime, schedule.closingTime]);
  const booked = useMemo(() => {
    const day = (salon.bookedSlots || []).find(item => String(item.date || item.bookingDate || '').slice(0, 10) === bookingDate);
    const asMinutes = value => {
      const [hour, minute] = String(value || '').slice(0, 5).split(':').map(Number);
      return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null;
    };
    return (day?.slots || []).map(item => [asMinutes(item.start || item.startTime), asMinutes(item.end || item.endTime)])
      .filter(([start, end]) => start !== null && end !== null && end > start);
  }, [bookingDate, salon.bookedSlots]);
  const serviceDuration = Math.max(10, services.reduce((total, item) => total + getServiceDurationMinutes(item), 0));
  const toMinutes = value => { const [hour, minute] = String(value).slice(0, 5).split(':').map(Number); return hour * 60 + minute; };
  const isPast = useCallback(value => dayOffset === 0 && (() => { const [h, m] = value.split(':').map(Number); const now = new Date(); return h * 60 + m <= now.getHours() * 60 + now.getMinutes(); })(), [dayOffset]);
  const isBooked = useCallback(value => { const current = toMinutes(value); return booked.some(([start, end]) => current >= start && current < end); }, [booked]);
  const availableSlots = useMemo(() => {
    const opening = toMinutes(schedule.openingTime);
    const closing = toMinutes(schedule.closingTime);
    const closingAbsolute = closing <= opening ? closing + 1440 : closing;
    return slots.filter(slot => {
      if (isPast(slot.value)) return false;
      const rawStart = toMinutes(slot.value);
      const start = closing <= opening && rawStart < opening ? rawStart + 1440 : rawStart;
      const end = start + serviceDuration;
      if (end > closingAbsolute || isBooked(slot.value)) return false;
      return !booked.some(([bookedStart, bookedEnd]) => {
        const normalizedStart = closing <= opening && bookedStart < opening ? bookedStart + 1440 : bookedStart;
        const normalizedEnd = closing <= opening && bookedEnd < opening ? bookedEnd + 1440 : bookedEnd;
        return normalizedStart < end && normalizedEnd > start;
      });
    });
  }, [booked, isBooked, isPast, schedule.closingTime, schedule.openingTime, serviceDuration, slots]);
  useEffect(() => { setTime(availableSlots[0]?.value || ''); }, [availableSlots]);
  // Step 1 — the bar opens the checkout, it does not send anything.
  const openReview = () => {
    if (!time) return notify?.('error', holiday ? `This salon is closed on ${weekday}.` : 'Please choose an available time.');
    if (!services.length) return notify?.('error', 'Please select at least one service.');
    setReviewOpen(true);
  };
  // Step 2 — the checkout's own button. This is the only place a booking
  // request is created now, and it cannot run while the review is closed.
  const submitRequest = async () => {
    if (!time) return notify?.('error', holiday ? `This salon is closed on ${weekday}.` : 'Please choose an available time.');
    if (!services.length) return notify?.('error', 'Please select at least one service.');
    setLoading(true);
    try {
      const response = await api.createBookingRequest({ salonId: salon.salonId || salon.id || salonId, barberId: barber?.barberId || barber?.id || '', bookingDate, bookingTime: time, services: services.map(item => item.serviceId || item.id) });
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Booking failed');
      const salonName = salon.salonName || salon.name || 'the salon';
      // A booking *request* is not a booking yet: the salon has to accept it, so
      // this is the moment to say exactly that — not to promise a 30-minute
      // reminder for a slot nobody has agreed to yet. The reminder is armed once
      // the salon confirms (see BookingsScreen), through the same single
      // notification permission push already uses.
      notify?.('success', `Booking request sent to ${salonName}.`);
      setReviewOpen(false);
      bookingSelectionCache.delete(String(salonId || salon.salonId || salon.id));
      // "Booking request dalte hi tab direct request pe jana chahiye": the
      // request lands the customer on My bookings → Booking requests, where the
      // salon's answer and its countdown live. There is no confirmation page in
      // between to tap through, and `replace` keeps Back out of a schedule
      // screen whose request has already left.
      navigate('bookings', { tab: 'requests' }, { replace: true });
    } catch (error) { notify?.('error', getErrorMessage(error, 'Could not send booking request.')); } finally { setLoading(false); }
  };
  if (salonLoading) return <div className="screen schedule-screen"><PageHeader title="Schedule appointment" onBack={() => navigate(-1)} /><div className="detail-loading"><Spinner label="Loading the salon…" /></div></div>;
  if (!loadedSalon) return <div className="screen schedule-screen"><PageHeader title="Schedule appointment" onBack={() => navigate(-1)} /><EmptyState icon={Scissors} title="Salon unavailable" message="We could not load this salon. Please open it again from the list." action={<Button onClick={() => navigate('home')}>Back to salons</Button>} /></div>;
  // ══ The checkout is a SCREEN ═══════════════════════════════════════════════
  // "Review your booking — make same as mobile app screen, placement and all."
  // It used to be a dialog over the schedule; in the app it is a screen of its
  // own, so `Review & confirm` now swaps the schedule for it. The header's back
  // arrow returns and changes nothing; the amount and the only button that sends
  // the request are pinned to the foot of the screen, exactly like the schedule
  // bar the customer just left. The schedule screen itself is untouched behind
  // it — the barber, the day and the slot are all still set when it comes back.
  if (reviewOpen) {
    return (
      <div className="screen schedule-screen booking-review-screen">
        <PageHeader
          title="Review your booking"
          eyebrow={salon.salonName || salon.name}
          onBack={() => { if (!loading) setReviewOpen(false); }}
        />

        <div className="booking-review">
          {/* Who — the salon the slot is being held at. */}
          <div className="booking-review-salon">
            <span className="booking-review-mark" aria-hidden="true"><Store size={18} /></span>
            <div>
              <small>Salon</small>
              <strong>{salon.salonName || salon.name || 'The salon'}</strong>
              {(salon.address || salon.city) && (
                <span className="booking-review-place"><MapPin size={12} aria-hidden="true" /> {[salon.address, salon.city].filter(Boolean).join(', ')}</span>
              )}
            </div>
          </div>

          {/* What — one row per service, priced as the salon prices it. */}
          <section className="schedule-section" aria-label="Services">
            <div className="section-label"><Scissors size={17} /><span>Services</span></div>
            <ul className="booking-review-services">
              {services.map((item, index) => (
                <li key={item.serviceId || item.id || `${item.name || 'service'}-${index}`}>
                  <span>{item.serviceName || item.name || 'Service'}</span>
                  <strong>{formatCurrency(Number(item.price || 0))}</strong>
                </li>
              ))}
            </ul>
          </section>

          {/* When — the app's icon rows, one fact per line, instead of the old
              two-column grid of 11px labels. */}
          <section className="schedule-section" aria-label="Date and time">
            <div className="section-label"><CalendarDays size={17} /><span>Date &amp; time</span></div>
            <ul className="booking-review-rows">
              <li><CalendarDays size={16} aria-hidden="true" /><span>Date</span><strong>{formatDate(bookingDate)}</strong></li>
              <li><Clock3 size={16} aria-hidden="true" /><span>Time</span><strong>{formatTime(time)}</strong></li>
              <li><AlarmClock size={16} aria-hidden="true" /><span>Duration</span><strong>About {serviceDuration} min</strong></li>
              <li><UserRound size={16} aria-hidden="true" /><span>Barber</span><strong>{barber ? (barber.fullName || barber.name) : 'Any available barber'}</strong></li>
            </ul>
          </section>

          {/* How much — the loud line, then the quiet note that says when it is
              paid. The note used to be a gold-bordered box that pulled the eye
              away from the button doing the work. */}
          <p className="booking-review-total">
            <span>Estimated total</span>
            <strong>{formatCurrency(total)}</strong>
          </p>
          <div className="booking-review-pay" role="note">
            <Banknote size={17} aria-hidden="true" />
            <div>
              <strong>Pay at Salon after Service</strong>
              <p>
                Pay {formatCurrency(total)} at the salon after your service — cash, UPI or card,
                whichever the salon accepts. Nothing is charged now.
              </p>
            </div>
          </div>

          <p className="booking-review-fineprint">
            <ShieldCheck size={13} aria-hidden="true" />
            The salon reviews the request and confirms the slot. You can cancel or reschedule from
            My bookings.
          </p>
        </div>

        {/* The one action. Same bar as the schedule screen: the figure on the
            left, the pill sized to its own words on the right. */}
        <div className="schedule-total booking-review-bar">
          <div>
            <span>Estimated total</span>
            <strong>{formatCurrency(total)}</strong>
            <em className="schedule-total-pay"><Banknote size={11} aria-hidden="true" /> Pay at salon</em>
          </div>
          <Button loading={loading} onClick={submitRequest} disabled={loading}>
            {loading ? 'Sending request' : 'Send request'} <Send size={16} />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="screen schedule-screen">
      <PageHeader title="Schedule appointment" eyebrow={salon.salonName || salon.name} onBack={() => navigate(-1)} />

      <section className="schedule-section">
        <div className="section-label">
          <UserRound size={17} />
          <span>Choose a barber <small>Optional</small></span>
        </div>
        <div className="barber-scroll">
          {(salon.barbers || []).map(item => {
            const id = item.barberId || item.id;
            const active = (barber?.barberId || barber?.id) === id;
            return (
              <button key={id} className={cx('barber-card', active && 'active')} onClick={() => setBarber(active ? null : item)}>
                <ImageWithFallback src={item.profileImageUrl || item.image} fallback={PERSON_PLACEHOLDER} alt={item.fullName || item.name} className="barber-image" />
                <strong>{item.fullName || item.name}</strong>
                <span className={item.isAvailable ? 'available' : 'unavailable'}><i />{item.isAvailable ? 'Available' : 'Away'}</span>
                <small><Star size={12} fill="currentColor" /> {item.ratingAverage || item.rating || '0.0'}</small>
              </button>
            );
          })}
          {!(salon.barbers || []).length && <p className="muted-line">Any available barber will take care of you.</p>}
        </div>
      </section>

      <section className="schedule-section">
        <div className="section-label"><CalendarDays size={17} /><span>Choose a date</span></div>
        <div className="date-choice-row">
          {[0, 1, 2].map(offset => {
            const optionDate = new Date(Date.now() + offset * 86400000);
            return (
              <button key={offset} className={cx('date-choice', dayOffset === offset && 'active')} onClick={() => setDayOffset(offset)}>
                <small>{offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : 'Day after'}</small>
                <strong>{optionDate.getDate()}</strong>
                <span>{optionDate.toLocaleDateString('en-IN', { month: 'short' })}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="schedule-section">
        <div className="section-label">
          <Clock3 size={17} />
          <span>Choose a time <small>{holiday ? `Closed on ${weekday}` : 'Available 10 minute slots'}</small></span>
        </div>
        {holiday
          ? <div className="holiday-note"><CircleAlert size={18} /><span>Salon is closed on {weekday}. Choose another day.</span></div>
          : availableSlots.length
            ? <div className="time-grid">{availableSlots.map(slot => <button key={slot.value} className={cx('time-slot', time === slot.value && 'active')} onClick={() => setTime(slot.value)}>{slot.label}</button>)}</div>
            : <div className="holiday-note availability-empty"><CircleAlert size={18} /><span>No available time slots for {weekday}. Please choose another day.</span></div>}
      </section>

      {/* How the customer pays — the last decision of the booking, stated before
          the confirm button so the amount is never a surprise at the counter.
          One method, preselected: My Naai takes no payment for a booking, so
          the app never asks for a card, a UPI id or a bank detail. */}
      <section className="schedule-section" aria-labelledby="schedule-payment-label">
        <div className="section-label" id="schedule-payment-label"><Wallet size={17} /><span>Payment</span></div>
        <div className="schedule-pay-options" role="radiogroup" aria-label="Payment method">
          <label className={cx('schedule-pay-option', paymentMode === 'payAtSalon' && 'active')}>
            <input
              type="radio"
              name="schedule-payment"
              value="payAtSalon"
              checked={paymentMode === 'payAtSalon'}
              onChange={() => setPaymentMode('payAtSalon')}
            />
            <Banknote size={19} className="schedule-pay-icon" aria-hidden="true" />
            <span className="schedule-pay-copy">
              <strong>Pay at Salon</strong>
              <small>
                Pay {formatCurrency(total)} at the salon after your service — cash, UPI or card,
                whichever the salon accepts. Nothing is charged now.
              </small>
            </span>
            <span className="schedule-pay-tick" aria-hidden="true"><Check size={18} /></span>
          </label>
        </div>
        <p className="schedule-pay-note">
          <ShieldCheck size={13} aria-hidden="true" />
          My Naai never asks for card, UPI or bank details for a booking — you pay at the salon counter.
        </p>
      </section>

      <div className="schedule-total">
        <div>
          <span>Estimated total</span>
          <strong>{formatCurrency(total)}</strong>
          <em className="schedule-total-pay"><Banknote size={11} aria-hidden="true" /> Pay at salon</em>
        </div>
        <Button onClick={openReview}>Review &amp; confirm <Check size={17} /></Button>
      </div>

    </div>
  );
}

export function NotificationsScreen({ session, notify, navigate }) {
  const isSalon = session.role === 'SALON';
  const role = isSalon ? 'SALON' : 'USER';
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionLoading, setActionLoading] = useState('');
  const [delayModal, setDelayModal] = useState(null);
  // Outcomes the salon produced from this screen, keyed by booking request id.
  // The list API is not always quick to reflect an answer, so the card shows
  // the result it just got straight away instead of a loader or stale buttons.
  const [outcomes, setOutcomes] = useState({});
  // Server-side status for booking requests whose answer window has closed, keyed
  // by id — "time has gone" should still say what happened to the request.
  const [statuses, setStatuses] = useState({});
  const [now, setNow] = useState(Date.now());

  // The countdown on booking-request cards ticks while this screen is open. It
  // runs to the server's own deadline (five minutes), never to a number printed
  // here.
  useEffect(() => {
    if (!isSalon) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [isSalon]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true);
    setLoadError('');
    try {
      const response = isSalon
        ? await api.salonNotificationList({ salonId: session.userId, page: 1 })
        : await api.userNotificationListUser({ userId: session.userId, page: 1 });
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Unable to load notifications.');
      setItems(getList(response, ['notifications', 'notificationList', 'list', 'items', 'results']));
    } catch (error) {
      const message = getErrorMessage(error, 'Unable to load notifications.');
      setLoadError(message);
      if (!quiet) notify?.('error', message);
    } finally { setLoading(false); }
  }, [isSalon, notify, session.userId]);

  useEffect(() => { load(); }, [load]);

  // A new request while this screen is open: the push (foreground or relayed by
  // the worker) is the cue to refresh, so the card with its countdown appears
  // without the salon pulling to refresh.
  useEffect(() => {
    if (!isSalon) return undefined;
    const onMessage = event => {
      const type = String(event?.data?.type || '');
      if (type === 'MYNAAI_PLAY_BUZZER' || type === 'MYNAAI_PUSH_DELIVERY' || type === 'MYNAAI_NOTIFICATIONS_CHANGED') load({ quiet: true });
    };
    // The page's own foreground handler (App.jsx) announces every delivered
    // push on the window; that is always a reason to refresh.
    const onPageDelivery = () => load({ quiet: true });
    try { navigator.serviceWorker?.addEventListener('message', onMessage); } catch { /* no service worker */ }
    let channel = null;
    try { channel = new BroadcastChannel('mynaai-notifications'); channel.addEventListener('message', onMessage); } catch { /* unsupported */ }
    window.addEventListener('mynaai:notification', onPageDelivery);
    return () => {
      try { navigator.serviceWorker?.removeEventListener('message', onMessage); } catch { /* ignore */ }
      try { channel?.close(); } catch { /* ignore */ }
      window.removeEventListener('mynaai:notification', onPageDelivery);
    };
  }, [isSalon, load]);

  // For the salon, the request window is the truth on every card: a request
  // whose minute has passed loses its buttons and says what happened to it.
  // The server answer is fetched once per expired request.
  const statusRequests = useRef(new Set());
  useEffect(() => {
    if (!isSalon || loading) return undefined;
    const pending = items
      .filter(item => notificationType(item) === 'BOOKING_REQUEST' && notificationBookingId(item) && bookingRequestWindow(item, now).state === 'expired')
      .map(notificationBookingId)
      .filter((id, index, list) => list.indexOf(id) === index && !statusRequests.current.has(id) && !outcomes[id]);
    if (!pending.length) return undefined;
    pending.forEach(id => {
      statusRequests.current.add(id);
      api.getBookingRequestById(id)
        .then(response => setStatuses(current => ({ ...current, [id]: requestOutcome(response?.data) })))
        .catch(() => setStatuses(current => ({ ...current, [id]: 'unknown' })));
    });
    return undefined;
    // `now` is deliberately part of this: cards cross the deadline while the
    // screen is open, and the tick is what notices.
  }, [isSalon, items, loading, now, outcomes]);

  const finishAction = useCallback((bookingRequestId, outcome) => {
    setOutcomes(current => ({ ...current, [bookingRequestId]: outcome }));
    closeNotification(bookingRequestId);
    load({ quiet: true });
  }, [load]);

  const handleSalonAction = async (item, action) => {
    const bookingRequestId = notificationBookingId(item);
    if (!bookingRequestId) {
      notify?.('error', 'Booking request ID not found.');
      return;
    }
    if (actionLoading) return;
    if (action === 'DELAY') {
      setDelayModal({ item, bookingRequestId });
      return;
    }
    const key = `${bookingRequestId}-${action}`;
    setActionLoading(key);
    try {
      // The owner-action contract takes an object, `{ action }`, exactly as the
      // request screen and the alert card send it. Sending the bare string was
      // what left this screen's buttons on their loader: the server never got a
      // valid action, and the promise settled only when the connection did.
      const response = await api.bookingRequestOwnerAction(bookingRequestId, { action });
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || `${action} failed`);
      notify?.('success', action === 'ACCEPT' ? 'Booking accepted — it is now in your queue.' : 'Booking rejected.');
      finishAction(bookingRequestId, action === 'ACCEPT' ? 'accepted' : 'rejected');
    } catch (error) {
      const message = getErrorMessage(error, `Could not ${action.toLowerCase()} booking.`);
      notify?.('error', message);
      // The server refusing the action ("already actioned", "expired") is an
      // answer too: mark the card so the salon is not offered the same button.
      if (/already|expired|not found|cannot be action/i.test(message)) setOutcomes(current => ({ ...current, [bookingRequestId]: 'closed' }));
    } finally {
      setActionLoading('');
    }
  };

  const handleDelay = async minutes => {
    if (!delayModal || actionLoading) return;
    const { bookingRequestId } = delayModal;
    setActionLoading(`${bookingRequestId}-DELAY`);
    try {
      const response = await api.salonDelayBooking(bookingRequestId, String(minutes));
      if (response?.status && response.status !== 'SUCCESS') throw new Error(response.message || 'Delay failed');
      notify?.('success', `Customer notified — ${minutes} min delay proposed.`);
      setDelayModal(null);
      finishAction(bookingRequestId, 'delayed');
    } catch (error) {
      notify?.('error', getErrorMessage(error, 'Could not send delay request.'));
    } finally {
      setActionLoading('');
    }
  };

  const outcomeCopy = {
    accepted: { label: 'Accepted', text: 'You accepted this booking. It is in your queue.', tone: 'ok' },
    rejected: { label: 'Rejected', text: 'You rejected this booking request.', tone: 'bad' },
    delayed: { label: 'Delay sent', text: 'The customer has been asked to accept the new time.', tone: 'warn' },
    completed: { label: 'Completed', text: 'This booking has been completed.', tone: 'ok' },
    expired: { label: 'Time has gone', text: `The ${BOOKING_ACTION_WINDOW_MINUTES}-minute response window closed before an action was taken. The customer has been told the salon did not respond.`, tone: 'muted' },
    closed: { label: 'Already handled', text: 'This request was already answered — from another device, or by the time limit.', tone: 'muted' },
    pending: { label: 'Time has gone', text: `The ${BOOKING_ACTION_WINDOW_MINUTES}-minute window to respond has closed. Open the request to check whether it is still waiting.`, tone: 'muted' },
    unknown: { label: 'Time has gone', text: `The ${BOOKING_ACTION_WINDOW_MINUTES}-minute window to respond has closed and the request could not be checked. Open it to see its status.`, tone: 'muted' },
    loading: { label: 'Time has gone', text: `The ${BOOKING_ACTION_WINDOW_MINUTES}-minute window to respond has closed. Checking what happened…`, tone: 'muted' },
  };

  const formatCountdown = ms => {
    const seconds = Math.ceil(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  };

  return <div className="screen notifications-screen">
    <PageHeader title="Notifications" onBack={() => navigate(isSalon ? 'queue' : 'home')} action={<button className="icon-btn ghost" onClick={() => load()} aria-label="Refresh notifications"><Zap size={18} /></button>} />
    {loadError && !loading && <div className="inline-notice notification-error"><CircleAlert size={16} /><span>{loadError}</span><button onClick={() => load()}>Try again</button></div>}
    {loading ? <div className="notification-list">{[1, 2, 3].map(item => <SkeletonCard key={item} className="notification-skeleton" />)}</div> : items.length ? <div className="notification-list">{items.map((item, index) => {
      const type = notificationType(item);
      const bookingId = notificationBookingId(item);
      const isRequest = isSalon && type === 'BOOKING_REQUEST' && Boolean(bookingId);
      const window = isRequest ? bookingRequestWindow(item, now) : null;
      const outcome = isRequest ? (outcomes[bookingId] || (window.state === 'expired' ? (statuses[bookingId] || 'loading') : '')) : '';
      const open = isRequest && !outcome && window.state !== 'expired';
      const busyKey = actionLoading.startsWith(`${bookingId}-`) ? actionLoading.slice(bookingId.length + 1) : '';
      const action = !isRequest ? getNotificationAction(item, role) : null;
      const warning = open && window.state === 'open' && window.remainingMs <= 15000;
      const result = outcome ? outcomeCopy[outcome] || outcomeCopy.closed : null;
      return <article className={cx('notification-card', (action || open) && 'notification-actionable', isRequest && 'notification-booking-request', open && 'notification-request-open', result && `notification-request-${result.tone}`)} key={item.notificationId || item.id || `${bookingId}-${index}`}>
        <div className="notification-icon"><Bell size={17} /></div>
        <div style={{ flex: 1 }}>
          <div className="notification-heading"><h3>{item.title || (isRequest ? 'New booking request' : 'My Naai update')}</h3><span>{formatDateTime(item.createdAt || item.created_at || item.timestamp)}</span></div>
          <p>{item.body || item.message || 'You have a new update from My Naai.'}</p>
          {isRequest && <div className="notification-request-meta">
            <span className="notification-type-pill">BOOKING REQUEST</span>
            {open && <span className={cx('notification-countdown', warning && 'timer-warning')} role="timer" aria-live="off"><Timer size={12} /> {window.state === 'open' ? `Respond in ${formatCountdown(window.remainingMs)}` : 'Respond now'}</span>}
            {result && <span className={cx('notification-result-pill', `tone-${result.tone}`)}>{outcome === 'loading' ? <Spinner size={11} /> : result.tone === 'ok' ? <CheckCircle2 size={12} /> : result.tone === 'bad' ? <X size={12} /> : <AlarmClock size={12} />} {result.label}</span>}
          </div>}
          {result && <p className="notification-result-text" role="status">{result.text}</p>}
          <div className="notification-card-actions">
            {action && <button className="notification-open-button" type="button" onClick={() => navigate(action.route.name, action.route.params)}>{action.label}<ArrowRight size={14} /></button>}
            {open && (
              <>
                <button className="notification-action-btn accept" type="button" disabled={Boolean(actionLoading)} aria-busy={busyKey === 'ACCEPT'} onClick={() => handleSalonAction(item, 'ACCEPT')}>
                  {busyKey === 'ACCEPT' ? <Spinner size={14} /> : <Check size={14} />} Accept
                </button>
                <button className="notification-action-btn reject" type="button" disabled={Boolean(actionLoading)} aria-busy={busyKey === 'REJECT'} onClick={() => handleSalonAction(item, 'REJECT')}>
                  {busyKey === 'REJECT' ? <Spinner size={14} /> : <X size={14} />} Reject
                </button>
                <button className="notification-action-btn delay" type="button" disabled={Boolean(actionLoading)} aria-busy={busyKey === 'DELAY'} onClick={() => handleSalonAction(item, 'DELAY')}>
                  {busyKey === 'DELAY' ? <Spinner size={14} /> : <Clock size={14} />} Delay
                </button>
                <button className="notification-open-button" type="button" onClick={() => navigate('bookingRequest', { bookingRequestId: bookingId })}>Details<ArrowRight size={14} /></button>
              </>
            )}
            {isRequest && !open && <button className="notification-open-button" type="button" onClick={() => outcome === 'accepted' ? navigate('queue') : navigate('bookingRequest', { bookingRequestId: bookingId })}>{outcome === 'accepted' ? 'Open queue' : 'Open request'}<ArrowRight size={14} /></button>}
          </div>
        </div>
      </article>;
    })}</div> : !loadError && <EmptyState icon={Bell} title="No notifications yet" message={isSalon ? `New booking requests will appear here with Accept / Reject / Delay actions for ${BOOKING_ACTION_WINDOW_MINUTES} minutes.` : 'We will keep important booking updates here.'} />}

    <Modal open={Boolean(delayModal)} onClose={() => { if (!actionLoading) setDelayModal(null); }} title="Update time & notify customer">
      <p className="modal-lede">Running a little late? Choose a delay. My Naai will send the customer a delay request so they can accept or decline the updated time.</p>
      <div className="delay-options">{[20, 40, 60].map(minutes => <button key={minutes} type="button" onClick={() => handleDelay(minutes)} disabled={Boolean(actionLoading)}><Clock3 size={17} /><span><strong>+{minutes} minutes</strong><small>Send delay request to customer</small></span>{actionLoading === `${delayModal?.bookingRequestId}-DELAY` ? <Spinner size={14} /> : <ChevronRight size={16} />}</button>)}</div>
      <div className="form-actions">
        <Button variant="secondary" onClick={() => setDelayModal(null)} disabled={Boolean(actionLoading)}>Cancel</Button>
      </div>
    </Modal>
  </div>;
}

export function DelayRequestScreen({ params, navigate, notify }) {
  const [loading, setLoading] = useState('');
  const accept = async action => {
    setLoading(action);
    try { await api.customerDelayResponse(params.bookingRequestId, { action }); notify?.('success', action === 'ACCEPT' ? 'New time accepted.' : 'You kept your original time.'); navigate('bookings'); } catch (error) { notify?.('error', getErrorMessage(error, 'Could not update this request.')); } finally { setLoading(''); }
  };
  // A salon can now also offer an EARLIER slot from the queue, which arrives as
  // a negative delayMinutes. Reading the sign here keeps the screen honest:
  // telling a customer their appointment "needs a little more time" when it has
  // actually been pulled forward would make them arrive late.
  const offsetMinutes = Number(params.delayMinutes);
  const isEarlier = Number.isFinite(offsetMinutes) && offsetMinutes < 0;
  const offsetLabel = Number.isFinite(offsetMinutes) && offsetMinutes !== 0 ? describeOffset(offsetMinutes) : '';
  const reason = String(params.reason || '').trim();
  return <div className="screen delay-screen"><PageHeader title={isEarlier ? 'Earlier time available' : 'Delay request'} onBack={() => navigate(-1)} /><div className="delay-card"><div className="delay-icon"><Clock3 size={26} /></div><span className="eyebrow">ACTION NEEDED</span><h2>{isEarlier ? 'Your salon can see you earlier.' : 'Your appointment needs a little more time.'}</h2><p>{offsetLabel ? <>The salon has asked to move your booking <strong>{offsetLabel}</strong>.</> : <>The salon has asked to move your booking to a new time.</>}</p>{reason && <p className="delay-reason">“{reason}”</p>}<div className="proposed-time"><span>New suggested time</span><strong>{params.proposedTime || 'Updated time'}</strong></div><small>{isEarlier ? 'Can you make the earlier time?' : 'Would you like to accept this change?'}</small></div><div className="delay-actions"><Button variant="success" loading={loading === 'ACCEPT'} onClick={() => accept('ACCEPT')}>Accept change <Check size={17} /></Button><Button variant="danger" loading={loading === 'REJECT'} onClick={() => accept('REJECT')}>Keep original <X size={17} /></Button></div></div>;
}

const INFO_CONTENT = {
  about: { title: 'About My Naai', eyebrow: 'THE COMPANY', intro: 'Welcome to My Naai — the salon booking platform that gives your time back. Find a trusted salon nearby, book a slot and skip the waiting bench.', sections: [
    { title: 'Welcome to My Naai', text: 'My Naai (mynaai.in) connects customers with trusted local salons and helps salon owners run a calmer, fuller day. People book from anywhere and walk straight in; owners see bookings reach their phone instantly. The platform is built in India and is growing salon by salon — starting with the salons and specialists you already know around you.' },
    { title: 'What you can do here', bullets: ['Browse nearby salons free — no login needed', 'Open any salon’s own page with services, prices and live wait time', 'Book a slot and get a reminder before your visit', 'Salon owners: manage bookings, queue and listing from your phone'] },
    { title: 'Our vision', text: 'A world where nobody wastes an afternoon sitting in a salon queue — every visit booked, every chair busy, every customer on time.' },
    { title: 'Our mission', text: 'To make booking a salon as simple as calling one — and to give every neighbourhood salon the booking tools big chains take for granted, straight on their phone.' },
    { title: 'What we value', bullets: ['Time first — both the customer’s and the salon’s', 'Transparency — real prices, real wait times, verified partners', 'Local businesses — neighbourhood salons deserve modern tools', 'Payments stay at the salon — never through an app'] },
    { title: 'About our app', app: true, text: 'My Naai runs right here in your browser — full browsing, booking and live updates. For the app feel on Android, grab it on Google Play; the iOS app is coming soon, and until then adding this site to your Home Screen works the same way.', bullets: ['Android app on Google Play', 'iOS app coming soon', 'Everything works on the web too — nothing is held back'] },
  ] },
  faq: { title: 'Frequently asked questions', eyebrow: 'NEED TO KNOW', sections: [
    { title: 'How do I book a salon?', text: 'Choose your salon, select one or more services, pick an available specialist and time, then confirm your booking request.' },
    { title: 'Can I cancel a booking?', text: 'Yes. Open My bookings and choose Cancel booking on a pending or confirmed appointment.' },
    { title: 'What happens after I send a request?', text: 'The salon receives your request and confirms it. You will see the latest status in My bookings and receive an update.' },
    { title: 'Can I use My Naai as a salon owner?', text: 'Absolutely. Use Continue as Salon Partner on the login screen to sign in or register your salon.' },
    { title: 'Is My Naai free for customers?', text: 'Browsing and booking are free — there is no booking fee. You pay the salon directly for the service you take, exactly as you would at the counter.' },
    { title: 'Do I have to install an app?', text: 'No. The website does everything the app does — browsing, booking and booking alerts. If you prefer an app, the Android app is on Google Play and the iOS app is coming soon.' },
    { title: 'How do I pick a specialist?', text: 'On the salon page choose your services first, then the specialist. Each one shows whether they are available, so you know who can take you before you confirm.' },
    { title: 'How is the waiting time calculated?', text: 'Every salon page shows the wait the salon is managing at that moment, straight from its live queue. That is why booking ahead beats turning up and hoping.' },
    { title: 'What if I am running late?', text: 'Call the salon using the number on its page as soon as you know. A salon can also suggest a new time, which you accept or decline from the notification or My bookings.' },
    { title: 'Will I be reminded before my appointment?', text: 'Yes, once you allow browser notifications and the salon has confirmed your booking: a reminder arrives 30 minutes before your slot. Until the salon accepts, the request simply waits for their action — you will get an alert the moment they respond. You can switch reminders on or off any time in Account → Booking reminders.' },
    { title: 'How do I find salons near me?', text: 'Allow location access on the home page and the list sorts nearest-first with the distance on every card. You can also search by salon name or area, and browse without location if you decline.' },
    { title: 'Can I save a favourite salon?', text: 'Yes. Tap the bookmark on a salon card to keep it on top of your list — one saved salon at a time, the same as the mobile app.' },
    { title: 'Are the prices on My Naai final?', text: 'Salons set their own prices and the card on each salon page is the price you should expect. Offers or add-ons are decided by the salon at the time of service.' },
    { title: 'What information does My Naai collect?', text: 'Only what a booking needs — your name, mobile number, optional email, area-level location and booking details. The Privacy Policy explains it in full, and we never ask for card, UPI or bank details.' },
    { title: 'How do I delete my account?', text: 'Call or message our support team on 8380017393 or mynaai.in@gmail.com with your registered mobile number and we will delete your account and its data.' },
  ] },
  terms: { title: 'Terms & Conditions', eyebrow: 'PLEASE READ', date: 'Effective Date: 09 January 2026', intro: 'Welcome to MyNaai. By accessing or using the MyNaai website or app, you accept these Terms and Conditions. If you do not agree with any part of them, please do not continue to use the service.', sections: [{ title: '1. The service', text: 'MyNaai connects you with nearby salons so you can request an appointment, follow its status and keep track of your bookings. Appointments remain requests until the salon confirms them.', bullets: ['Choose a salon, services, specialist and time', 'The salon confirms, declines or proposes a new time', 'Arrive at least 10 minutes before your slot'] }, { title: '2. Your account', text: 'You are responsible for keeping your login OTP and account secure and for everything that happens under it. Please keep your name and mobile number accurate and up to date — booking alerts reach you through them.' }, { title: '3. Bookings, delays and cancellations', text: 'Cancel as early as possible so the salon can offer the slot to another customer. The salon may decline or change a request based on availability, and may propose a small time delay you can accept or decline.', bullets: ['You can cancel from My bookings while the visit is upcoming', 'A salon delay offer needs your acceptance to take effect', 'Repeated last-minute cancellations may limit booking'] }, { title: '4. Payments', text: 'All payments are made directly at the salon — not through MyNaai. Price ranges shown on salon pages are indicative; the salon determines the final amount.' }, { title: '5. Fair use', text: 'Please use MyNaai respectfully: accurate details at booking, no misuse of salons\u2019 or other users\u2019 information, and no attempts to disrupt the service. We may suspend accounts that abuse the platform.' }, { title: '6. Privacy', text: 'Your privacy matters to us. The Privacy Policy on this site explains what we collect, how we use it and the choices you have — it is part of these terms.' }, { title: '7. Service changes', text: 'We may improve, modify or pause parts of the service at any time. We are not liable for any modification, suspension or discontinuance, though we always aim to communicate material changes on this page.' }, { title: '8. Questions', text: 'MyNaai is built in India. For anything about these terms, call 8380017393 or write to mynaai.in@gmail.com.' }] },
  privacy: { title: 'Privacy Policy', eyebrow: 'YOUR DATA', date: 'Effective Date: 09 January 2026', intro: 'MyNaai (“we”, “our”, “us”) operates the MyNaai mobile application and website. This Privacy Policy explains how we collect, use and protect your information when you use our services.', sections: [{ title: '1. Information we collect', text: 'Personal information:', bullets: ['Name', 'Mobile number', 'Email address (optional)', 'Location (city/area only)', 'Profile details (optional)'] }, { title: 'Booking information', bullets: ['Selected salon', 'Appointment date & time', 'Service details'] }, { title: 'Device information', bullets: ['Device type', 'Operating system', 'App version', 'IP address (for security & analytics)'] }, { title: '2. What we do NOT collect', text: 'We do not collect or store: credit or debit card details, UPI or wallet information, bank account details or any online payment information. All payments are made directly at the salon and not through the app.' }, { title: '3. How we use your information', bullets: ['To show nearby salons', 'To enable appointment booking', 'To notify you about booking updates and reminders', 'To improve app performance and user experience', 'To prevent fraud and misuse'] }, { title: '4. Location information', text: 'MyNaai may use approximate location (city or area) to show nearby salons. We do not track real-time or background location.' }, { title: '5. Data sharing', text: 'We do not sell or rent your personal data. Information may be shared only:', bullets: ['With the selected salon for booking confirmation', 'When required by law', 'To protect users and platform security'] }, { title: '6. Data security', text: 'We use reasonable security measures such as secure servers and encrypted communication to protect user data. However, no method of transmission over the internet is 100% secure.' }, { title: '7. Children\u2019s privacy', text: 'MyNaai is not intended for children under the age of 13. We do not knowingly collect personal information from children.' }, { title: '8. Your rights', bullets: ['Update or correct your profile', 'Request account deletion', 'Contact us for data-related concerns'] }, { title: '9. Third-party services', text: 'We may use third-party services for analytics, notifications, and app performance monitoring. These services have their own privacy policies.' }, { title: '10. Changes to this policy', text: 'We may update this Privacy Policy from time to time. Changes will be posted on this page with an updated effective date.' }, { title: '11. Contact us', text: 'MyNaai — Email: mynaai.in@gmail.com · Location: India. You can also call our support team on 8380017393.' }] },
  contact: { title: 'Contact us', eyebrow: 'TALK TO US', intro: 'Booking help, account questions or a salon partnership — call, email or write to the My Naai team. We answer every day.' },
};

// The Android app on Google Play — the web version tells visitors it exists.
// iOS is "coming soon"; until then the full booking flow lives on this site.
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.mynaai&hl=en';

// One polished app-badge pair used by the footer AND the About page — proper
// store buttons: icon tile, eyebrow line, store name.
export function StoreBadges() {
  return (
    <div className="store-badges" role="group" aria-label="Get the My Naai app">
      <a className="store-badge" href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" aria-label="Get the My Naai app on Google Play">
        <span className="store-badge-icon"><Play size={19} fill="currentColor" /></span>
        <span className="store-badge-text"><small>GET THE APP</small><strong>Google Play</strong></span>
        <ChevronRight size={15} />
      </a>
      <span className="store-badge store-badge-soon" aria-disabled="true" title="The iOS app is coming soon — until then the web app works everywhere">
        <span className="store-badge-icon"><Apple size={19} /></span>
        <span className="store-badge-text"><small>COMING SOON</small><strong>iOS App Store</strong></span>
      </span>
    </div>
  );
}

// Website-style footer for the public pages (home `#/`, salon, About/FAQ/
// Terms). Hash-link anchors keep it fully route-based in both the guest shell
// and the signed-in shell — no special casing, the router resolves them.
// Real path hrefs keep the links valid for search engines and "open in new
// tab"; the click handler turns them into router pushes (no reload) inside
// the app, guest or signed-in, because the route listener owns popstate.
function footerNav(event) {
  const href = event.currentTarget.getAttribute('href');
  if (!href || href.startsWith('tel:')) return;
  event.preventDefault();
  softNavigate(href);
}

// Starter stories shown on the public pages — short, phone-friendly quotes.
// Owners can swap the copy anytime; keep it this length so cards stay compact.
const TESTIMONIALS = [
  { quote: 'Booked my haircut from the bus and walked straight in — no more waiting on the bench.', name: 'Rahul Deshmukh', meta: 'Customer' },
  { quote: 'The reminder before my slot means I never miss my booking any more.', name: 'Sneha Waghmare', meta: 'Customer' },
  { quote: 'Found my regular salon through My Naai. Browsing is free; login came only when I booked.', name: 'Priya Kulkarni', meta: 'Customer' },
  { quote: 'Every salon page shows prices and the live wait — no surprises at the counter.', name: 'Aniket Sahare', meta: 'Customer' },
  { quote: 'Booking requests buzz straight on my phone — I never miss a customer now.', name: 'Amit Jichkar', meta: 'Salon partner' },
  { quote: 'My chairs stay busy during the day instead of everyone arriving at the same time.', name: 'Neha Bawankar', meta: 'Salon partner' },
];

// The ratings row sits right above the site footer on the public pages —
// social proof on the way out. It is a real carousel: swipe/drag on touch,
// arrows on the heading row, dots for position, and it auto-advances gently
// until interacted with. The active review is index state rather than raw
// scroll maths, which is what makes it CIRCULAR: Next on the last review lands
// back on the first, Previous on the first jumps to the last — the old track
// simply clamped at both ends. Phones show one review per screen, desktops
// three (see .testimonial-card in styles.css).
export function TestimonialSection() {
  // Reviews are marketing: they belong on the public website, not inside the
  // signed-in app. Hooks still run above this gate so the component obeys the
  // rules of hooks on every render.
  const isApp = useIsAppSurface();
  const trackRef = useRef(null);
  const userDroveRef = useRef(false);
  const indexRef = useRef(0);
  const [index, setIndex] = useState(0);
  const count = TESTIMONIALS.length;

  // Phones get the review wall OPEN, with a button to fold it away. It used to
  // start collapsed behind "Read what customers & salon owners say", which read
  // as "there are no reviews on mobile" — reported from a phone, signed out,
  // where the reviews are the whole point of the section. The toggle stays, so
  // a reader who wants a shorter page can still fold it.
  const [isCompact, setIsCompact] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 559px)').matches);
  const [compactOpen, setCompactOpen] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia('(max-width: 559px)');
    const onChange = event => setIsCompact(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // One card plus one gap. Measured, not assumed: the card width changes the
  // moment the one-per-screen phone rule or the three-up desktop rule applies.
  const stepSize = useCallback(() => {
    const track = trackRef.current;
    const first = track?.firstElementChild;
    if (!track || !first) return 0;
    const gap = parseFloat(window.getComputedStyle(track).columnGap) || 12;
    return first.getBoundingClientRect().width + gap;
  }, []);

  // Smooth scrolling where the browser has it (every current browser); the
  // scrollLeft fallback keeps test DOMs — and anything without
  // Element.scrollTo — from throwing on an arrow tap.
  const scrollTrackTo = (track, left) => {
    if (!track) return;
    if (typeof track.scrollTo === 'function') track.scrollTo({ left, behavior: 'smooth' });
    else track.scrollLeft = left;
  };

  // The last index that still shows a full view: phones fit one review
  // (so the last review is the last index), desktops three (so the last
  // *view* starts three reviews from the end).
  const lastIndexFor = track => {
    const step = stepSize();
    if (!track || !step) return Math.max(0, count - 1);
    const visible = Math.max(1, Math.round(track.clientWidth / step));
    return Math.max(0, count - visible);
  };

  const goTo = useCallback(nextIndex => {
    if (count < 1) return;
    const track = trackRef.current;
    const target = Math.min(Math.max(0, nextIndex), lastIndexFor(track));
    indexRef.current = target;
    setIndex(target);
    scrollTrackTo(track, target * stepSize());
  }, [count, stepSize]);

  // Circular in both directions: past the last view comes the first, and
  // before the first comes the last. This is the behaviour the old
  // scroll-position carousel could not have — it just stopped at the end.
  const advance = useCallback(direction => {
    const limit = lastIndexFor(trackRef.current);
    const current = Math.min(indexRef.current, limit);
    const target = direction > 0
      ? (current >= limit ? 0 : current + 1)
      : (current <= 0 ? limit : current - 1);
    goTo(target);
  }, [goTo]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const track = trackRef.current;
      if (!track || userDroveRef.current) return; // nobody fights a user
      if (track.scrollWidth - track.clientWidth <= 0) return; // everything fits — no carousel needed
      advance(1);
    }, 4200);
    return () => window.clearInterval(id);
  }, [advance]);

  // Swiping the track by hand must keep the arrows/dots in step, and taking
  // over means the auto-advance stops for good.
  const syncIndex = () => {
    const track = trackRef.current;
    const step = stepSize();
    if (!track || !step) return;
    const clamped = Math.min(lastIndexFor(track), Math.max(0, Math.round(track.scrollLeft / step)));
    if (clamped !== indexRef.current) { indexRef.current = clamped; setIndex(clamped); }
  };
  const stopAuto = () => { userDroveRef.current = true; };
  if (isApp) return null;
  const testimonialsShown = !isCompact || compactOpen;
  return (
    <section className={cx('testimonial-section', isCompact && !compactOpen && 'testimonial-collapsed')} aria-label="What people say about My Naai" onPointerDown={stopAuto}>
      {isCompact && (
        <button type="button" className="testimonial-toggle" onClick={() => setCompactOpen(open => !open)} aria-expanded={compactOpen}>
          <Quote size={15} aria-hidden="true" /> {compactOpen ? 'Hide reviews' : 'Read what customers & salon owners say'}
        </button>
      )}
      {testimonialsShown && (
      <>
      <div className="section-heading">
        <div><span className="eyebrow">REAL STORIES</span><h2>What customers & salon owners say</h2></div>
        <div className="testimonial-nav">
          <button type="button" onClick={() => { stopAuto(); advance(-1); }} aria-label="Previous reviews"><ChevronRight size={17} className="rotate-180" /></button>
          <button type="button" onClick={() => { stopAuto(); advance(1); }} aria-label="Next reviews"><ChevronRight size={17} /></button>
        </div>
      </div>
      <div className="testimonial-track" ref={trackRef} onScroll={syncIndex}>
        {TESTIMONIALS.map((item, itemIndex) => (
          // One card, three fixed bands — who said it (avatar + name + role),
          // the rating, then the quote. The name used to sit *after* the quote,
          // which is why a full-width card read as a block of grey text; the
          // person now leads and the quote has a real reading measure.
          <figure className={cx('testimonial-card', itemIndex === index && 'active')} key={item.name}>
            <span className="testimonial-card-top">
              <span className="testimonial-avatar" aria-hidden="true">{getInitials(item.name)}</span>
              <span className="testimonial-person"><strong>{item.name}</strong><small>{item.meta}</small></span>
              <span className="testimonial-quote" aria-hidden="true"><Quote size={17} /></span>
            </span>
            <span className="testimonial-stars" aria-label="5 out of 5 stars">{[1, 2, 3, 4, 5].map(star => <Star key={star} size={14} fill="currentColor" />)}</span>
            <blockquote>{item.quote}</blockquote>
          </figure>
        ))}
      </div>
      {count > 1 && (
        <div className="carousel-dots testimonial-dots">
          {TESTIMONIALS.map((item, dotIndex) => (
            <button key={`testimonial-dot-${item.name}`} type="button" aria-label={`Show review ${dotIndex + 1} of ${count}`} className={cx('carousel-dot', dotIndex === index && 'active')} onClick={() => { stopAuto(); goTo(dotIndex); }} />
          ))}
        </div>
      )}
      </>
      )}
    </section>
  );
}

// The salon partner landing page (/salon-partner): what My Naai offers an
// owner, how onboarding works, and one-tap entry into the partner login /
// registration flow — the same content the app shows only after signing in,
// public like the customer-facing home page.
const PARTNER_BENEFITS = [
  { icon: Compass, title: 'Get discovered nearby', body: 'Customers searching for a salon around you see your listing, timings and live wait time.' },
  { icon: Bell, title: 'Bookings with a buzzer', body: 'New booking requests reach your phone instantly with sound and vibration.' },
  { icon: Scissors, title: 'Manage your own page', body: 'Update services, prices, photos and opening hours whenever you like.' },
  { icon: Timer, title: 'A calmer waiting room', body: 'Customers book slots and arrive on time instead of crowding in the evening.' },
];

const PARTNER_STEPS = [
  { step: '1', title: 'Register your salon', body: 'Sign in with your mobile number and add your salon details.' },
  { step: '2', title: 'Go live on the map', body: 'Your salon is listed for customers browsing nearby.' },
  { step: '3', title: 'Receive bookings', body: 'Accept requests, manage the queue and keep your chairs busy.' },
];

export function PartnerScreen({ navigate, showBuzzerCheck = false }) {
  const startPartner = () => navigate('login', { role: 'SALON' });
  return (
    <div className="screen partner-screen">
      <section className="partner-hero">
        <div className="partner-hero-copy">
          <span className="eyebrow">FOR SALON OWNERS</span>
          <h1>Your salon, <em>fully booked.</em></h1>
          <p>List your salon on My Naai and let customers book instead of wait. You manage everything from your phone.</p>
          <div className="partner-hero-actions">
            <Button onClick={startPartner}>Register your salon <ArrowRight size={17} /></Button>
            <button className="partner-signin" type="button" onClick={startPartner}>Already a partner? Sign in</button>
          </div>
        </div>
        <div className="partner-hero-card" aria-hidden="true">
          <Store size={34} />
          <strong>New booking request</strong>
          <span>Haircut · Rakesh · Arriving in 20 min</span>
          <div className="partner-hero-card-actions"><i>Accept</i><i>Delay</i></div>
        </div>
      </section>
      <section className="partner-benefits" aria-label="Why join My Naai">
        <div className="section-heading"><div><span className="eyebrow">WHY MY NAAI</span><h2>Built for your salon’s day</h2></div></div>
        <div className="partner-benefit-grid">
          {PARTNER_BENEFITS.map(benefit => (
            <div className="partner-benefit" key={benefit.title}>
              <benefit.icon size={20} />
              <strong>{benefit.title}</strong>
              <p>{benefit.body}</p>
            </div>
          ))}
        </div>
      </section>
      {showBuzzerCheck && (
        <section className="partner-buzzer" aria-label="Hear the booking buzzer">
          <div className="section-heading"><div><span className="eyebrow">TRY IT NOW</span><h2>Hear the buzzer before you sign in</h2></div></div>
          <BuzzerTestCard />
        </section>
      )}
      <section className="partner-steps" aria-label="How it works">
        <div className="section-heading"><div><span className="eyebrow">GETTING STARTED</span><h2>Live in three steps</h2></div></div>
        <div className="partner-step-grid">
          {PARTNER_STEPS.map(item => (
            <div className="partner-step" key={item.step}>
              <span className="partner-step-num">{item.step}</span>
              <strong>{item.title}</strong>
              <p>{item.body}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="partner-cta-band">
        <div><span className="eyebrow">READY?</span><h2>Grow your salon with My Naai</h2><p>Register in minutes — our team verifies the details and your salon goes live.</p></div>
        <Button onClick={startPartner}><Store size={16} /> Register your salon</Button>
      </section>
      <TestimonialSection />
      <SiteFooter />
    </div>
  );
}

export function SiteFooter() {
  // The website footer is website chrome. Inside the signed-in shell the app
  // already carries the sidebar (desktop) or the bottom nav (phone/tablet), so
  // a second navigation block stacked under every screen is noise — and on
  // phones it sat beneath the fixed bottom bar. App surface renders nothing.
  if (useIsAppSurface()) return null;
  return (
    <footer className="site-footer">
      <div className="site-footer-grid">
        <div className="site-footer-brand">
          <strong>My Naai</strong>
          <p>Book your salon. Skip the wait.</p>
          <StoreBadges />
          <p className="site-footer-webnote"><Globe size={13} /> On iPhone or a computer? Everything works right here on the web.</p>
        </div>
        <nav className="site-footer-col" aria-label="Explore">
          <h3>Explore</h3>
          <a href="/" onClick={footerNav}>Salons near you</a>
          <a href="/shop" onClick={footerNav}>Shop grooming products</a>
          <a href="/about" onClick={footerNav}>About</a>
          <a href="/faq" onClick={footerNav}>FAQ</a>
          <a href="/contact" onClick={footerNav}>Contact</a>
        </nav>
        <nav className="site-footer-col" aria-label="Salon partners">
          <h3>Salon partners</h3>
          <a href="/salon-partner" onClick={footerNav}>Partner opportunities</a>
          <a href="/login?role=SALON" onClick={footerNav}>Register your salon</a>
          <a href="/login?role=SALON" onClick={footerNav}>Partner sign in</a>
        </nav>
        <nav className="site-footer-col site-footer-support" aria-label="Support and legal">
          <h3>Support & legal</h3>
          <a href="tel:8380017393"><Phone size={13} /> Support: 8380017393</a>
          <a href="mailto:mynaai.in@gmail.com"><Mail size={13} /> mynaai.in@gmail.com</a>
          <a href="/terms" onClick={footerNav}>Terms &amp; Conditions</a>
          <a href="/privacy-policy" onClick={footerNav}>Privacy Policy</a>
        </nav>
      </div>
      <div className="site-footer-bottom"><span>© {new Date().getFullYear()} My Naai · All rights reserved</span><a href="/" onClick={footerNav}>mynaai.in</a></div>
    </footer>
  );
}

// Website-styled info pages (About / FAQ / Terms / Privacy): a full-width page
// hero and a card grid on the same rail as every other public page, instead of
// the app-style narrow column these screens used before. Inside the signed-in
// app shell `showBack` adds the back control — the app chrome keeps the
// in-app feel the client asked for ("the website stays a website, login is the
// app").
export function InfoScreen({ type, navigate, showBack = false }) {
  if (type === 'contact') return <ContactScreen navigate={navigate} showBack={showBack} />;
  const content = INFO_CONTENT[type] || INFO_CONTENT.about;
  return (
    <div className={cx('screen info-screen site-info-screen', ['terms', 'privacy'].includes(type) && 'legal-screen')}>
      {showBack && <div className="site-info-back-row"><button className="icon-btn ghost" onClick={() => navigate(-1)} aria-label="Go back"><ChevronRight size={19} className="rotate-180" /></button></div>}
      <header className="site-info-hero">
        <span className="eyebrow">{content.eyebrow}</span>
        <h1>{content.title}</h1>
        {content.date && <p className="site-info-date">{content.date}</p>}
        <p>{content.intro || 'Everything you need to know about using My Naai.'}</p>
      </header>
      <div className="site-info-grid">
        {content.sections.map(section => (
          <section key={section.title} className="site-info-card">
            <h2>{section.title}</h2>
            {section.text && <p>{section.text}</p>}
            {section.bullets && <ul>{section.bullets.map(item => <li key={item}><CheckCircle2 size={16} />{item}</li>)}</ul>}
            {section.app && <StoreBadges />}
          </section>
        ))}
      </div>
      <div className="info-contact"><span className="info-contact-icon"><Phone size={18} /></span><div><strong>Need more help?</strong><p>Call our support team on 8380017393</p></div><button onClick={() => window.open('tel:8380017393')}><ArrowRight size={17} /></button></div>
      <SiteFooter />
    </div>
  );
}

// The My Naai company contact channels — one source of truth so the cards
// and the footer never disagree.
export const CONTACT_PHONE = '8380017393';
export const CONTACT_EMAIL = 'mynaai.in@gmail.com';
const CONTACT_CHANNELS = [
  { icon: Phone, label: 'Call us', value: CONTACT_PHONE, href: `tel:${CONTACT_PHONE}`, note: 'Support, bookings and salon partners — every day.' },
  { icon: Mail, label: 'Email', value: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}`, note: 'We reply within 24 hours on working days.' },
  { icon: Globe, label: 'Website', value: 'mynaai.in', href: '/', note: 'Everything works on the web — browse, book, manage.' },
  { icon: MapPin, label: 'Location', value: 'India', note: 'Built in India, growing salon by salon.' },
];

const CONTACT_SUBJECTS = ['Booking help', 'My account', 'Salon partnership', 'Feedback', 'Something else'];

// The My Naai contact page as a real website page: company contact details,
// then a working contact form. There is no contact inbox API, so the form
// composes a ready-to-send email addressed to support — the visitor's own
// mail app opens with everything filled in, and the page confirms it.
export function ContactScreen({ navigate, showBack = false }) {
  const [form, setForm] = useState({ name: '', contact: '', subject: CONTACT_SUBJECTS[0], message: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const submit = event => {
    event.preventDefault();
    setError('');
    if (!form.name.trim()) return setError('Please tell us your name.');
    const contact = form.contact.trim();
    if (!contact) return setError('Please share a phone number or email so we can reach you.');
    if (!/^\d{10}$/.test(contact) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)) return setError('Enter a 10-digit mobile number or a valid email address.');
    if (!form.message.trim()) return setError('Please write your message — a line or two is enough.');
    const subject = encodeURIComponent(`My Naai — ${form.subject} (${form.name.trim()})`);
    const body = encodeURIComponent(`Name: ${form.name.trim()}\nPhone / email: ${contact}\nTopic: ${form.subject}\n\n${form.message.trim()}\n\n— Sent from the mynaai.in contact page`);
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${subject}&body=${body}`;
    setSent(true);
  };
  return (
    <div className="screen info-screen site-info-screen contact-screen">
      {showBack && <div className="site-info-back-row"><button className="icon-btn ghost" onClick={() => navigate(-1)} aria-label="Go back"><ChevronRight size={19} className="rotate-180" /></button></div>}
      <header className="site-info-hero">
        <span className="eyebrow">TALK TO US</span>
        <h1>Contact us</h1>
        <p>Questions about a booking, your account or partnering with My Naai — reach the team directly or send a message below. We answer every day.</p>
      </header>
      <div className="contact-layout">
        <div className="contact-details">
          <div className="contact-details-heading"><span className="eyebrow">MY NAAI SUPPORT</span><h2>Reach us directly</h2></div>
          {CONTACT_CHANNELS.map(channel => {
            const inner = <><span className="contact-detail-icon"><channel.icon size={18} /></span><span className="contact-detail-copy"><small>{channel.label}</small><strong>{channel.value}</strong><span>{channel.note}</span></span>{channel.href ? <ChevronRight size={16} className="contact-detail-chev" /> : null}</>;
            return channel.href
              ? <a key={channel.label} className="contact-detail-card" href={channel.href} onClick={channel.href === '/' ? footerNav : undefined}>{inner}</a>
              : <div key={channel.label} className="contact-detail-card">{inner}</div>;
          })}
          <div className="contact-hours-note"><Clock3 size={15} /><span>Support is available on call and email <strong>every day</strong> — booking help never waits for Monday.</span></div>
        </div>
        <div className="contact-form-card">
          <span className="eyebrow">SEND A MESSAGE</span>
          <h2>Write to the My Naai team</h2>
          {sent ? (
            <div className="contact-success">
              <span className="contact-success-icon"><CheckCircle2 size={22} /></span>
              <strong>Your message is ready to send</strong>
              <p>We opened your email app with the message filled in — press send there and it reaches us. Nothing opened? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or call <a href={`tel:${CONTACT_PHONE}`}>{CONTACT_PHONE}</a>.</p>
              <Button variant="secondary" size="small" onClick={() => { setSent(false); setForm({ name: '', contact: '', subject: CONTACT_SUBJECTS[0], message: '' }); }}>Write another message</Button>
            </div>
          ) : (
            <form className="contact-form" onSubmit={submit} noValidate>
              {error && <div className="form-error" role="alert"><Info size={16} />{error}</div>}
              <div className="contact-form-row">
                <Field label="Your name"><input value={form.name} onChange={set('name')} placeholder="Full name" autoComplete="name" /></Field>
                <Field label="Phone or email"><input value={form.contact} onChange={set('contact')} placeholder="10-digit mobile or email" autoComplete="tel-email" /></Field>
              </div>
              <Field label="What is this about?">
                <span className="select-wrap">
                  <select value={form.subject} onChange={set('subject')}>
                    {CONTACT_SUBJECTS.map(subject => <option key={subject} value={subject}>{subject}</option>)}
                  </select>
                  <ChevronDown size={16} />
                </span>
              </Field>
              <Field label="Your message"><textarea rows="5" value={form.message} onChange={set('message')} placeholder="Tell us how we can help — we reply within 24 hours." /></Field>
              <Button type="submit"><Send size={16} /> Send message</Button>
              <p className="contact-form-note">Prefer to talk? Call <a href={`tel:${CONTACT_PHONE}`}>{CONTACT_PHONE}</a> or WhatsApp us — or write directly to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
            </form>
          )}
        </div>
      </div>
      {/* The partnership band only makes sense on the public website — inside
          the signed-in app there is no partner landing route to send a
          customer to. showBack is the in-app marker. */}
      {!showBack && (
        <section className="partner-cta-band contact-cta-band">
          <div><span className="eyebrow">OWN A SALON?</span><h2>List it on My Naai</h2><p>Register your salon in minutes — customers nearby discover you, book with you and arrive on time.</p></div>
          <Button onClick={() => navigate('partner')}><Store size={16} /> Explore partnership</Button>
        </section>
      )}
      <SiteFooter />
    </div>
  );
}
