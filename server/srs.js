const DAY = 86400000;

/**
 * SM-2 flavoured scheduling. grade: 0 again, 1 hard, 2 good, 3 easy.
 * Sub-day intervals are kept for lapses / hard-new cards so they come back
 * in the same session. Intervals run short on purpose: a new word is back
 * within half a day on "good", and the ceiling is six months.
 */
export function schedule(prev, grade, now = Date.now()) {
  const s = {
    ease: prev.ease ?? 2.5,
    interval: prev.interval ?? 0,
    reps: prev.reps ?? 0,
    lapses: prev.lapses ?? 0
  };

  if (grade <= 0) {
    s.lapses += 1;
    s.reps = 0;
    s.ease = Math.max(1.3, s.ease - 0.2);
    s.interval = 0;
    return { ...s, due: now + 5 * 60000, last: now, lastGrade: 0 };
  }

  s.reps += 1;
  if (grade === 1) {
    s.ease = Math.max(1.3, s.ease - 0.15);
    s.interval = s.interval ? Math.max(0.25, s.interval * 1.2) : 0.25;
  } else if (grade === 2) {
    s.interval = s.interval ? s.interval * s.ease : 0.5;
  } else {
    s.ease = Math.min(3.2, s.ease + 0.1);
    s.interval = s.interval ? s.interval * s.ease * 1.25 : 1.5;
  }

  s.interval = Math.min(180, Math.max(0.1, Math.round(s.interval * 100) / 100));
  return { ...s, due: now + s.interval * DAY, last: now, lastGrade: grade };
}

export const isDue = (rec, now = Date.now()) => Boolean(rec) && rec.due <= now;
