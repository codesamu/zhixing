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
 * - then new cards in course order (lesson order, then the daily rotation for
 *   the loose deck), capped by the day's remaining new-card budget;
 * - when a chapter is asked for by hand, that chapter's new cards ignore the
 *   global budget: choosing a chapter means "teach me this now";
 * - when nothing is due and no new card is allowed, cycle the *stalest* cards.
 *   The old fallback replayed whichever cards were due soonest, so a small deck
 *   showed the same handful every session.
 */
export function pickQueue({ pool, review, n = 20, freshBudget = 8, now = Date.now(), chapter = null }) {
  const cards = chapter ? pool.filter((c) => chapterOf(c) === chapter) : pool;

  const due = cards
    .filter((c) => review[c.id] && review[c.id].due <= now)
    .sort((a, b) => review[a.id].due - review[b.id].due);

  const unseen = cards.filter((c) => !review[c.id]);
  const ordered = unseen
    .filter((c) => c.level === 1)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .concat(rotate(unseen.filter((c) => c.level !== 1), dayNumber(now)));

  const budget = chapter ? ordered.length : Math.max(0, freshBudget);
  const fresh = ordered.slice(0, budget);

  const picks = due.slice(0, n);
  for (const f of fresh) {
    if (picks.length >= n) break;
    picks.push(f);
  }

  if (!picks.length) {
    const seen = cards.filter((c) => review[c.id]);
    const byStaleness = (a, b) => (review[a.id].last ?? 0) - (review[b.id].last ?? 0);
    // Cards already answered today are what the learner just saw; leave them
    // out when there is enough else to fill a session, so opening Review twice
    // in an evening does not replay the same set.
    const today = dayKey(now);
    const untouched = seen.filter((c) => dayKey(review[c.id].last ?? 0) !== today);
    const source = untouched.length >= 3 ? untouched : seen;
    picks.push(...source.slice().sort(byStaleness).slice(0, Math.min(n, 8)));
  }

  return { cards: picks, due: due.length, fresh: fresh.length };
}
