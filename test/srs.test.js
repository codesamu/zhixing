import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../server/srs.js';

const DAY = 86400000;

test('a new card graded "good" comes back the same day, twelve hours out', () => {
  const r = schedule({}, 2, 0);
  assert.equal(r.interval, 0.5);
  assert.equal(r.due, DAY / 2);
  assert.equal(r.reps, 1);
  assert.equal(r.lapses, 0);
});

test('"again" resets the streak and returns in five minutes', () => {
  const r = schedule({ ease: 2.5, interval: 12, reps: 3, lapses: 1 }, 0, 1000);
  assert.equal(r.interval, 0);
  assert.equal(r.reps, 0);
  assert.equal(r.lapses, 2);
  assert.equal(r.due, 1000 + 5 * 60000);
  assert.ok(r.ease < 2.5);
});

test('"easy" grows the interval faster than "good"', () => {
  const base = { ease: 2.5, interval: 10, reps: 4, lapses: 0 };
  assert.ok(schedule(base, 3).interval > schedule(base, 2).interval);
});

test('intervals are capped at six months and ease never drops below 1.3', () => {
  const r = schedule({ ease: 1.4, interval: 300, reps: 9 }, 1);
  assert.equal(r.interval, 180);
  assert.equal(schedule({ ease: 1.31 }, 1).ease, 1.3);
});

test('a hard new card comes back the same day', () => {
  const r = schedule({}, 1, 0);
  assert.ok(r.due > 0 && r.due < DAY);
});
