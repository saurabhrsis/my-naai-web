// Dev-server module versioning.
//
// Why this exists: Vite's dev server serves transformed modules straight from
// disk, and a browser (or the preview proxy in front of it) that keeps one of
// those responses while the file has since changed renders an old module next
// to a new importer — the "module does not provide an export named …" blank
// page. Tagging every module URL with the dev-server's process token makes a
// cached copy from a previous process impossible to match: the URL changed.
//
// The catch, and the reason this file is a module with its own tests: the tag
// has to be added to EVERY specifier, including relative ones.
//
// The graph mixes both forms — `./components/ConfirmDialog` in App.jsx and
// `/src/components/ConfirmDialog.jsx` once Vite's import analysis has run for
// another importer. Versioning only the absolute form left the same file
// reachable at two URLs, the browser evaluated it twice, and every module-level
// `createContext()` in it existed twice. `ConfirmProvider` then populated a
// context that no consumer could read: `useConfirm()` fell through to its
// "outside the provider" branch, answered `false`, and every confirmation in
// the app became a silent no-op — reported as "Salon logout is not working"
// (the tap produced no dialog and no sign-out).
//
// Appending the same query to relative specifiers means the browser resolves
// both forms to one absolute URL (`/src/x.jsx?v=…`), so each module is
// evaluated exactly once.

// `"…"`, `'…'` or `(…)` — an import specifier or a dynamic `import(...)`.
// The path is either root-relative into src (`/src/…`) or relative (`./…`,
// `../…`); bare package names and absolute URLs are left alone.
export const DEV_MODULE_SPEC = /(["'(])((?:\/{1,2}src[^"'()]*?)|(?:\.{1,2}\/)[^"'()\s]*?)(\?[^"']*)?(?=["'`])/g;

// Bump the `?v=` token on every module specifier that does not already carry
// this process's token. Idempotent: running it twice changes nothing.
export function versionDevSpecifiers(code, version) {
  if (typeof code !== 'string' || !code || !version) return code;
  return code.replace(DEV_MODULE_SPEC, (match, open, path, query) => {
    if (/(^|[?&])v=[a-z0-9]+$/.test(query || '')) return match;
    return open + path + (query ? `${query}&v=${version}` : `?v=${version}`);
  });
}

// The files the transform may rewrite: JavaScript-shaped modules only. A CSS
// `url("./photo.png")` has to keep pointing at the file itself, not at a
// versioned query string.
export function isVersionableModuleId(id = '') {
  return /\.(m?jsx?|tsx?)$/.test(String(id).split('?')[0]);
}
