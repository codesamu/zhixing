import { chapterOf } from './queue.js';

/**
 * Typing practice runs on what the learner has actually got right in review. A
 * card that was only ever graded "忘了" has a review record but no knowledge
 * behind it, and handing it to the keyboard is how typing used to feel like a
 * list of words you have never seen.
 *
 * Within that pool the order is "what I have not typed for longest": cards with
 * no typing history lead, then the ones answered longest ago. That is what makes
 * "Another set" a different set instead of the same twelve favourites, and a
 * seed breaks the remaining ties. Chapters take turns so one lesson cannot own
 * the session.
 */

const rotate = (list, by) => {
  if (!list.length) return list;
  const k = ((by % list.length) + list.length) % list.length;
  return list.slice(k).concat(list.slice(0, k));
};

const bySound = (pinyin) =>
  String(pinyin || '')
    .toLowerCase()
    // ü is typed as v in every IME; the tone-marked forms all collapse to it.
    .replace(/[üǖǘǚǜ]/g, 'v')
    .replace(/u:/g, 'v')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Tone numbers (shi4) and everything else that is not a letter.
    .replace(/[^a-z]/g, '');

export { bySound as pinyinKey };

const isWord = (card) => (card.type || 'word') !== 'sentence';
const isSentence = (card) => card.type === 'sentence';

/** Shaky words first: a lapse or a single sighting is what needs the keys. */
const shaky = (rec) => (rec.lapses || 0) > 0 || (rec.reps || 0) < 2;

/** A stable 0..1 number per word, so a seed reorders ties but a reload does not. */
const noise = (key, seed) => {
  const s = `${seed}:${key}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
};

/**
 * The words the learner knows: graded correct at least once in review. A card
 * whose only grade was "again" is still waiting for review to teach it.
 */
export function learnedSet({ review = {}, attempts = [] } = {}) {
  const passed = new Set();
  for (const [id, rec] of Object.entries(review)) {
    if ((rec?.reps || 0) >= 1) passed.add(id);
  }
  for (const a of attempts) {
    if (a && a.card && a.mode === 'review' && a.ok) passed.add(a.card);
  }
  return passed;
}

/** Card id -> when it was last typed or picked here, so the drill rotates. */
export function typedAtMap(attempts = []) {
  const map = Object.create(null);
  for (const a of attempts) {
    if (!a || !a.card) continue;
    if (a.mode !== 'write' && a.mode !== 'pick') continue;
    const at = a.at || 0;
    if (!(map[a.card] >= at)) map[a.card] = at;
  }
  return map;
}

export function buildTypingSession({
  pool,
  review,
  learned = null,
  typedAt = {},
  n = 12,
  chapter = null,
  mode = 'word',
  seed = 0
}) {
  const known = learned || learnedSet({ review });
  const scoped = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;
  const have = scoped.filter((c) => known.has(c.id));
  const eligible = have.filter((c) =>
    mode === 'sentence' ? isSentence(c) : isWord(c)
  );

  if (!eligible.length) {
    return {
      cards: [],
      learned: have.length,
      eligible: 0,
      reason: have.length ? 'no-sentences' : 'nothing-learned'
    };
  }

  const when = (c) => typedAt[c.id] || 0;
  const ordered = eligible.slice().sort((a, b) => {
    const ra = review[a.id] || {};
    const rb = review[b.id] || {};
    return (
      // Whatever was typed last session goes to the back of the line.
      when(a) - when(b) ||
      Number(!shaky(ra)) - Number(!shaky(rb)) ||
      (ra.last ?? 0) - (rb.last ?? 0) ||
      noise(a.id, seed) - noise(b.id, seed)
    );
  });

  // Take turns between chapters instead of walking the whole of b2 first.
  const groups = new Map();
  for (const c of ordered) {
    const key = chapterOf(c);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const lists = [...groups.values()];
  const interleaved = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const l of lists) if (l[i]) interleaved.push(l[i]);
  }

  return {
    cards: interleaved.slice(0, Math.min(n, interleaved.length)),
    learned: have.length,
    eligible: eligible.length,
    reason: 'ok'
  };
}

/** First sound of a syllable: zh/ch/sh first, then the single letter. */
const initialOf = (key) => {
  const m = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcswy])/.exec(key);
  return m ? m[1] : key.slice(0, 1);
};
const finalOf = (key) => key.slice(initialOf(key).length);

/** How much an IME candidate list would confuse this pair: same start, same end. */
const closeness = (a, b) =>
  (initialOf(a) === initialOf(b) ? 2 : 0) + (finalOf(a) === finalOf(b) ? 1 : 0);

/**
 * Pick-the-character, from characters you already know. Candidates start with
 * the exact homophones — the IME list for that syllable — then characters that
 * share the first sound, then anything else learned. A strict homophone rule
 * only ever found the three pairs the course happens to contain, which is why
 * this drill used to ask the same six characters for ever.
 */
export function homophonePicks({
  pool,
  review,
  learned = null,
  typedAt = {},
  n = 10,
  chapter = null,
  seed = 0
}) {
  const known = learned || learnedSet({ review });
  const scoped = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;
  // Single characters only: the drill is "which character", so 你好 cannot sit
  // in a candidate list next to 是 and 四.
  const chars = scoped.filter(
    (c) =>
      known.has(c.id) &&
      isWord(c) &&
      bySound(c.pinyin) &&
      Array.from(c.hanzi).length === 1
  );
  if (!chars.length) {
    return { items: [], learned: 0, reason: 'nothing-learned' };
  }
  if (chars.length < 2) {
    return { items: [], learned: chars.length, reason: 'no-homophones' };
  }

  const byKey = new Map();
  for (const c of chars) {
    const key = bySound(c.pinyin);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(c);
  }

  const when = (c) => typedAt[c.id] || 0;
  // Whatever was picked longest ago leads, so a session is 12 characters that
  // are not the 12 from last time -- not the same three pairs on repeat.
  const ordered = chars.slice().sort((a, b) => {
    const ra = review[a.id] || {};
    const rb = review[b.id] || {};
    return (
      when(a) - when(b) ||
      (ra.last ?? 0) - (rb.last ?? 0) ||
      noise(a.id, seed) - noise(b.id, seed)
    );
  });

  const items = [];
  for (const answer of ordered) {
    if (items.length >= n) break;
    const sound = bySound(answer.pinyin);
    const same = (byKey.get(sound) || []).filter((c) => c.hanzi !== answer.hanzi);
    const rest = chars.filter(
      (c) => c.hanzi !== answer.hanzi && !same.includes(c)
    );
    // Same first sound is what an IME would also offer: 是 shi, 十 shi, 什 shen.
    const byFit = (a, b) =>
      closeness(bySound(b.pinyin), sound) - closeness(bySound(a.pinyin), sound) ||
      noise(a.id, seed) - noise(b.id, seed);
    const near = rest
      .filter((c) => initialOf(bySound(c.pinyin)) === initialOf(sound))
      .sort(byFit);
    const far = rest.filter((c) => !near.includes(c)).sort(byFit);

    const options = [answer.hanzi];
    const add = (list, tag) => {
      if (!list.length) return;
      const around = rotate(list, Math.floor(noise(`${tag}:${answer.id}`, seed) * list.length));
      for (const c of around) {
        if (options.length >= 4) return;
        if (!options.includes(c.hanzi)) options.push(c.hanzi);
      }
    };
    add(same, 'same');
    add(near, 'near');
    add(far, 'far');

    items.push({
      id: answer.id,
      target: answer.hanzi,
      pinyin: answer.pinyin,
      en: answer.en,
      sound,
      options
    });
  }

  return {
    items,
    learned: chars.length,
    reason: items.length ? 'ok' : 'no-homophones'
  };
}
