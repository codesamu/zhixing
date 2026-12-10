import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTypingSession,
  homophonePicks,
  learnedSet,
  pinyinKey,
  typedAtMap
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
const typed = (id, at) => ({ card: id, mode: 'write', ok: true, at });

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

test('a word that was only ever missed in review is not "learned" yet', () => {
  const pool = [
    card('got-it', { lesson: 'b1' }),
    card('only-missed', { lesson: 'b1' })
  ];
  // 忘了 resets reps to 0 and leaves a record behind: seen, but never known.
  const review = {
    'got-it': seen({ reps: 2, last: 100 }),
    'only-missed': seen({ reps: 0, lapses: 1, interval: 0, last: 200 })
  };
  const learned = learnedSet({ review });
  assert.ok(learned.has('got-it'));
  assert.ok(!learned.has('only-missed'));

  const q = buildTypingSession({ pool, review, n: 12, mode: 'word' });
  assert.deepEqual(q.cards.map((c) => c.id), ['got-it']);
  assert.equal(q.learned, 1);
});

test('a word passed in review and later lapsed still counts as learned', () => {
  const attempts = [{ card: 'lapsed', mode: 'review', ok: true, at: 50 }];
  const review = { lapsed: seen({ reps: 0, lapses: 1, interval: 0 }) };
  assert.ok(learnedSet({ review, attempts }).has('lapsed'));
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
    solid: seen({ due: 1, last: 900, reps: 9 }),
    wobbly: seen({ due: 500, last: 900, lapses: 3 })
  };
  const q = buildTypingSession({ pool, review, n: 12, mode: 'word', seed: 0 });
  assert.equal(q.cards[0].id, 'wobbly');
});

test('what you just typed goes to the back of the queue', () => {
  const pool = Array.from({ length: 6 }, (_, i) => card(`b1-w${i}`, { lesson: 'b1' }));
  const review = {};
  for (const c of pool) review[c.id] = seen();
  const done = ['b1-w0', 'b1-w1', 'b1-w2'].map((id) => typed(id, 5000));
  const typedAt = typedAtMap(done);

  const q = buildTypingSession({ pool, review, typedAt, n: 6, mode: 'word', seed: 0 });
  assert.deepEqual(
    q.cards.slice(0, 3).map((c) => c.id).sort(),
    ['b1-w3', 'b1-w4', 'b1-w5']
  );
  assert.deepEqual(
    q.cards.slice(3).map((c) => c.id).sort(),
    ['b1-w0', 'b1-w1', 'b1-w2']
  );
});

test('typedAt only follows typing and picking, not review', () => {
  const map = typedAtMap([
    { card: 'a', mode: 'review', ok: true, at: 900 },
    { card: 'b', mode: 'write', ok: false, at: 100 },
    { card: 'b', mode: 'pick', ok: true, at: 400 },
    { card: null, mode: 'drill', ok: true, at: 700 }
  ]);
  assert.deepEqual(Object.keys(map).sort(), ['b']);
  assert.equal(map.b, 400);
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
  assert.equal(q.cards.length, 4);
  // The lone chapter-4 word takes a turn in the first round rather than sitting
  // behind all three chapter-1 words.
  assert.ok(q.cards.findIndex((c) => c.id === 'b4-w1') <= 1);
  assert.deepEqual(q.cards.map((c) => c.id).sort(), ['b1-w1', 'b1-w2', 'b1-w3', 'b4-w1']);
});

test('the seed changes the set, not which words are eligible', () => {
  const pool = Array.from({ length: 8 }, (_, i) => card(`b1-w${i}`, { lesson: 'b1' }));
  const review = {};
  for (const c of pool) review[c.id] = seen({ last: 0 });
  const a = buildTypingSession({ pool, review, n: 2, mode: 'word', seed: 0 });
  const b = buildTypingSession({ pool, review, n: 2, mode: 'word', seed: 3 });
  assert.notDeepEqual(a.cards.map((c) => c.id), b.cards.map((c) => c.id));
  assert.ok(b.cards.every((c) => pool.includes(c)));
});

test('a bigger session reaches past the first two dozen words', () => {
  const pool = Array.from({ length: 40 }, (_, i) => card(`w${String(i).padStart(2, '0')}`, { lesson: 'b1' }));
  const review = {};
  for (const c of pool) review[c.id] = seen();
  const q = buildTypingSession({ pool, review, n: 12, mode: 'word', seed: 7 });
  // Seeds used to rotate only inside the first n*2 words, so a third of the
  // deck could never appear. Every learned word here has to be reachable.
  const seenIds = new Set();
  for (let s = 0; s < 60; s++) {
    for (const c of buildTypingSession({ pool, review, n: 12, mode: 'word', seed: s * 17 }).cards) {
      seenIds.add(c.id);
    }
  }
  assert.equal(seenIds.size, pool.length);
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

const soundPool = () => [
  card('four', { lesson: 'b4', hanzi: '四', pinyin: 'sì', en: 'four' }),
  card('be', { lesson: 'b4', hanzi: '是', pinyin: 'shì', en: 'to be' }),
  card('ten', { lesson: 'b4', hanzi: '十', pinyin: 'shí', en: 'ten' }),
  card('hello', { lesson: 'b2', hanzi: '你好', pinyin: 'nǐhǎo', en: 'hello' })
];
const soundReview = () => {
  const review = {};
  for (const c of soundPool()) review[c.id] = seen();
  return review;
};

test('picking a character asks every learned character, homophones first', () => {
  const pool = soundPool();
  const review = soundReview();
  const res = homophonePicks({ pool, review, n: 10 });
  assert.equal(res.reason, 'ok');
  // 你好 is a word, not a character: the three single characters are all asked.
  assert.deepEqual(res.items.map((i) => i.target).sort(), ['十', '四', '是']);
  for (const item of res.items) {
    assert.ok(pool.some((c) => c.hanzi === item.target));
    assert.ok(item.options.includes(item.target));
    assert.equal(new Set(item.options).size, item.options.length);
    assert.ok(item.options.length >= 2);
  }
  // 是 gets its true homophone 十 before the same-initial nothing else offers.
  const shi = res.items.find((i) => i.target === '是');
  assert.equal(shi.options[1], '十');
});

test('candidate lists hold single characters you have learned', () => {
  const pool = soundPool();
  const review = soundReview();
  const res = homophonePicks({ pool, review, n: 10 });
  const known = new Set(pool.filter((c) => review[c.id]).map((c) => c.hanzi));
  for (const item of res.items) {
    assert.equal(Array.from(item.target).length, 1);
    for (const opt of item.options) {
      assert.equal(Array.from(opt).length, 1, `${opt} is a word, not a character`);
      assert.ok(known.has(opt), `${opt} is not a learned character`);
    }
  }
});

test('pick rotates away from the characters just answered', () => {
  const pool = [
    card('ma', { lesson: 'b1', hanzi: '妈', pinyin: 'mā' }),
    card('ma2', { lesson: 'b1', hanzi: '马', pinyin: 'mǎ' }),
    card('ta', { lesson: 'b1', hanzi: '他', pinyin: 'tā' }),
    card('ta2', { lesson: 'b1', hanzi: '她', pinyin: 'tā' })
  ];
  const review = {};
  for (const c of pool) review[c.id] = seen();
  const fresh = homophonePicks({ pool, review, n: 4, seed: 0 });
  assert.equal(fresh.items.length, 4);

  const typedAt = typedAtMap([
    { card: 'ma', mode: 'pick', ok: true, at: 9000 },
    { card: 'ma2', mode: 'pick', ok: true, at: 9000 }
  ]);
  const next = homophonePicks({ pool, review, typedAt, n: 4, seed: 0 });
  assert.deepEqual(next.items.slice(0, 2).map((i) => i.target).sort(), ['他', '她']);
});

test('a character with no homophone is still asked, with near sounds', () => {
  const pool = [
    card('mao', { hanzi: '猫', pinyin: 'māo' }),
    card('ma', { hanzi: '妈', pinyin: 'mā' }),
    card('gou', { hanzi: '狗', pinyin: 'gǒu' })
  ];
  const review = { mao: seen(), ma: seen(), gou: seen() };
  const res = homophonePicks({ pool, review, n: 10, seed: 0 });
  assert.equal(res.items.length, 3);
  const maoItem = res.items.find((i) => i.target === '猫');
  // māo has no true homophone; 妈 shares its first sound before 狗 does.
  assert.equal(maoItem.options[1], '妈');
  assert.ok(maoItem.options.includes('狗'));
});

test('pick says what it found instead of guessing', () => {
  const none = homophonePicks({
    pool: [card('a', { hanzi: '猫', pinyin: 'māo' })],
    review: {}
  });
  assert.equal(none.reason, 'nothing-learned');

  const one = homophonePicks({
    pool: [card('a', { hanzi: '猫', pinyin: 'māo' })],
    review: { a: seen() }
  });
  assert.equal(one.reason, 'no-homophones');
});
