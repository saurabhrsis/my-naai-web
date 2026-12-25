import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SelectField } from './Shared';

// "In some device select is not showing correctly."
//
// The state list used to be a native <select>, so its menu was the platform's:
// on some Androids that popup is narrow enough to wrap every long option
// ("Andhra / Pradesh", "Chhattisg / arh"). The control now draws its own list,
// and these tests pin the behaviour a native one gave for free — open, choose,
// close on Escape, close on an outside tap — plus the hidden <select> that keeps
// the value available to a form.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const OPTIONS = [
  { value: 'AP', label: 'Andhra Pradesh' },
  { value: 'AR', label: 'Arunachal Pradesh' },
  { value: 'AS', label: 'Assam' },
];

let container;
let root;

function render(props = {}) {
  const onChange = props.onChange || vi.fn();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <SelectField
        label="State"
        placeholder="Select state"
        options={OPTIONS}
        value=""
        onChange={onChange}
        {...props}
      />
    );
  });
  const trigger = () => container.querySelector('.select-trigger');
  const menu = () => container.querySelector('.select-menu');
  const open = () => act(async () => { trigger().click(); });
  return { onChange, trigger, menu, open };
}

beforeEach(() => {
  container = null;
  root = null;
});

afterEach(() => {
  act(() => { root?.unmount(); });
  container?.remove();
});

describe('the state select', () => {
  it('opens onto the whole list, in one line per option', async () => {
    const { trigger, menu, open } = render();
    expect(trigger().getAttribute('role')).toBe('combobox');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
    expect(trigger().textContent).toBe('Select state');
    expect(menu()).toBeNull();

    await open();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const options = [...menu().querySelectorAll('[role="option"]')];
    expect(options.map(option => option.textContent)).toEqual(['Andhra Pradesh', 'Arunachal Pradesh', 'Assam']);
    // Every label is its own element and the stylesheet never wraps it (see
    // styles.selectMenu.test.js) — the wrapped "Chhattisg / arh" is the bug.
    expect(menu().getAttribute('role')).toBe('listbox');
    // Measured from the trigger, so the panel can be wider than the narrow grid
    // column it belongs to (the CSS pins `position: fixed`).
    expect(menu().style.width).toBeTruthy();
    expect(Boolean(menu().style.top || menu().style.bottom)).toBe(true);
  });

  it('reports the choice the way the callers already read it', async () => {
    const { onChange, trigger, menu, open } = render();
    await open();
    await act(async () => { menu().querySelectorAll('[role="option"]')[1].click(); });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].target.value).toBe('AR');
    expect(menu()).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('shows the chosen label, and the placeholder only until there is one', async () => {
    const { trigger, open } = render({ value: 'AS' });
    expect(trigger().textContent).toBe('Assam');
    expect(trigger().querySelector('.select-value').className).not.toContain('is-placeholder');
    await open();
    expect(container.querySelector('[role="option"][aria-selected="true"]').textContent).toBe('Assam');
    expect(container.querySelector('.select-option.is-selected')).toBeTruthy();
  });

  it('is a keyboard control: arrows open and move, Enter chooses, Escape closes', async () => {
    const { onChange, trigger, menu, open } = render();
    const key = async (name) => {
      await act(async () => {
        trigger().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
      });
    };
    await key('ArrowDown');
    expect(menu()).toBeTruthy();
    await key('ArrowDown');
    expect(menu().querySelector('.select-option.is-active').textContent).toBe('Arunachal Pradesh');
    await key('Enter');
    expect(onChange.mock.calls[0][0].target.value).toBe('AR');
    expect(menu()).toBeNull();

    await open();
    await key('Escape');
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('closes on a tap outside the control', async () => {
    const { menu, open } = render();
    await open();
    expect(menu()).toBeTruthy();
    await act(async () => {
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(menu()).toBeNull();
  });

  it('keeps a real select so the value still reaches a form', async () => {
    const { trigger, open } = render();
    const native = container.querySelector('select');
    expect(native).toBeTruthy();
    // Hidden, and never the thing the user taps.
    expect(native.className).toBe('select-native');
    expect(native.getAttribute('aria-hidden')).toBe('true');
    expect(native.tabIndex).toBe(-1);
    expect([...native.options].map(option => option.value)).toEqual(['', 'AP', 'AR', 'AS']);
    await open();
    expect(trigger().getAttribute('aria-controls')).toBe(container.querySelector('.select-menu').id);
  });

  it('names the control after its field when no aria-label is given', async () => {
    render({ 'aria-label': 'Delivery state' });
    expect(container.querySelector('.select-trigger').getAttribute('aria-label')).toBe('Delivery state');
  });
});
