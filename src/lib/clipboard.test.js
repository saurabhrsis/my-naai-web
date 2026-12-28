import { describe, it, expect, vi, afterEach } from 'vitest';
import { copyTextToClipboard } from './clipboard';

// The "copy" taps in the app (a salon page link, a notification report) must
// never be a dead press. The async clipboard is refused on plain HTTP, inside a
// sandboxed iframe, and in older Safari, so the legacy textarea path is not
// optional — and neither is cleaning up the field it appends.
describe('copyTextToClipboard', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    delete navigator.clipboard;
    delete document.execCommand;
  });

  it('writes through the async clipboard when the browser allows it', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyTextToClipboard('https://mynaai.in/salon/abc')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('https://mynaai.in/salon/abc');
    // Nothing was drawn for the fallback.
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back to execCommand when the clipboard API is missing', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    const exec = vi.fn(() => true);
    document.execCommand = exec;

    await expect(copyTextToClipboard('https://mynaai.in/salon/abc')).resolves.toBe(true);
    expect(exec).toHaveBeenCalledWith('copy');
    // The temporary field is removed whatever happened.
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('falls back when the clipboard API exists but refuses the write', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    document.execCommand = vi.fn(() => true);

    await expect(copyTextToClipboard('https://mynaai.in/salon/abc')).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });

  it('reports a refusal instead of pretending, and leaves no field behind', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = () => { throw new Error('blocked'); };

    await expect(copyTextToClipboard('https://mynaai.in/salon/abc')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });

  it('treats execCommand returning false as a refusal', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    document.execCommand = () => false;

    await expect(copyTextToClipboard('https://mynaai.in/salon/abc')).resolves.toBe(false);
  });

  it('never touches the DOM for an empty value', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyTextToClipboard('')).resolves.toBe(false);
    await expect(copyTextToClipboard(null)).resolves.toBe(false);
    expect(writeText).not.toHaveBeenCalled();
  });
});
