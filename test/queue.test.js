import test from 'node:test';
import assert from 'node:assert/strict';
import { pickQueue, chapterOf } from '../server/queue.js';

const DAY = 86400000;
const card = (id, extra = {}) => ({ id, hanzi: id, pinyin: 'x', en: 'x', level: 1, order: 0, ...extra });

test('cards are grouped into their lesson, your deck, or the loose lab deck', () => {
  assert.equal(chapterOf(card('b13-w1', { lesson: 'b13' })), 'b13');
  assert.equal(chapterOf({ id: 'w001', hanzi: '我' }), 'extra');
  assert.equal(chapterOf({ id: 'u-abc', hanzi: '好' }), 'mine');
});

test('a chapter session offers only that chapter and ignores the daily new budget', () => {
  const pool = [
    card('b1-w1', { lesson: 'b1', order: 0 }),
    card('b13-w1', { lesson: 'b13', order: 0 }),
    card('b13-w2', { lesson: 'b13', order: 1 })
  ];
  const q = pickQueue({ pool, review: {}, n: 20, freshBudget: 0, chapter: 'b13', now: 0 });
  assert.deepEqual(q.cards.map((c) => c.id), ['b13-w1', 'b13-w2']);
  assert.equal(q.fresh, 2);
});

test('the mixed queue still respects the new-card budget', () => {
  const pool = [card('a', { order: 0 }), card('b', { order: 1 }), card('c', { order: 2 })];
  const q = pickQueue({ pool, review: {}, n: 20, freshBudget: 2, now: 0 });
  assert.equal(q.cards.length, 2);
  assert.equal(q.fresh, 2);
});

test('due cards come first, oldest due first, then new ones', () => {
  const pool = [card('a'), card('b'), card('c')];
  const review = {
    a: { due: 50, last: 0, interval: 1, reps: 1 },
    b: { due: 10, last: 0, interval: 1, reps: 1 }
  };
  const q = pickQueue({ pool, review, n: 20, freshBudget: 1, now: 100 });
  assert.deepEqual(q.cards.map((c) => c.id), ['b', 'a', 'c']);
  assert.equal(q.due, 2);
  assert.equal(q.fresh, 1);
});

test('with nothing due and no budget, the stalest cards cycle instead of the same set', () => {
  const now = 100 * DAY;
  const pool = Array.from({ length: 12 }, (_, i) => card(`c${i}`, { order: i }));
  const review = {};
  pool.forEach((c, i) => {
    review[c.id] = { due: 200 * DAY + i, last: i * 1000, interval: 20, reps: 3 };
  });

  const first = pickQueue({ pool, review, n: 20, freshBudget: 0, now });
  assert.deepEqual(first.cards.map((c) => c.id), ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']);

  const afterGrading = { ...review };
  first.cards.forEach((c, i) => {
    afterGrading[c.id] = { ...afterGrading[c.id], last: now + i };
  });

  const second = pickQueue({ pool, review: afterGrading, n: 20, freshBudget: 0, now });
  // The four not answered today lead; nothing just graded comes back.
  assert.deepEqual(second.cards.map((c) => c.id), ['c8', 'c9', 'c10', 'c11']);
  assert.ok(!second.cards.some((c) => first.cards.includes(c)));
});

test('finishing a lesson puts its unseen words into review past the daily budget', () => {
  const pool = [
    card('b1-w1', { lesson: 'b1', order: 0 }),
    card('b1-w2', { lesson: 'b1', order: 1 }),
    card('b2-w1', { lesson: 'b2', order: 2 }),
    card('x1', { level: 2 })
  ];
  const q = pickQueue({ pool, review: {}, n: 20, freshBudget: 0, now: 0, unlocked: new Set(['b1']) });
  assert.deepEqual(q.cards.map((c) => c.id), ['b1-w1', 'b1-w2']);
});

test('words from finished lessons come before other new words', () => {
  const pool = [
    card('b5-w1', { lesson: 'b5', order: 0 }),
    card('b1-w1', { lesson: 'b1', order: 9 })
  ];
  const q = pickQueue({ pool, review: {}, n: 20, freshBudget: Infinity, now: 0, unlocked: new Set(['b1']) });
  assert.deepEqual(q.cards.map((c) => c.id), ['b1-w1', 'b5-w1']);
});

test('a short due list is filled with other cards instead of replayed', () => {
  const now = 100 * DAY;
  const pool = Array.from({ length: 10 }, (_, i) => card(`c${i}`, { order: i }));
  const review = {};
  pool.forEach((c, i) => {
    review[c.id] = {
      due: i === 0 ? now - DAY : now + (i + 1) * DAY,
      last: now - 2 * DAY,
      interval: 3,
      reps: 2
    };
  });
  const q = pickQueue({ pool, review, n: 20, freshBudget: 0, now });
  assert.equal(q.due, 1);
  assert.deepEqual(q.cards.map((c) => c.id), ['c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']);
});

test('a card graded "again" is due again immediately, inside its chapter', () => {
  const pool = [card('b13-w1', { lesson: 'b13' }), card('b1-w1', { lesson: 'b1' })];
  const review = { 'b13-w1': { due: 0, last: 1, interval: 0, reps: 0, lapses: 1 } };
  const q = pickQueue({ pool, review, n: 20, freshBudget: 0, chapter: 'b13', now: 10 });
  assert.deepEqual(q.cards.map((c) => c.id), ['b13-w1']);
  assert.equal(q.due, 1);
});
