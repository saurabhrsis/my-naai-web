import { useSyncExternalStore } from 'react';

// Which salons the home list is for: male or female.
//
// The app puts the Male / Female pill in its TOP BAR, above the search field,
// and the same choice filters the list underneath. The website used to keep the
// state inside the home screen, so the only place the pill could live was the
// search row. In the app the two are on different lines — the search field is
// full width — so the state has to outlive one component.
//
// A tiny external store, not a context: the top bar is rendered by the shell
// (App.jsx) and the list by the home screen, they are not parent and child, and
// the value survives a tab switch the way the app's does. localStorage keeps it
// across a reload, so the choice does not reset every time the site is opened.
const KEY = 'mynaaiSalonGender';
const listeners = new Set();
let current = null;

const normalise = value => (value === 'female' ? 'female' : 'male');

function readStored() {
  try {
    return normalise(window.localStorage.getItem(KEY));
  } catch {
    return 'male';
  }
}

export function getSalonGender() {
  if (current === null) current = readStored();
  return current;
}

export function setSalonGender(next) {
  const value = normalise(next);
  if (value === getSalonGender()) return;
  current = value;
  try { window.localStorage.setItem(KEY, value); } catch { /* private mode */ }
  listeners.forEach(listener => listener());
}

export function subscribeToSalonGender(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// `useSyncExternalStore` so the top bar and the list re-render together, and so
// a second tab's change arrives here too (the storage event is not wired — the
// app is single-tab-first and this store is the one source of truth in it).
export function useSalonGender() {
  return [useSyncExternalStore(subscribeToSalonGender, getSalonGender, getSalonGender), setSalonGender];
}
