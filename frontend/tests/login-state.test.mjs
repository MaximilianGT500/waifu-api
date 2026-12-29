import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { consumeOAuthState, createOAuthState } from '../src/services/tokenStorage.ts';

class FakeStorage {
    getItem(key) { return Object.hasOwn(this, key) ? this[key] : null; }
    setItem(key, value) { this[key] = String(value); }
    removeItem(key) { delete this[key]; }
}

const useStorage = (storage) => Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
const states = () => Object.keys(localStorage).filter((key) => key.startsWith('login_state:'));

beforeEach(() => useStorage(new FakeStorage()));

test('a login state works exactly once', () => {
    const state = createOAuthState();
    assert.match(state, /^[0-9a-f]{64}$/);
    assert.equal(consumeOAuthState('0'.repeat(64)), false);
    assert.equal(consumeOAuthState(state), true);
    assert.equal(consumeOAuthState(state), false);
});

test('invalid states never touch the storage', () => {
    localStorage.setItem('token', String(Date.now()));
    for (const state of [null, '', 'token', '__proto__', '../token']) assert.equal(consumeOAuthState(state), false);
    assert.ok(localStorage.getItem('token'));
});

test('states expire after ten minutes', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
    const state = createOAuthState();
    const other = createOAuthState();
    t.mock.timers.tick(9 * 60_000);
    assert.equal(consumeOAuthState(state), true);
    t.mock.timers.tick(60_000);
    assert.equal(consumeOAuthState(other), false);
});

test('logins in several tabs stay valid, the oldest go first', (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
    localStorage.setItem('oauth_states', '[]');
    const started = Array.from({ length: 7 }, () => { t.mock.timers.tick(1000); return createOAuthState(); });
    assert.equal(states().length, 5);
    assert.equal(localStorage.getItem('oauth_states'), null);
    assert.deepEqual(started.map(consumeOAuthState), [false, false, true, true, true, true, true]);
});

test('a blocked storage is reported', () => {
    useStorage({ getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } });
    assert.equal(createOAuthState(), null);
    assert.equal(consumeOAuthState('a'.repeat(64)), false);
});
