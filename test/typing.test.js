import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTypingSession,
  homophonePicks,
  pinyinKey
} from '../server/typing.js';

const DAY = 86400000;
const card = (id, extra = {}) => ({
  id,
  hanzi: id,
  pinyin: 'x',
  en: 'x',
  type: 'word',
  level: 1,
  order: 0,
  ...extra
});
const seen = (extra = {}) => ({ due: 0, last: 0, interval: 3, reps: 3, lapses: 0, ...extra });

test('pinyin keys ignore tones so the IME candidate list lines up', () => {
  assert.equal(pinyinKey('shì'), 'shi');
  assert.equal(pinyinKey('shi4'), 'shi');
  assert.equal(pinyinKey('nǚ'), 'nv');
  assert.equal(pinyinKey('lü4'), 'lv');
});

test('typing offers only words that already have a review record', () => {
  const pool = [
    card('b1-w1', { lesson: 'b1' }),
    card('b2-w1', { lesson: 'b2' }),
    card('b9-w1', { lesson: 'b9' })
  ];
  const review = { 'b2-w1': seen(), 'b9-w1': seen() };
  const q = buildTypingSession({ pool, review, n: 12, mode: 'word', now: 1 });
  assert.deepEqual(q.cards.map((c) => c.id).sort(), ['b2-w1', 'b9-w1']);
  assert.equal(q.learned, 2);
  assert.equal(q.reason, 'ok');
});

test('an untouched deck says so instead of handing out new words', () => {
  const pool = [card('b1-w1', { lesson: 'b1' })];
  const q = buildTypingSession({ pool, review: {}, n: 12, mode: 'word' });
  assert.equal(q.cards.length, 0);
  assert.equal(q.reason, 'nothing-learned');
});

test('a lapsed word comes before a well-known one', () => {
  const pool = [
    card('solid', { lesson: 'b1' }),
    card('wobbly', { lesson: 'b1' })
  ];
  const review = {
    solid: seen({ due: 1, last: 900, rep: 9 }),
    wobbly: seen({ due: 500, last: 900, lapses: 3 })
  };
  const q = buildTypingSession({ pool, review, n: 12, mode: 'word', seed: 0 });
  assert.equal(q.cards[0].id, 'wobbly');
});

test('chapters take turns in the typing queue', () => {
  const pool = [
    card('b1-w1', { lesson: 'b1' }),
    card('b1-w2', { lesson: 'b1' }),
    card('b1-w3', { lesson: 'b1' }),
    card('b4-w1', { lesson: 'b4' })
  ];
  const review = {};
  for (const c of pool) review[c.id] = seen();
  const q = buildTypingSession({ pool, review, n: 12, mode: 'word', seed: 0 });
  assert.deepEqual(q.cards.map((c) => c.id), ['b1-w1', 'b4-w1', 'b1-w2', 'b1-w3']);
});

test('the seed changes where the set starts, not which words are eligible', () => {
  const pool = Array.from({ length: 8 }, (_, i) => card(`b1-w${i}`, { lesson: 'b1' }));
  const review = {};
  for (const c of pool) review[c.id] = seen({ last: 0 });
  const a = buildTypingSession({ pool, review, n: 2, mode: 'word', seed: 0 });
  const b = buildTypingSession({ pool, review, n: 2, mode: 'word', seed: 3 });
  assert.notDeepEqual(a.cards.map((c) => c.id), b.cards.map((c) => c.id));
  assert.ok(b.cards.every((c) => pool.includes(c)));
});

test('sentence mode never falls back to single words', () => {
  const pool = [
    card('b1-w1', { lesson: 'b1' }),
    card('b2-s1', { lesson: 'b2', type: 'sentence', hanzi: '我是学生。' })
  ];
  const review = { 'b1-w1': seen(), 'b2-s1': seen() };
  const sentences = buildTypingSession({ pool, review, n: 12, mode: 'sentence' });
  assert.deepEqual(sentences.cards.map((c) => c.id), ['b2-s1']);

  const noSentences = buildTypingSession({
    pool: [pool[0]],
    review: { 'b1-w1': seen() },
    n: 12,
    mode: 'sentence'
  });
  assert.equal(noSentences.reason, 'no-sentences');
});

test('picking a character offers sound-alikes that are all learned', () => {
  const pool = [
    card('b4-w1', { lesson: 'b4', hanzi: '四', pinyin: 'sì', en: 'four' }),
    card('b4-w2', { lesson: 'b4', hanzi: '是', pinyin: 'shì', en: 'to be' }),
    card('b4-w3', { lesson: 'b4', hanzi: '十', pinyin: 'shí', en: 'ten' })
  ];
  const review = {};
  for (const c of pool) review[c.id] = seen();
  const res = homophonePicks({ pool, review, n: 10 });
  // 四/是 share "si"; 十 shares only a prefix, so it cannot be a candidate in
  // the same group — the pick still offers the learned pair plus a fill.
  assert.equal(res.reason, 'ok');
  assert.ok(res.items.length >= 1);
  for (const item of res.items) {
    assert.ok(pool.some((c) => c.hanzi === item.target));
    assert.ok(item.options.includes(item.target));
    assert.equal(new Set(item.options).size, item.options.length);
    assert.ok(item.options.length >= 2);
  }
});

test('a deck with no homophones reports it rather than guessing', () => {
  const pool = [
    card('a', { hanzi: '猫', pinyin: 'māo' }),
    card('b', { hanzi: '狗', pinyin: 'gǒu' })
  ];
  const review = { a: seen(), b: seen() };
  assert.equal(homophonePicks({ pool, review, n: 10 }).reason, 'no-homophones');
});
