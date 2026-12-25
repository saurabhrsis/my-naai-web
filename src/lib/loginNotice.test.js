import { afterEach, describe, expect, it } from 'vitest';
import {
  RELOGIN_NOTICE_KEY,
  clearLoginNotice,
  peekLoginNotice,
  stashLoginNotice,
  takeLoginNotice,
} from './loginNotice';

describe('the one-line note the login page shows', () => {
  afterEach(() => sessionStorage.clear());

  it('stashes, peeks without eating the note, then clears it', () => {
    stashLoginNotice('  Sign in to place this order  ');
    // Peek twice: a React render can happen twice and both must see it.
    expect(peekLoginNotice()).toBe('Sign in to place this order');
    expect(peekLoginNotice()).toBe('Sign in to place this order');
    clearLoginNotice();
    expect(peekLoginNotice()).toBe('');
  });

  it('ignores an empty note instead of leaving a blank strip behind', () => {
    stashLoginNotice('   ');
    expect(sessionStorage.getItem(RELOGIN_NOTICE_KEY)).toBeNull();
  });

  it('takes the note once, so it never reappears on a later visit', () => {
    stashLoginNotice('Sign in to place this order');
    expect(takeLoginNotice()).toBe('Sign in to place this order');
    expect(takeLoginNotice()).toBe('');
  });
});
