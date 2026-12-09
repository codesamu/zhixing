export const DAY = 86400000;
export const EXTRA = 'extra';
export const MINE = 'mine';

/** Which chapter a card belongs to: its lesson, your own deck, or the loose lab deck. */
export const chapterOf = (card) =>
  card.lesson || (String(card.id).startsWith('u-') ? MINE : EXTRA);

const rotate = (list, by) => {
  if (!list.length) return list;
  const k = ((by % list.length) + list.length) % list.length;
  return list.slice(k).concat(list.slice(0, k));
};

const dayNumber = (now) =>
  Math.floor((now - new Date(now).getTimezoneOffset() * 60000) / DAY);

const dayKey = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Choose one session.
 *
 * - due cards first, oldest due first;
 * - then new cards, words from a lesson you have finished first: the lesson's
 *   last screen promises they are "now in your review queue", and a chapter you
 *   studied has to come back before anything further along the course;
 * - the daily new-card budget is not applied to the normal session (the app
 *   hands out every new word), but a caller may still pass one; when a chapter
 *   is asked for by hand its new cards always ignore it: choosing a chapter
 *   means "teach me this now";
 * - a session that is still short is filled with cards that are not due yet,
 *   closest to due first, skipping what was answered today. Two due cards and
 *   nothing else is what felt like "always the same few words";
 * - a deck with almost nothing seen falls back to the least recently answered,
 *   rather than handing back a one-card session.
 */
export function pickQueue({
  pool,
  review,
  n = 20,
  freshBudget = 8,
  now = Date.now(),
  chapter = null,
  unlocked = null
}) {
  const cards = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;

  const due = cards
    .filter((c) => review[c.id] && review[c.id].due <= now)
    .sort((a, b) => review[a.id].due - review[b.id].due);

  const doneLessons = unlocked || new Set();
  const fromDoneLesson = (c) => Boolean(c.lesson && doneLessons.has(c.lesson));
  const unseen = cards.filter((c) => !review[c.id]);
  const freshWords = unseen.filter((c) => c.level === 1).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  // Every finished chapter gets its turn straight away, one word at a time in
  // teaching order, instead of chapter 1's leavings filling the whole session
  // while the numbers from chapter 4 wait behind them.
  const byLesson = new Map();
  for (const c of freshWords.filter(fromDoneLesson)) {
    if (!byLesson.has(c.lesson)) byLesson.set(c.lesson, []);
    byLesson.get(c.lesson).push(c);
  }
  const lessons = [...byLesson.values()];
  const doneWords = [];
  for (let i = 0; lessons.some((l) => i < l.length); i++) {
    for (const l of lessons) if (l[i]) doneWords.push(l[i]);
  }
  const ordered = doneWords
    .concat(freshWords.filter((c) => !fromDoneLesson(c)))
    .concat(rotate(unseen.filter((c) => c.level !== 1), dayNumber(now)));

  const budget = chapter ? ordered.length : Math.max(0, freshBudget);
  const fresh = ordered.slice(0, budget);
  const fromLessons = chapter ? [] : ordered.slice(budget).filter(fromDoneLesson);

  const picks = due.slice(0, n);
  const take = (list) => {
    for (const c of list) {
      if (picks.length >= n) return;
      if (!picks.includes(c)) picks.push(c);
    }
  };
  take(fresh);
  take(fromLessons);

  const seen = cards.filter((c) => review[c.id] && !picks.includes(c));
  const byDue = (a, b) => (review[a.id].due ?? 0) - (review[b.id].due ?? 0);
  // Cards already answered today are what the learner just saw; leave them out
  // while there is something else to fill the session with.
  const today = dayKey(now);
  const untouched = seen.filter((c) => dayKey(review[c.id].last ?? 0) !== today);
  take(untouched.sort(byDue).slice(0, Math.min(n, 8)));

  if (picks.length < 3) {
    take(seen.slice().sort((a, b) => (review[a.id].last ?? 0) - (review[b.id].last ?? 0)));
  }

  return { cards: picks, due: due.length, fresh: fresh.length };
}
