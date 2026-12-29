import test from 'node:test';
import assert from 'node:assert/strict';
import { count, formatChance, formatCountdown, formatInterval, splitDuration } from '../src/utils/cardFormat.ts';

test('the countdown never goes below zero and rounds up to the next second', () => {
    assert.equal(formatCountdown(-5000), '0:00:00');
    assert.equal(formatCountdown(1), '0:00:01');
    assert.equal(formatCountdown(3_599_001), '1:00:00');
    assert.equal(formatCountdown(12 * 3_600_000), '12:00:00');
    assert.deepEqual(splitDuration(3_725_000), { hours: 1, minutes: 2, seconds: 5 });
});

test('pack intervals read like a sentence', () => {
    assert.equal(formatInterval(43_200), '12 hours');
    assert.equal(formatInterval(3600), 'hour');
    assert.equal(formatInterval(60), 'minute');
    assert.equal(formatInterval(5400), '90 minutes');
});

test('chances keep the digits that matter', () => {
    assert.equal(formatChance(0), '–');
    assert.equal(formatChance(0.006), '0.6%');
    assert.equal(formatChance(0.034), '3.4%');
    assert.equal(formatChance(0.77), '77%');
});

test('counts pick the right word', () => {
    assert.equal(count(1, 'card', 'cards'), '1 card');
    assert.equal(count(0, 'card', 'cards'), '0 cards');
});
