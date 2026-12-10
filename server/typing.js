import { chapterOf } from './queue.js';

/**
 * Typing practice runs on what the learner has already met. Review introduces a
 * word; typing is where it has to come back out of the hands, so the pool is
 * every card with a review record — never an unseen word from a chapter further
 * along the course.
 *
 * Within that pool the order is "what is about to fall out of my head first":
 * cards that lapsed or were only seen once lead, then the ones due soonest,
 * then the ones untouched longest. Chapters take turns so one lesson cannot own
 * the session, and a seed shifts the start so "Another set" is a different set.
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

export function buildTypingSession({
  pool,
  review,
  n = 12,
  chapter = null,
  mode = 'word',
  seed = 0
}) {
  const scoped = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;
  const learned = scoped.filter((c) => review[c.id]);
  const eligible = learned.filter((c) =>
    mode === 'sentence' ? isSentence(c) : isWord(c)
  );

  if (!eligible.length) {
    return {
      cards: [],
      learned: learned.length,
      eligible: 0,
      reason: learned.length ? 'no-sentences' : 'nothing-learned'
    };
  }

  const ordered = eligible.slice().sort((a, b) => {
    const ra = review[a.id];
    const rb = review[b.id];
    return (
      Number(!shaky(ra)) - Number(!shaky(rb)) ||
      (ra.due ?? 0) - (rb.due ?? 0) ||
      (ra.last ?? 0) - (rb.last ?? 0)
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

  const span = Math.max(1, Math.min(interleaved.length, n * 2));
  const start = Math.abs(seed) % span;
  const cards = rotate(interleaved, start).slice(0, Math.min(n, interleaved.length));

  return { cards, learned: learned.length, eligible: eligible.length, reason: 'ok' };
}

/**
 * Pick-the-character, from characters you already know. The answer and the
 * wrong candidates share a sound, which is exactly the IME candidate list; a
 * group with only one member gets its remaining options from other learned
 * words rather than from the course ahead.
 */
export function homophonePicks({ pool, review, n = 10, chapter = null, seed = 0 }) {
  const scoped = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;
  const learned = scoped.filter(
    (c) => review[c.id] && isWord(c) && bySound(c.pinyin)
  );
  if (!learned.length) {
    return { items: [], learned: 0, reason: 'nothing-learned' };
  }

  const sounds = new Map();
  for (const c of learned) {
    const key = bySound(c.pinyin);
    if (!sounds.has(key)) sounds.set(key, []);
    sounds.get(key).push(c);
  }

  const groups = [...sounds.entries()].filter(
    ([, g]) => new Set(g.map((c) => c.hanzi)).size >= 2
  );
  if (!groups.length) {
    return { items: [], learned: learned.length, reason: 'no-homophones' };
  }

  // The group whose members were practised longest ago comes first.
  const staleness = ([, g]) => Math.min(...g.map((c) => review[c.id].last ?? 0));
  const ordered = groups.slice().sort((a, b) => staleness(a) - staleness(b));

  // Each member of a group is asked in turn: the candidate list is only
  // learned by having to pick every one of them out of it.
  const items = [];
  for (const [sound, group] of rotate(ordered, Math.abs(seed))) {
    if (items.length >= n) break;
    const members = group
      .slice()
      .sort((a, b) => (review[a.id].last ?? 0) - (review[b.id].last ?? 0));
    for (const answer of rotate(members, Math.abs(seed) + items.length)) {
      if (items.length >= n) break;
      const options = [answer.hanzi];
      for (const c of rotate(group, Math.abs(seed) + items.length)) {
        if (options.length >= 4) break;
        if (!options.includes(c.hanzi)) options.push(c.hanzi);
      }
      if (options.length < 4) {
        const others = learned.filter((c) => c.hanzi !== answer.hanzi);
        for (const c of rotate(others, Math.abs(seed) + items.length)) {
          if (options.length >= 4) break;
          if (!options.includes(c.hanzi)) options.push(c.hanzi);
        }
      }
      if (options.length < 2) continue;
      items.push({
        id: answer.id,
        target: answer.hanzi,
        pinyin: answer.pinyin,
        en: answer.en,
        sound,
        options
      });
    }
  }

  return {
    items,
    learned: learned.length,
    reason: items.length ? 'ok' : 'no-homophones'
  };
}
