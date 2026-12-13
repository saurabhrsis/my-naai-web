// Every permission surface in one place: the one-tap rows on the login page,
// the "turn it on / fix it" sheet, the install guides and the Alerts &
// permissions card used by both Account screens.
//
// The rules these components follow (see src/lib/permissions.js for the why):
//   · an ask is always a labelled button the user can read first — never a
//     popup that fires while they were tapping something else;
//   · a blocked permission gets THREE short steps for the browser actually in
//     use, not a wall of text, and the sheet closes itself the moment the
//     browser reports the change;
//   · nothing here blocks sign-in. Alerts are offered, explained and always
//     recoverable; if the API ever insists on a deviceToken the sheet says so
//     plainly and retries the action for the user.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  Check,
  CircleAlert,
  Copy,
  Download,
  MapPin,
  Phone,
  RefreshCw,
  RotateCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { Button, Modal, Spinner, cx, getErrorMessage } from './Shared';
import {
  ASK_CHOICES,
  alertsPromptFallback,
  androidAppNotificationHint,
  browserLabel,
  buzzerHint,
  canAskForAlerts,
  detectBrowser,
  detectInAppBrowser,
  hiddenPromptHint,
  inAppBrowserHint,
  promptsAvailable,
  isIosDevice,
  isIosPwaInstalled,
  permissionSteps,
  readPermission,
  rememberAskChoice,
  requestLocation,
  requestNotifications,
  siteHost,
} from '../lib/permissions';
import { formatPushDiagnostics, getPushDiagnostics, getPushStatus, getPushToken, isPushConfigured, watchNotificationPermission } from '../lib/push';
import { INSTALL_RESULT, hasInstallPrompt, isInstalled, requestInstall } from '../lib/install';

// Compact login rows call the browser's permission API directly from each Allow
// tap. The login surface never opens an app dialog; a permission already blocked
// by the browser must be recovered through browser/account settings instead.
export function LoginPermissionCard({ onToken, onNotify, onDismiss, className = '' }) {
  const [alerts, setAlerts] = useState('checking');
  const [location, setLocation] = useState('checking');
  const [busy, setBusy] = useState('');
  const [permissionNotice, setPermissionNotice] = useState('');
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  // Whether the browser can even show its own prompt on this page. Inside another
  // page's frame without an `allow` delegation it cannot — the browser reports
  // 'denied' instead, which must never be dressed up as "you blocked us".
  const alertsPromptable = promptsAvailable('notifications');
  const locationPromptable = promptsAvailable('location');
  // Inside another app's WebView (WhatsApp, Instagram, Facebook …) the location
  // ask still works but no notification prompt can ever appear: the API is
  // missing or answers 'denied' instantly. The row stays on the page so the
  // visitor gets that explained instead of a button that silently does nothing.
  const inAppBrowser = detectInAppBrowser();
  // An iPhone/iPad tab cannot ask for web notifications at all: iOS gives them
  // only to an app on the Home Screen. Tapping Allow there would spend the tap on
  // a call the OS answers 'denied' without showing anything, and the reply can
  // even stick — so this visitor gets the Home Screen step, not a dead button.
  // (Location is unaffected, which is why "location asked but notifications did
  // not" is an iPhone report.)
  const alertsNeedHomeScreen = isIosDevice() && !isIosPwaInstalled();

  const readAlerts = useCallback(async () => {
    // Alerts may not be wired into this build yet (no Firebase web config). The
    // *notification permission* is still exactly what the visitor can give, and
    // it is what this row exists for — so the row stays on the page, the button
    // opens the browser's own prompt, and the device is ready the moment booking
    // alerts go live. (Hiding the row here is why "the login page has no
    // notification permission" was reported.)
    if (!isPushConfigured()) {
      const permission = await readPermission('notifications');
      const state = permission === 'granted' ? 'enabled'
        : permission === 'unsupported' ? 'unsupported'
          : permission !== 'denied' ? 'needs-permission'
            // 'denied' while the browser is refusing to prompt at all in here is
            // not a block by the visitor.
            : alertsPromptable ? 'denied' : 'embedded';
      setAlerts(state);
      return state;
    }
    try {
      const status = await getPushStatus();
      const state = status.state === 'denied' && !alertsPromptable ? 'embedded' : status.state;
      setAlerts(state);
      if (state === 'enabled' && status.token) onTokenRef.current?.(status.token);
      return state;
    } catch (error) {
      console.debug(getErrorMessage(error, 'Could not read the notification status.'));
      setAlerts('unavailable');
      return 'unavailable';
    }
  }, []);

  const readLocation = useCallback(async () => {
    const next = await readPermission('location');
    // Safari and several mobile browsers do not expose a live location setting
    // through the Permissions API. Preserve a denial we observed from
    // getCurrentPosition instead of turning it back into "Allow" on focus.
    setLocation(current => ['denied', 'device-settings'].includes(current) && next === 'default' ? current : next);
    return next;
  }, []);

  useEffect(() => { readAlerts(); readLocation(); }, [readAlerts, readLocation]);

  // Live updates: a row fixes itself the moment the user flips a setting in the
  // browser's own UI, and again when they come back to the tab.
  useEffect(() => watchNotificationPermission(() => { readAlerts(); }), [readAlerts]);
  // A device token that finishes later (the quiet retries in lib/push.js) is
  // handed straight to the parent, and the row stays gone.
  useEffect(() => {
    const onToken = event => {
      const token = event?.detail?.token;
      if (!token) return;
      onTokenRef.current?.(token);
      setAlerts('enabled');
    };
    window.addEventListener('mynaai:push-token', onToken);
    return () => window.removeEventListener('mynaai:push-token', onToken);
  }, []);
  useEffect(() => {
    const recheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      readAlerts();
      readLocation();
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [readAlerts, readLocation]);

  // Each Allow tap calls the browser API directly. The browser shows its own
  // permission prompt when the state is still askable; an app guide never
  // replaces that prompt on the login page — except on an iPhone tab, where no
  // prompt can exist and the Home Screen step is the whole answer.
  const allowAlerts = async () => {
    setBusy('alerts');
    setPermissionNotice('');
    try {
      if (!canAskForAlerts()) {
        // No popup exists in this context (iPhone tab, an app's WebView, another
        // page's frame, no Notification API): say what to do instead of spending
        // the tap on a call that silently fails. Never a fake "you blocked us".
        if (alertsNeedHomeScreen) setAlerts('needs-permission');
        setPermissionNotice(alertsPromptFallback());
        onDismissRef.current?.();
        return;
      }
      const permission = await requestNotifications();
      if (permission === 'denied') {
        // A denied setting cannot produce another native prompt. Keep the row
        // simple and leave browser/account settings as the recovery route — plus,
        // on Android, the browser APP's own notification switch, which keeps the
        // site setting stuck at Blocked until it is on (Android 13+ and OEM
        // builds). Android users hit exactly this: they tap Allow, no popup can
        // appear, and nothing says why.
        setAlerts(alertsPromptable ? 'denied' : 'embedded');
        setPermissionNotice(inAppBrowser
          ? inAppBrowserHint(inAppBrowser)
          : !alertsPromptable
            ? 'This preview cannot show the notifications prompt. Try the live site.'
            : `Change Notifications in browser site settings to try again.${androidAppNotificationHint()}`);
        if (alertsPromptable) rememberAskChoice('notifications', ASK_CHOICES.blocked);
        onDismissRef.current?.();
        return;
      }
      if (permission !== 'granted') {
        setAlerts(permission === 'unsupported' ? 'unsupported' : 'needs-permission');
        if (inAppBrowser) setPermissionNotice(inAppBrowserHint(inAppBrowser));
        else if (!alertsPromptable) setPermissionNotice('This preview cannot show the notifications prompt. Try the live site.');
        // A tapped Allow that ends with no popup and no denial is the quieter-UI
        // case (Chromium answers silently and parks the decision behind the bell
        // icon), so name where the switch actually is instead of leaving a tap
        // that looks like it did nothing.
        else if (permission !== 'unsupported') setPermissionNotice(hiddenPromptHint());
        // If the visitor dismissed the native prompt, Continue must not surprise
        // them by asking again during sign-in.
        onDismissRef.current?.();
        return;
      }
      setPermissionNotice('');

      rememberAskChoice('notifications', ASK_CHOICES.allowed);
      if (!isPushConfigured()) {
        setAlerts('enabled');
        return;
      }
      setAlerts('enabled');
      const token = await getPushToken({ requestPermission: false });
      if (token) onTokenRef.current?.(token);
    } finally {
      setBusy('');
    }
  };

  const allowLocation = async () => {
    setBusy('location');
    setPermissionNotice('');
    try {
      // requestLocation calls getCurrentPosition synchronously from this tap;
      // the browser—not an app sheet—owns the permission prompt.
      const result = await requestLocation();
      setLocation(result.ok ? 'granted' : result.state === 'denied' ? 'denied' : result.state === 'device-settings' ? 'device-settings' : result.state === 'unsupported' ? 'unsupported' : 'default');
      if (result.ok) {
        onNotify?.('success', 'Location on — salons are now sorted by distance for you.');
      } else if (result.state === 'denied') {
        setPermissionNotice(locationPromptable
          ? 'Change Location in browser site settings to try again.'
          : 'This preview cannot show the location prompt. Try the live site.');
      }
    } finally {
      setBusy('');
    }
  };

  // A WebView has no Notification API at all, so the state reads 'unsupported' —
  // keep the row for exactly that case, because the visitor's fix (open a real
  // browser) is a sentence this row can carry.
  const alertsRowVisible = !['checking', 'enabled'].includes(alerts)
    && (alerts !== 'unsupported' || Boolean(inAppBrowser));
  const locationRowVisible = !['granted', 'checking', 'unsupported'].includes(location);
  if (!alertsRowVisible && !locationRowVisible) return null;

  // Keep the login surface neutral and compact in every permission state.
  const alertsUnavailable = alerts === 'unavailable';
  const alertsTitle = alertsUnavailable ? 'Alerts allowed' : 'Notifications';
  const alertsAction = alertsUnavailable ? 'Try again' : alerts === 'unsupported' ? 'How' : 'Allow';
  const locationTitle = 'Location';

  return (
    <section className={cx('perm-card', className)} aria-live="polite">
      {alertsRowVisible && (
        <div className="perm-row">
          <span className="perm-row-icon"><BellRing size={15} /></span>
          <div className="perm-row-copy">
            <strong>{alertsTitle}</strong>
          </div>
          <button
            type="button"
            className={cx('install-auth-button', 'allow-alerts-button')}
            onClick={allowAlerts}
            disabled={busy === 'alerts'}
            aria-busy={busy === 'alerts'}
            aria-label={alertsUnavailable ? 'Try notification setup again' : alerts === 'unsupported' ? 'How to turn on notifications' : 'Allow notifications'}
          >
            {busy === 'alerts' ? <Spinner size={14} /> : alertsAction}
          </button>
        </div>
      )}
      {locationRowVisible && (
        <div className="perm-row">
          <span className="perm-row-icon perm-row-icon-location"><MapPin size={15} /></span>
          <div className="perm-row-copy">
            <strong>{locationTitle}</strong>
          </div>
          <div className="perm-row-actions">
            <button
              type="button"
              className="install-auth-button perm-location-button"
              onClick={allowLocation}
              disabled={busy === 'location'}
              aria-busy={busy === 'location'}
              aria-label="Allow location"
            >
              {busy === 'location' ? <Spinner size={14} /> : 'Allow'}
            </button>
          </div>
        </div>
      )}
      {permissionNotice && <p className="perm-card-note" role="status">{permissionNotice}</p>}
    </section>
  );
}

// The sheet that owns every "it did not work" state. One job per state, one
// primary action, and at most three short steps — a blocked permission cannot be
// re-asked from JavaScript, so the steps have to be exact, but they do not have
// to be a manual.
export function PermissionSheet({ open, onClose, onGranted, onRetry, state: initialState = 'needs-permission', kind = 'notifications', required = false }) {
  const [state, setState] = useState(initialState === 'unavailable' ? 'finishing' : initialState);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const [embeddedRequestTried, setEmbeddedRequestTried] = useState(false);
  const [extraHelp, setExtraHelp] = useState(false);
  // Every "Try again" tap stamps the time and refreshes the reason, so a retry
  // that still fails never looks like a dead button that "did nothing".
  const [lastChecked, setLastChecked] = useState(null);
  const [reportBusy, setReportBusy] = useState(false);
  // The alerts sheet can also hand the customer the location prompt. Location is
  // optional and unrelated to alerts, but asking both from the one sheet is what
  // "give me all the permissions" means on the login screen — and it saves a
  // second trip to a second card.
  const [locationState, setLocationState] = useState('unknown');
  const [locationNote, setLocationNote] = useState('');
  const [reportCopied, setReportCopied] = useState(false);
  const [reportText, setReportText] = useState('');
  const browser = detectBrowser();
  const label = browserLabel(browser);
  const isLocation = kind === 'location';
  const needsInstall = !isLocation && isIosDevice() && !isIosPwaInstalled();
  // A frame that was delegated the feature by its embedder is a normal page; one
  // that was not can never show the popup, and saying "switch it back on in
  // Chrome" there would be wrong.
  const embedded = !promptsAvailable(isLocation ? 'location' : 'notifications');
  const embeddedGate = embedded && !needsInstall && ['denied', 'needs-permission'].includes(state);
  // The alerts sheet offers the location prompt too unless it is already on (or
  // this browser cannot ask at all).
  const canOfferLocation = !isLocation && state === 'needs-permission'
    && locationState !== 'granted' && locationState !== 'unsupported';

  useEffect(() => {
    if (open) {
      // 'unavailable' means the permission IS granted and the leftover work is
      // ours — that is the "finishing" state, never a blocked-looking one.
      setState(initialState === 'unavailable' ? 'finishing' : initialState);
      setReason('');
      setCheckFailed(false);
      setEmbeddedRequestTried(false);
      setExtraHelp(false);
      setLastChecked(null);
      setReportCopied(false);
      setReportText('');
    }
  }, [open, initialState]);

  useEffect(() => {
    if (!open || isLocation) return undefined;
    let cancelled = false;
    readPermission('location')
      .then(value => { if (!cancelled) setLocationState(value); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [open, isLocation, initialState]);

  const readStatus = useCallback(async () => {
    if (isLocation) {
      const next = await readPermission('location');
      const mapped = next === 'denied' ? 'denied' : next === 'granted' ? 'granted' : 'needs-permission';
      setState(mapped);
      return { state: mapped, token: '' };
    }
    try {
      const status = await getPushStatus();
      const mapped = status.state === 'unavailable' ? 'finishing' : status.state;
      setState(mapped);
      setReason(status.reason || '');
      return { ...status, state: mapped };
    } catch (statusError) {
      console.debug(getErrorMessage(statusError, 'Could not read the notification status.'));
      setState('finishing');
      setReason('');
      return { state: 'finishing', token: '' };
    }
  }, [isLocation]);

  const succeed = useCallback(token => {
    if (isLocation) {
      onGranted?.('location');
      onClose?.();
      return;
    }
    if (token) {
      onGranted?.(token);
      onClose?.();
    }
  }, [isLocation, onClose, onGranted]);

  // The sheet follows the live permission: the moment the user flips the switch
  // in the browser (or the browser finally reports it), it re-reads and closes
  // itself on success — no Check tap needed.
  useEffect(() => {
    if (!open || isLocation) return undefined;
    return watchNotificationPermission(async () => {
      const status = await readStatus();
      if (status.state === 'enabled' && status.token) succeed(status.token);
    });
  }, [isLocation, open, readStatus, succeed]);

  // Coming back to the app is the moment a permission flipped in the browser's
  // own UI (or one the browser was slow to report) becomes visible: re-read and
  // close on success, exactly like the cards do.
  useEffect(() => {
    if (!open || isLocation) return undefined;
    const recheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      readStatus().then(status => { if (status.state === 'enabled' && status.token) succeed(status.token); }).catch(() => {});
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [isLocation, open, readStatus, succeed]);

  // The background token retry in lib/push.js finishing: close this sheet by
  // itself, with no tap from the user.
  useEffect(() => {
    if (!open || isLocation) return undefined;
    const onToken = event => {
      const token = event?.detail?.token;
      if (token) succeed(token);
    };
    window.addEventListener('mynaai:push-token', onToken);
    return () => window.removeEventListener('mynaai:push-token', onToken);
  }, [isLocation, open, succeed]);

  // Copy the same nine-check report the Account card offers, so a visitor who
  // is stuck *before* sign-in can still send support something pinnable to a
  // layer. Falls back to an on-screen selectable report when the clipboard
  // refuses (iOS Safari outside a gesture, installed PWAs, non-secure contexts).
  const copySupportReport = async () => {
    if (isLocation) return;
    setReportBusy(true);
    try {
      let diagnostics = null;
      try {
        diagnostics = await getPushDiagnostics();
      } catch (diagnosticsError) {
        console.debug(getErrorMessage(diagnosticsError, 'Could not build the support report.'));
      }
      const text = diagnostics
        ? `My Naai web push report · ${new Date().toLocaleString('en-IN')}\n${formatPushDiagnostics(diagnostics)}`
        : `My Naai web push report · ${new Date().toLocaleString('en-IN')}\nSheet state: ${state}\nReason: ${reason || '(none)'}\nBrowser: ${label}\n`;
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch (clipboardError) {
        console.debug('Clipboard write was blocked; showing the report instead.', clipboardError);
      }
      if (copied) {
        setReportCopied(true);
        setReportText('');
        window.setTimeout(() => setReportCopied(false), 2200);
      } else {
        setReportText(text);
      }
    } finally {
      setReportBusy(false);
    }
  };

  const allow = async (options = {}) => {
    // Called straight from onClick, so this may be a MouseEvent — read the flag
    // defensively rather than destructuring the event.
    const alsoLocation = Boolean(options && options.alsoLocation);
    setBusy(true);
    try {
      if (isLocation) {
        const result = await requestLocation();
        if (result.ok) { succeed('location'); return; }
        if (embedded) setEmbeddedRequestTried(true);
        if (result.state === 'device-settings') {
          setState('device-settings');
          setCheckFailed(false);
          setLastChecked(new Date());
          return;
        }
        setState(result.state === 'denied' ? 'denied' : 'needs-permission');
        await readStatus();
        return;
      }
      // Gesture-safe: requestNotifications() calls the browser API
      // synchronously, and this handler awaits nothing before it — so Safari
      // keeps the tap gesture and the Allow popup actually appears.
      const permission = await requestNotifications();
      // Notifications are asked FIRST: Chromium only shows that prompt while the
      // tap gesture is fresh. Location needs no gesture, so it follows — and if
      // the browser suppresses it, the sheet says so instead of pretending.
      if (alsoLocation && permission === 'granted') {
        try {
          const locationResult = await requestLocation();
          setLocationState(locationResult?.ok ? 'granted' : 'default');
          setLocationNote(locationResult?.ok
            ? 'Location is on too — salons are sorted by distance.'
            : 'Location stayed off. It is optional: turn it on any time from the home page.');
        } catch (locationError) {
          console.debug(getErrorMessage(locationError, 'Could not ask for location.'));
          setLocationNote('Location stayed off. It is optional: turn it on any time from the home page.');
        }
      }
      if (permission === 'granted') {
        // The user just tapped Allow. Whatever happens next is our side of the
        // job (minting the device token) — say "finishing", never "still off".
        setState('finishing');
        setCheckFailed(false);
        setLastChecked(new Date());
        const token = await getPushToken({ requestPermission: false });
        if (token) { succeed(token); return; }
        // Refresh the human reason so the finishing view names the real cause
        // (offline, rejected key, worker that will not start) instead of going
        // quiet. The background retries in lib/push.js still close this sheet
        // through `mynaai:push-token` the moment the token lands.
        try {
          const fresh = await getPushStatus();
          if (fresh?.reason) setReason(fresh.reason);
        } catch (reasonError) {
          console.debug(getErrorMessage(reasonError, 'Could not refresh the alert status.'));
        }
        setLastChecked(new Date());
        return;
      }
      if (embedded) setEmbeddedRequestTried(true);
      await readStatus();
      setLastChecked(new Date());
    } catch (askError) {
      console.debug(getErrorMessage(askError, 'Could not ask the browser for permission.'));
    } finally {
      setBusy(false);
    }
  };

  // One tap after the user flipped the setting in the browser's own settings —
  // or after a token mint failed and they want it retried. Every path ends with
  // visible feedback (a new state, a refreshed reason, a timestamp): a "Try
  // again" that silently returns to the same pixels is the "not getting any"
  // report this function exists to prevent.
  const check = async () => {
    setBusy(true);
    try {
      // The iPhone install gate is synchronous — answer it before any async
      // work, and say so out loud instead of spinning and landing nowhere.
      if (!isLocation && isIosDevice() && !isIosPwaInstalled()) {
        setCheckFailed(true);
        setLastChecked(new Date());
        return;
      }
      const status = await readStatus();
      setLastChecked(new Date());
      if (isLocation) {
        if (status.state === 'granted') { succeed('location'); return; }
        if (status.state === 'needs-permission') {
          const result = await requestLocation();
          if (result.ok) { succeed('location'); return; }
          if (result.state === 'device-settings') {
            setState('device-settings');
            setCheckFailed(true);
            return;
          }
          await readStatus();
        }
        setCheckFailed(true);
        return;
      }
      if (status.state === 'enabled' && status.token) { succeed(status.token); return; }
      if (status.state === 'needs-permission') {
        // The awaits above already spent the tap gesture, so asking the browser
        // here would never show a popup on Safari — it would just look like
        // another dead "Try again". Show the Allow view instead: its button is
        // a fresh gesture and the popup opens from there.
        setState('needs-permission');
        setCheckFailed(true);
        return;
      }
      if (status.state === 'finishing') {
        // Notifications are allowed — the token is what failed. "Still off,
        // switch Notifications back on" would send somebody who already
        // allowed alerts hunting through settings that are already correct.
        const token = await getPushToken({ requestPermission: false });
        if (token) { succeed(token); return; }
        try {
          const fresh = await getPushStatus();
          if (fresh?.reason) setReason(fresh.reason);
        } catch (reasonError) {
          console.debug(getErrorMessage(reasonError, 'Could not refresh the alert status.'));
        }
        setState('finishing');
        setCheckFailed(false);
        setLastChecked(new Date());
        return;
      }
      // denied / unconfigured / unsupported / anything else: stay on the honest
      // view for that state and flag that the re-check changed nothing, so the
      // view can say what to do next instead of going quiet.
      setCheckFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const permissionName = isLocation ? 'Location' : 'Notifications';
  let heading = isLocation ? 'Turn on location' : 'Turn on booking alerts';
  let lede = isLocation
    ? 'Location is optional. It only shows how far each salon is and puts the nearest first.'
    : 'Alerts bring booking requests, confirmations and delay updates — and the buzzer a salon needs to hear a customer waiting.';
  let body;
  const lastCheckedLine = lastChecked
    ? `Last checked ${lastChecked.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} — tap Try again any time.`
    : '';
  const reportBlock = !isLocation && (reportText || reportCopied) && (
    <div className="permission-gate-report">
      {reportCopied && <p className="permission-gate-report-copied"><Check size={14} /> Report copied — paste it into WhatsApp or email to support.</p>}
      {reportText && (
        <>
          <p>This browser blocked the clipboard — press and hold below, choose <strong>Select All</strong>, then <strong>Copy</strong>:</p>
          <textarea className="report-textarea" rows={6} readOnly value={reportText} aria-label="My Naai web push report" onFocus={event => event.target.select()} />
        </>
      )}
    </div>
  );

  if (embeddedGate) {
    heading = isLocation ? 'Allow location' : 'Allow notifications';
    lede = '';
    body = (
      <>
        {embeddedRequestTried && <p className="permission-help-note permission-gate-inline-note" role="status">This preview cannot show the native {isLocation ? 'location' : 'notifications'} prompt. Try the live site.</p>}
        <div className="permission-gate-actions">
          <Button onClick={allow} loading={busy}>Allow</Button>
        </div>
        <div className="permission-gate-secondary">
          <button className="ghost" onClick={onClose}>Close</button>
        </div>
      </>
    );
  } else if (needsInstall) {
    heading = 'Install My Naai to get alerts';
    lede = 'On iPhone, web notifications only work once My Naai is on your Home Screen. It takes about 20 seconds:';
    body = (
      <>
        <ol className="ios-install-steps permission-gate-steps">
          <li>In Safari, tap the <strong>Share</strong> button (the square with an arrow).</li>
          <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
          <li>Open My Naai from your Home Screen and tap <strong>Turn on alerts</strong>.</li>
        </ol>
        {checkFailed && (
          <div className="permission-gate-warn">
            <p>Still not installed — this check runs in {label}, but the alerts live in the Home Screen app. Open <strong>My Naai from your Home Screen</strong> (not Safari) and sign in from there. If you just installed it, close Safari completely and look for the My Naai icon.</p>
          </div>
        )}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          <Button onClick={check} loading={busy}><Check size={16} /> I installed it — Check</Button>
        </div>
        <div className="permission-gate-secondary">
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          <button className="ghost" onClick={onClose}>Not now</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
      </>
    );
  } else if (state === 'device-settings' && isLocation) {
    heading = 'Location services are off';
    lede = 'This phone returned no location fix. On OPPO, Vivo and newer Android devices, the browser can have site access while Android still blocks the device-level location service:';
    body = (
      <>
        <ol className="ios-install-steps permission-gate-steps">
          {permissionSteps(browser, 'location').map(step => <li key={step}>{step}</li>)}
        </ol>
        {checkFailed && <div className="permission-gate-warn"><p>Location is still unavailable. Turn on Location for the app and come back, then tap <strong>Try again</strong>.</p></div>}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions"><Button onClick={check} loading={busy}><Check size={16} /> I turned it on — Try again</Button></div>
        <div className="permission-gate-secondary">
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          <button className="ghost" onClick={onClose}>Not now</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
      </>
    );
  } else if (state === 'denied') {
    heading = isLocation ? 'Location is blocked' : 'Alerts are blocked';
    lede = `Your browser only asks once, so this has to be switched back on in ${label}. It takes about 15 seconds:`;
    body = (
      <>
        <ol className="ios-install-steps permission-gate-steps">
          {permissionSteps(browser, isLocation ? 'location' : 'notifications').map(step => <li key={step}>{step}</li>)}
        </ol>
        {!isLocation && (
          <>
            <p className="permission-help-note">{buzzerHint(browser)}</p>
            <button type="button" className="permission-help-link" onClick={() => setExtraHelp(help => !help)}>
              {extraHelp ? 'Hide extra help' : 'Still blocked? Extra help'}
            </button>
            {extraHelp && (
              <div className="permission-gate-warn">
                <p>
                  The site must be exactly <strong>{siteHost()}</strong> and the setting must be <strong>Notifications</strong> — not Location.{androidAppNotificationHint(browser)} A reload also helps some browsers.
                </p>
              </div>
            )}
          </>
        )}
        {checkFailed && (
          <div className="permission-gate-warn">
            <p>Still off. Switch {permissionName} back on for <strong>{siteHost()}</strong>, then tap <strong>Try again</strong>. A reload helps on some browsers.</p>
          </div>
        )}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          <Button onClick={check} loading={busy}><Check size={16} /> I allowed it — Try again</Button>
        </div>
        <div className="permission-gate-secondary">
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          <button className="ghost" onClick={onClose}>Not now</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
      </>
    );
  } else if (state === 'needs-permission') {
    body = (
      <>
        <div className="permission-gate-benefits">
          {isLocation ? (
            <>
              <span><MapPin size={14} /> Nearest salons first, with real distances</span>
              <span><ShieldCheck size={14} /> Used only while you use the app — never stored on a map</span>
            </>
          ) : (
            <>
              <span><BellRing size={14} /> Booking requests and confirmations reach you instantly — even in the background</span>
              <span><Volume2 size={14} /> Buzzer sound + vibration for time-critical alerts</span>
              <span><Smartphone size={14} /> {buzzerHint(browser)}</span>
            </>
          )}
        </div>
        {checkFailed && !isLocation && (
          <div className="permission-gate-warn">
            <p>Still waiting for your answer — tap <strong>Allow notifications</strong> below and choose <strong>Allow</strong> in the browser popup. If no popup appears, reload this page and tap once more.</p>
          </div>
        )}
        {!isLocation && locationNote && <p className="permission-help-note" role="status">{locationNote}</p>}
        <div className="permission-gate-actions">
          {canOfferLocation ? (
            <Button onClick={() => allow({ alsoLocation: true })} loading={busy}>
              <Bell size={16} /> Allow notifications + location
            </Button>
          ) : (
            <Button onClick={allow} loading={busy}>
              {isLocation ? <MapPin size={16} /> : <Bell size={16} />} {isLocation ? 'Allow location' : 'Allow notifications'}
            </Button>
          )}
        </div>
        <div className="permission-gate-secondary">
          {canOfferLocation && (
            <button className="ghost" onClick={allow} disabled={busy}><Bell size={14} /> Notifications only</button>
          )}
          {!isLocation && <button className="ghost" onClick={check} disabled={busy}><RefreshCw size={14} /> Check again</button>}
          <button className="ghost" onClick={onClose}>Not now</button>
        </div>
      </>
    );
  } else if (state === 'finishing') {
    heading = 'Alerts are allowed — finishing setup';
    lede = 'Your browser has allowed notifications. My Naai is finishing the last step for this device, and it keeps trying by itself — there is nothing to change in your settings.';
    body = (
      <>
        {/* The one tap that granted notifications also asked for location; if it
            moved the sheet to this state, the customer still needs to hear how
            that second prompt went. */}
        {!isLocation && locationNote && <p className="permission-help-note" role="status">{locationNote}</p>}
        {reason && <p className="permission-help-note">{reason}</p>}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          <Button onClick={check} loading={busy}><RefreshCw size={16} /> Try again</Button>
        </div>
        <div className="permission-gate-secondary">
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          {!isLocation && (
            <button className="ghost" onClick={copySupportReport} disabled={reportBusy}>
              <Copy size={14} /> {reportBusy ? 'Copying…' : reportCopied ? 'Copied' : 'Copy report'}
            </button>
          )}
          <button className="ghost" onClick={onClose}>Not now</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
        {reportBlock}
      </>
    );
  } else if (state === 'unconfigured') {
    // Nothing on this device can change this state: the build shipped without
    // the alert configuration, so no permission tap can mint a device token.
    // The sheet therefore has one job — say that once, in plain words, and stop
    // asking the customer to try harder. "Check again" only re-reads the same
    // build flag, so the primary action here retries the sign-in that was
    // interrupted instead; that is the one thing that can succeed, the moment a
    // correctly configured build is live.
    heading = 'Alerts are not switched on yet';
    lede = 'This build of My Naai cannot set up booking alerts yet. Your browser and this phone are fine — nothing you tap on this device can finish the setup.';
    body = (
      <>
        <div className="permission-gate-warn">
          <p>
            {required
              ? <>Sign-in needs an alert key that this build cannot create. If this is the live site, it was deployed without the alert settings — reopen it in a minute in case the new build has just gone out. If it still refuses, call <a href="tel:8380017393">8380017393</a> and we will let you in.</>
              : <>The notification permission you may have allowed is kept for this device. Alerts start working by themselves as soon as the build is updated — nothing else to do here.</>}
          </p>
        </div>
        {reason && <p className="permission-help-note">{reason}</p>}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          {required
            ? <Button onClick={() => { (onRetry || onGranted || onClose)?.(); }}><RefreshCw size={16} /> Try signing in again</Button>
            : <Button onClick={check} loading={busy}><RefreshCw size={16} /> Check again</Button>}
        </div>
        <div className="permission-gate-secondary">
          {!isLocation && (
            <button className="ghost" onClick={copySupportReport} disabled={reportBusy}>
              <Copy size={14} /> {reportBusy ? 'Copying…' : reportCopied ? 'Copied' : 'Copy report'}
            </button>
          )}
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          <button className="ghost" onClick={onClose}>{required ? 'Close' : 'Not now'}</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
        {reportBlock}
      </>
    );
  } else if (state === 'unsupported') {
    const inApp = detectInAppBrowser();
    heading = isLocation ? 'Location is not available' : 'This browser cannot receive alerts';
    lede = isLocation
      ? 'This browser or device has no location service My Naai can use. You can still browse and book — distances just stay hidden.'
      : inApp
        ? `This page is open inside ${inApp === 'an app' ? 'another app' : inApp}’s built-in browser, which cannot receive web booking alerts. Your bookings still work — open My Naai in Chrome or Safari to hear the buzzer.`
        : `${label} on this device cannot receive web booking alerts. Your bookings still work — you just will not hear the buzzer here.`;
    body = (
      <>
        {!isLocation && (
          <ol className="ios-install-steps permission-gate-steps">
            {inApp ? <li>Tap the <strong>⋮</strong> (or <strong>⋯</strong>) menu and choose <strong>Open in browser</strong>.</li> : null}
            <li>On Android or desktop, open My Naai in <strong>Chrome, Edge or Samsung Internet</strong>.</li>
            <li>On iPhone, open My Naai in <strong>Safari → Share → Add to Home Screen</strong>, then sign in from the Home Screen app.</li>
            <li>Tap <strong>Turn on alerts</strong> there and choose <strong>Allow</strong>.</li>
          </ol>
        )}
        {reason && <p className="permission-help-note">{reason}</p>}
        {checkFailed && lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          <Button onClick={check} loading={busy}><RefreshCw size={16} /> Check again</Button>
        </div>
        <div className="permission-gate-secondary">
          {!isLocation && (
            <button className="ghost" onClick={copySupportReport} disabled={reportBusy}>
              <Copy size={14} /> {reportBusy ? 'Copying…' : reportCopied ? 'Copied' : 'Copy report'}
            </button>
          )}
          <button className="ghost" onClick={onClose}>Got it</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
        {reportBlock}
      </>
    );
  } else if (state === 'enabled' || state === 'granted') {
    heading = isLocation ? 'Location is on' : 'Alerts are on';
    lede = isLocation
      ? 'Location is on — salons are sorted by distance for you.'
      : 'Booking alerts are on for this device. Booking requests, confirmations, delay updates and the buzzer will reach you.';
    body = (
      <>
        <div className="permission-gate-actions">
          <Button onClick={onClose}><Check size={16} /> Got it</Button>
        </div>
      </>
    );
  } else {
    heading = 'One more tap';
    lede = 'The last step of the alert setup did not finish on this device. Try once more — it usually works on the second try.';
    body = (
      <>
        {reason && <p className="permission-help-note">{reason}</p>}
        {lastCheckedLine && <p className="permission-help-note">{lastCheckedLine}</p>}
        <div className="permission-gate-actions">
          <Button onClick={check} loading={busy}><RefreshCw size={16} /> Try again</Button>
        </div>
        <div className="permission-gate-secondary">
          {!isLocation && (
            <button className="ghost" onClick={copySupportReport} disabled={reportBusy}>
              <Copy size={14} /> {reportBusy ? 'Copying…' : reportCopied ? 'Copied' : 'Copy report'}
            </button>
          )}
          <button className="ghost" onClick={() => window.location.reload()}><RotateCw size={14} /> Reload</button>
          <button className="ghost" onClick={onClose}>Not now</button>
          <a className="ghost" href="tel:8380017393"><Phone size={14} /> Call support</a>
        </div>
        {reportBlock}
      </>
    );
  }

  return (
    <div className="permission-gate-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="permission-gate-sheet" role="dialog" aria-modal="true" aria-label={isLocation ? 'Location permission' : 'Notification permission'}>
        <span className="permission-gate-grip" />
        <div className="permission-gate-icon">
          {needsInstall ? <Smartphone size={26} /> : isLocation ? <MapPin size={26} /> : state === 'denied' ? <Settings size={26} /> : <BellRing size={26} />}
        </div>
        {!embeddedGate && <span className="permission-gate-browser">{isLocation ? <MapPin size={12} /> : <Bell size={12} />} {label}</span>}
        <h2>{heading}</h2>
        {lede && <p className="permission-gate-lede">{lede}</p>}
        {required && !needsInstall && !embeddedGate && state !== 'unconfigured' && (
          <p className="permission-gate-required"><CircleAlert size={14} /> Sign-in on this device has to finish with alerts on — it is how bookings reach you.</p>
        )}
        {body}
        {!isLocation && !embeddedGate && state !== 'unconfigured' && (
          <p className="permission-gate-note">
            Trouble turning alerts on? Call <a href="tel:8380017393">8380017393</a> and we will do it with you.
          </p>
        )}
      </div>
    </div>
  );
}

// Compact "turn alerts on" card for the salon registration steps. Same one-tap
// contract as the login card, without the location row.
export function NotificationSetupCard({ compact = false, onEnabled }) {
  const [status, setStatus] = useState('checking');
  const [busy, setBusy] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [reason, setReason] = useState('');
  const onEnabledRef = useRef(onEnabled);
  onEnabledRef.current = onEnabled;

  const inspect = useCallback(async () => {
    if (!isPushConfigured()) { setStatus('unconfigured'); return; }
    try {
      const result = await getPushStatus();
      setStatus(result.state);
      setReason(result.reason || '');
      if (result.state === 'enabled' && result.token) onEnabledRef.current?.(result.token);
    } catch (error) {
      console.debug(getErrorMessage(error, 'Could not check notification status.'));
      setStatus('unavailable');
    }
  }, []);

  useEffect(() => { inspect(); }, [inspect]);
  useEffect(() => watchNotificationPermission(() => { inspect(); }), [inspect]);
  useEffect(() => {
    const recheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      inspect();
    };
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('focus', recheck);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [inspect]);

  const enable = async () => {
    setBusy(true);
    try {
      const permission = await requestNotifications();
      if (permission === 'granted') {
        // Permission granted: bank it, then finish our side (the device token)
        // without asking the salon owner for anything else. A token that lands
        // later arrives through `mynaai:push-token`.
        setStatus('checking');
        const token = await getPushToken({ requestPermission: false });
        if (token) onEnabledRef.current?.(token);
        await inspect();
        if (!token) setHelpOpen(true);
        return;
      }
      await inspect();
      if (permission === 'denied') setHelpOpen(true);
    } finally {
      setBusy(false);
    }
  };

  // A token that finishes in the background (lib/push.js retries) completes this
  // card by itself — the salon owner does not have to tap anything.
  useEffect(() => {
    const onToken = event => {
      const token = event?.detail?.token;
      if (token) onEnabledRef.current?.(token);
      inspect();
    };
    window.addEventListener('mynaai:push-token', onToken);
    return () => window.removeEventListener('mynaai:push-token', onToken);
  }, [inspect]);

  if (!isPushConfigured() || ['checking', 'unconfigured', 'enabled'].includes(status)) return null;
  const blocked = status === 'denied';
  const unavailable = status === 'unavailable' || status === 'unsupported';
  return (
    <section className={cx('push-setup-card', compact && 'push-setup-compact', unavailable && 'push-setup-retry')} aria-live="polite">
      <span className="push-setup-icon"><Bell size={compact ? 15 : 18} /></span>
      <div className="push-setup-copy">
        <strong>{blocked ? 'Booking alerts are blocked' : unavailable ? 'Alerts allowed — finishing setup' : 'Turn on booking alerts'}</strong>
        <p>{blocked
          ? `Allow Notifications for ${siteHost()} in ${browserLabel(detectBrowser())} — three taps, then Check again.`
          : unavailable ? (reason || 'Notifications are on for this device. My Naai is finishing the last step — this usually completes by itself.') : 'Booking requests, confirmations and the buzzer reach you only with alerts on.'}</p>
      </div>
      <div className="push-setup-actions">
        <Button size="small" onClick={blocked ? () => setHelpOpen(true) : enable} loading={busy}>
          {blocked ? <><Settings size={13} /> How to allow</> : unavailable ? <><RefreshCw size={13} /> Try again</> : <><Bell size={13} /> Allow alerts</>}
        </Button>
        {blocked && <button type="button" className="permission-help-link" onClick={enable}>Check again</button>}
      </div>
      <PermissionSheet
        open={helpOpen}
        state={blocked ? 'denied' : unavailable ? 'unavailable' : 'needs-permission'}
        onClose={() => { setHelpOpen(false); inspect(); }}
        onGranted={token => { if (token) onEnabledRef.current?.(token); }}
      />
    </section>
  );
}

// ── Install guides ───────────────────────────────────────────────────────────
// The guide has to render at the BODY, not where the button lives.
//
// Reported: "when we click on install button it is showing 'Got it' on top and
// getting stuck." The install pill sits in the top bar, and `.site-navbar` /
// `.mobile-shell-bar` carry `backdrop-filter` — which makes the bar the
// containing block for `position: fixed` descendants. The guide's full-screen
// backdrop was therefore clipped to the bar itself: a 56px strip with the
// "Got it" button poking out of the top of the page, over a body whose scroll
// had been locked. Portalled, the same modal covers the window like every other
// one, and closing it releases the page.
function InstallGuideModal(props) {
  const [host, setHost] = useState(null);
  useEffect(() => { setHost(document.body); }, []);
  if (!host) return null;
  return createPortal(<Modal {...props} />, host);
}

export function IosInstallHelp({ open, onClose, note = '' }) {
  return (
    <InstallGuideModal open={open} onClose={onClose} title="Install My Naai on iPhone" footer={<Button onClick={onClose}>Got it</Button>}>
      {note && <p className="install-fallback-note">{note}</p>}
      <p className="modal-lede">iPhone only allows web notifications after My Naai is added to your Home Screen. It takes a few seconds:</p>
      <ol className="ios-install-steps">
        <li>In Safari, tap the <strong>Share</strong> button (the square with an arrow) at the bottom of the screen.</li>
        <li>Scroll the menu and choose <strong>Add to Home Screen</strong>.</li>
        <li>Tap <strong>Add</strong>, then open <strong>My Naai</strong> from your Home Screen.</li>
        <li>Tap <strong>Allow alerts</strong> and choose <strong>Allow</strong> when asked.</li>
      </ol>
      <p className="permission-help-note">Once installed, notifications and the buzzer work in the background just like the mobile app — on Safari and Chrome on iOS when opened from the Home Screen.</p>
    </InstallGuideModal>
  );
}

const INSTALL_STEPS = {
  'chrome-android': [
    <>Tap the <strong>⋮ menu</strong> (top right).</>,
    <>Tap <strong>Add to Home screen</strong> (or <strong>Install app</strong>).</>,
    <>Tap <strong>Add</strong> — done.</>,
  ],
  samsung: [
    <>Tap the <strong>≡ menu</strong> (bottom right).</>,
    <>Tap <strong>Add page to</strong> → <strong>Home screen</strong>.</>,
    <>Tap <strong>Add</strong> — done.</>,
  ],
  firefox: [
    <>Tap the <strong>⋮ menu</strong>.</>,
    <>Tap <strong>Install</strong> (or <strong>Add to Home screen</strong>).</>,
    <>Tap <strong>Add</strong> — done.</>,
  ],
  edge: [
    <>Tap the <strong>menu</strong> at the bottom.</>,
    <>Tap <strong>Add to phone</strong> → <strong>Home screen</strong>.</>,
    <>Tap <strong>Add</strong> — done.</>,
  ],
  opera: [
    <>Tap the <strong>menu</strong>.</>,
    <>Tap <strong>Home screen</strong>.</>,
    <>Tap <strong>Add</strong> — done.</>,
  ],
  'chrome-desktop': [
    <>Click the <strong>install icon</strong> at the right of the address bar — or the <strong>⋮ menu</strong> → <strong>Save &amp; share / Install My Naai</strong>.</>,
    <>Click <strong>Install</strong> — done.</>,
  ],
  'safari-desktop': [
    <>Choose <strong>File → Add to Dock</strong> (macOS Sonoma or later).</>,
  ],
  other: [
    <>Open the <strong>browser menu</strong>.</>,
    <>Choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</>,
  ],
};

export function InstallStepsHelp({ open, onClose, note = '' }) {
  const browser = detectBrowser();
  const steps = INSTALL_STEPS[browser] || INSTALL_STEPS.other;
  return (
    <InstallGuideModal open={open} onClose={onClose} title="Install My Naai" footer={<Button onClick={onClose}>Got it</Button>}>
      {note && <p className="install-fallback-note">{note}</p>}
      <p className="modal-lede">A few taps in {browserLabel(browser)}:</p>
      <ol className="ios-install-steps install-steps">{steps.map((step, index) => <li key={`${browser}-${index + 1}`}>{step}</li>)}</ol>
      <p className="permission-help-note">Once installed: full-screen app, one-tap launch, and booking alerts with the buzzer even when the browser is closed.</p>
    </InstallGuideModal>
  );
}

// One install control for every surface — the login/guest pill, the sidebar
// row and the hamburger menu entry — so no surface can be the one that does
// nothing. The flow it guarantees:
//
//   tap → the browser's own install dialog, if this device still has one;
//       → otherwise (and after a spent/failed prompt) the step-by-step guide
//         for the browser in use, with a note saying why it opened.
//
// The button shows "Opening…" the moment it is tapped, so a slow or missing
// native dialog can never look like a frozen page. A dismissed dialog is
// respected silently; an installed app stops offering to install itself.
export function InstallControl({
  variant = 'pill', // 'pill' | 'sidebar' | 'menu'
  className = '',
  label = null,
  onInstalled = null,
  // Called first, so a menu that hosts the control can close itself before the
  // install dialog (or the guide) appears over it.
  onActivate = null,
}) {
  const [guideOpen, setGuideOpen] = useState(false);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [installed, setInstalled] = useState(() => isInstalled());

  useEffect(() => {
    const check = () => setInstalled(isInstalled());
    window.addEventListener('pwa-installed', check);
    window.addEventListener('appinstalled', check);
    return () => {
      window.removeEventListener('pwa-installed', check);
      window.removeEventListener('appinstalled', check);
    };
  }, []);

  if (installed) return null;

  const start = async () => {
    if (pending) return;
    onActivate?.();
    setNote('');
    // No usable prompt: go straight to the manual steps instead of a tap that
    // appears to do nothing.
    if (!hasInstallPrompt()) {
      setGuideOpen(true);
      return;
    }
    setPending(true);
    const result = await requestInstall();
    setPending(false);
    if (result === INSTALL_RESULT.ACCEPTED) {
      setInstalled(true);
      onInstalled?.();
      return;
    }
    // The user closed the browser's dialog on purpose — do not nag.
    if (result === INSTALL_RESULT.DISMISSED) return;
    setNote(result === INSTALL_RESULT.TIMEOUT
      ? 'Your browser did not open the install dialog. You can still add My Naai by hand:'
      : '');
    setGuideOpen(true);
  };

  const iosGuide = isIosDevice() && !isIosPwaInstalled();
  const text = label || (variant === 'pill' ? 'Install app' : 'Install My Naai');
  const content = pending
    ? <><Spinner size={variant === 'menu' ? 16 : 14} /> Opening…</>
    : <><Download size={variant === 'menu' ? 18 : variant === 'sidebar' ? 16 : 14} /> {text}</>;

  const button = variant === 'sidebar'
    ? <button type="button" className={cx('install-side-button', className)} onClick={start} disabled={pending} aria-busy={pending || undefined}>{content}</button>
    : variant === 'menu'
      ? <button type="button" className={className} onClick={start} disabled={pending} aria-busy={pending || undefined}>{content}</button>
      : <button type="button" className={cx('install-auth-button install-login-button', className)} onClick={start} disabled={pending} aria-busy={pending || undefined}>{content}</button>;

  return (
    <>
      {button}
      {iosGuide
        ? <IosInstallHelp open={guideOpen} onClose={() => setGuideOpen(false)} note={note} />
        : <InstallStepsHelp open={guideOpen} onClose={() => setGuideOpen(false)} note={note} />}
    </>
  );
}

// Back-compat name for the pill used on the login, guest and registration
// screens; the flow itself is InstallControl's.
export function InstallAppButton({ onInstall = null, className = '' }) {
  return <InstallControl variant="pill" className={className} onInstalled={onInstall} />;
}
