import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getSalonGender, setSalonGender, subscribeToSalonGender } from './salonGender';

// The app's Male / Female pill lives in the TOP BAR while the list it filters is
// the home screen's: two components that are not parent and child. The choice
// lives in this store — one value, two controls, and a reload keeps it.
describe('the salon gender store', () => {
  beforeEach(() => {
    window.localStorage.clear();
    setSalonGender('male');
  });

  it('stores the choice and persists it for the next visit', () => {
    expect(getSalonGender()).toBe('male');
    setSalonGender('female');
    expect(getSalonGender()).toBe('female');
    expect(window.localStorage.getItem('mynaaiSalonGender')).toBe('female');
  });

  it('tells every subscriber, and only when the value really changed', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToSalonGender(listener);

    setSalonGender('female');
    expect(listener).toHaveBeenCalledTimes(1);

    // Same value again: nothing to redraw.
    setSalonGender('female');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setSalonGender('male');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('treats anything that is not female as male', () => {
    setSalonGender('female');
    setSalonGender('unisex');
    expect(getSalonGender()).toBe('male');
    expect(window.localStorage.getItem('mynaaiSalonGender')).toBe('male');
  });
});
