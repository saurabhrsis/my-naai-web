// Copying a link, in the order the browsers allow it.
//
// The async Clipboard API is the only way to write without a visible field, but
// it is refused in more places than it is allowed: a page served over plain
// HTTP (which the app's own LAN preview is), an iframe without the
// `clipboard-write` permission, or Safari before a user gesture has been
// counted. The old code repeated a `textarea` + `execCommand('copy')` fallback
// in each screen that copied something; this is that fallback, in one place, so
// a new "copy" button cannot forget it and leave the guest with a dead tap.
//
// No dialogs: a block that cannot be worked around is reported by the caller
// (a toast that shows the text), never by `alert`.
export async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch { /* blocked — fall through to the legacy path */ }
  let field = null;
  try {
    field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.top = '-1000px';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    // `execCommand` returns false rather than throwing when the browser refuses,
    // so it is the return value that decides whether the copy happened.
    return document.execCommand('copy') !== false;
  } catch {
    return false;
  } finally {
    // The field is taken away on the refusal path too: a thrown `execCommand`
    // used to leave an invisible textarea in the document for the rest of the
    // session, and on iOS that is a focused field the page scrolls to.
    field?.remove();
  }
}
