// The one-line note the login page shows when the app sends you there.
//
// "when user are not login and go to add to card and purchase that time we
// show the signing related info and modal, instead of modal redirect to login
// page and just show small info to login" — so the shop no longer opens a
// dialog. It sends the visitor to the real login page and leaves a sentence in
// sessionStorage for it to read; the page shows it in the same small notice
// strip it uses for every other "here is why you are here" line, and clears it
// after the first render so it never reappears on a later visit.
//
// Its own module because both App.jsx (which renders the login page) and the
// shop screens need it, and importing App.jsx from a shop screen would create
// an import cycle.
export const RELOGIN_NOTICE_KEY = 'mynaai:relogin-notice';

export function stashLoginNotice(text) {
  const value = String(text || '').trim();
  if (!value) return;
  try { sessionStorage.setItem(RELOGIN_NOTICE_KEY, value); } catch { /* private mode */ }
}

// Read without clearing: a React render can happen twice (StrictMode), and the
// first render must not eat the note the second one is about to draw.
export function peekLoginNotice() {
  try { return sessionStorage.getItem(RELOGIN_NOTICE_KEY) || ''; } catch { return ''; }
}

export function clearLoginNotice() {
  try { sessionStorage.removeItem(RELOGIN_NOTICE_KEY); } catch { /* private mode */ }
}

export function takeLoginNotice() {
  const value = peekLoginNotice();
  if (value) clearLoginNotice();
  return value;
}
