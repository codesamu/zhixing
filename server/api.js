import crypto from 'node:crypto';
import { store } from './store.js';
import { content } from './content.js';
import * as auth from './auth.js';
import { schedule } from './srs.js';
import { pickQueue, chapterOf } from './queue.js';
import { buildTypingSession, homophonePicks, learnedSet, typedAtMap } from './typing.js';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const startOfDay = (t = Date.now()) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** How far out a grade puts a card, as the review buttons show it. */
function nextLabel(days) {
  if (days <= 1 / 48) return '10m';
  if (days < 1) return `${Math.round(days * 24)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return '1y';
}

function send(res, status, data, headers = {}) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(payload),
    ...headers
  });
  res.end(payload);
}

function body(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 512 * 1024) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

const hiddenSet = () => new Set(store.state.hidden);
const userCards = () => store.state.cards;
function allCards() {
  const hidden = hiddenSet();
  return content.cards.filter((c) => !hidden.has(c.id)).concat(userCards());
}
function findCard(id) {
  return allCards().find((c) => c.id === id) || null;
}

function publicCard(card) {
  const st = store.state.review[card.id];
  return {
    id: card.id,
    hanzi: card.hanzi,
    pinyin: card.pinyin,
    en: card.en,
    type: card.type || 'word',
    chapter: chapterOf(card),
    tags: card.tags || [],
    ex: card.ex || null,
    isNew: !st,
    st: st
      ? { due: st.due, interval: st.interval, ease: st.ease, reps: st.reps, lapses: st.lapses, last: st.last }
      : null,
    // What each grade would schedule — 忘了 / 有点难 / 记住了 / 很简单 have to look
    // different, or the grade is just a mood.
    preview: [0, 1, 2, 3].map((g) =>
      nextLabel(schedule(st || { ease: 2.5, interval: 0, reps: 0, lapses: 0 }, g, Date.now()).interval)
    )
  };
}

function counts() {
  const now = Date.now();
  const cards = allCards();
  const rev = store.state.review;
  return {
    cards: cards.length,
    due: cards.filter((c) => rev[c.id] && rev[c.id].due <= now).length,
    fresh: cards.filter((c) => !rev[c.id]).length,
    learned: cards.filter((c) => rev[c.id] && rev[c.id].interval >= 21).length
  };
}

function chapterMeta() {
  const rev = store.state.review;
  const now = Date.now();
  const byChapter = new Map();
  for (const c of allCards()) {
    const id = chapterOf(c);
    if (!byChapter.has(id)) byChapter.set(id, []);
    byChapter.get(id).push(c);
  }
  const countsFor = (cards) => ({
    cards: cards.length,
    seen: cards.filter((c) => rev[c.id]).length,
    due: cards.filter((c) => rev[c.id] && rev[c.id].due <= now).length,
    fresh: cards.filter((c) => !rev[c.id]).length
  });

  const out = content.basics.map((l) => ({
    id: l.id,
    num: l.num,
    zh: l.zh,
    title: l.title,
    done: Boolean(store.state.basics[l.id]?.done),
    ...countsFor(byChapter.get(l.id) || [])
  }));

  const extra = byChapter.get('extra') || [];
  if (extra.length) {
    out.push({ id: 'extra', num: '', zh: '电脑词', title: 'Computer & workplace words', done: false, ...countsFor(extra) });
  }
  const mine = byChapter.get('mine') || [];
  if (mine.length) {
    out.push({ id: 'mine', num: '', zh: '我的词', title: 'Your own words', done: false, ...countsFor(mine) });
  }
  return out;
}

function dictionary() {
  const rev = store.state.review;
  const rank = new Map(content.basics.map((l, i) => [l.id, i]));
  const rankOf = (id) => rank.get(id) ?? (id === 'extra' ? 900 : 950);
  const cards = allCards()
    .slice()
    .sort((a, b) =>
      rankOf(chapterOf(a)) - rankOf(chapterOf(b)) ||
      (a.order ?? 0) - (b.order ?? 0) ||
      String(a.hanzi).localeCompare(String(b.hanzi))
    );
  const words = cards.map((c) => {
    const st = rev[c.id] || null;
    return {
      id: c.id,
      hanzi: c.hanzi,
      pinyin: c.pinyin,
      en: c.en,
      type: c.type || 'word',
      chapter: chapterOf(c),
      tags: c.tags || [],
      mine: Boolean(c.mine),
      status: !st ? 'new' : st.interval >= 21 ? 'known' : 'learning',
      reps: st?.reps ?? 0,
      lapses: st?.lapses ?? 0,
      last: st?.last ?? null,
      due: st?.due ?? null
    };
  });
  return {
    words,
    chapters: chapterMeta(),
    counts: {
      total: words.length,
      learned: words.filter((w) => w.status !== 'new').length,
      known: words.filter((w) => w.status === 'known').length
    }
  };
}

function activity() {
  const days = {};
  for (const a of store.state.attempts) {
    const k = dayKey(a.at);
    days[k] ||= { n: 0, ok: 0 };
    days[k].n += 1;
    if (a.ok) days[k].ok += 1;
  }
  return days;
}

function streakOf(days) {
  const active = new Set(Object.entries(days).filter(([, v]) => v.n > 0).map(([k]) => k));
  const d = new Date();
  if (!active.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (active.has(dayKey(d))) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

// HSK 2.0 vocabulary, cumulative. A rough grade: what you can produce, set
// against the number of words each level expects.
const HSK_LADDER = [
  { level: 1, words: 150 },
  { level: 2, words: 300 },
  { level: 3, words: 600 },
  { level: 4, words: 1200 },
  { level: 5, words: 2500 },
  { level: 6, words: 5000 }
];

function hskOf(learnedWords) {
  const reached = HSK_LADDER.filter((s) => learnedWords >= s.words).pop();
  return {
    learned: learnedWords,
    level: reached ? reached.level : 0,
    next: HSK_LADDER.find((s) => s.words > learnedWords) || null,
    ladder: HSK_LADDER
  };
}

function stats() {
  const attempts = store.state.attempts;
  const days = activity();
  const learnedIds = learnedSet(store.state);
  const today = days[dayKey()] || { n: 0, ok: 0 };
  const byMode = {};
  for (const a of attempts) {
    byMode[a.mode] ||= { n: 0, ok: 0 };
    byMode[a.mode].n += 1;
    if (a.ok) byMode[a.mode].ok += 1;
  }
  const series = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = dayKey(d);
    series.push({ key: k, label: `${d.getMonth() + 1}/${d.getDate()}`, ...(days[k] || { n: 0, ok: 0 }) });
  }

  // A contribution grid: 53 Sunday-to-Saturday weeks, the last one holding
  // today. Each cell is [attempts, correct] for that day.
  const calendar = (() => {
    const end = new Date();
    end.setHours(0, 0, 0, 0);
    end.setDate(end.getDate() - end.getDay());
    const start = new Date(end);
    start.setDate(start.getDate() - 52 * 7);
    const cells = [];
    for (let i = 0; i < 53 * 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const v = days[dayKey(d)];
      cells.push(v ? [v.n, v.ok] : [0, 0]);
    }
    return { start: dayKey(start), today: dayKey(), days: cells };
  })();
  const weak = Object.entries(store.state.review)
    .filter(([, r]) => r.lapses > 0)
    .sort((a, b) => b[1].lapses - a[1].lapses)
    .slice(0, 6)
    .map(([id, r]) => {
      const c = findCard(id);
      return c ? { id, hanzi: c.hanzi, pinyin: c.pinyin, en: c.en, lapses: r.lapses, ease: r.ease } : null;
    })
    .filter(Boolean);

  return {
    total: attempts.length,
    today: { ...today, goal: store.state.settings.goal },
    streak: streakOf(days),
    series,
    calendar,
    // Sentences do not move a vocabulary grade; words and phrases do.
    hsk: hskOf(allCards().filter((c) => c.type !== 'sentence' && learnedIds.has(c.id)).length),
    byMode: Object.entries(byMode).map(([mode, v]) => ({
      mode,
      n: v.n,
      ok: v.ok,
      pct: v.n ? Math.round((v.ok / v.n) * 100) : 0
    })),
    learned: Object.values(store.state.review).filter((r) => r.interval >= 21).length,
    seen: Object.keys(store.state.review).length,
    weak,
    readings: {
      done: Object.values(store.state.readings).filter((r) => r.done).length,
      total: content.texts.length
    }
  };
}

function bootstrap() {
  const days = activity();
  const today = days[dayKey()] || { n: 0, ok: 0 };
  return {
    authed: true,
    settings: store.state.settings,
    counts: counts(),
    today: { ...today, goal: store.state.settings.goal },
    streak: streakOf(days),
    reading: { done: Object.values(store.state.readings).filter((r) => r.done).length, total: content.texts.length },
    lab: { drills: content.lab.drills.length, shortcuts: content.lab.shortcuts.length },
    basics: {
      done: content.basics.filter((l) => store.state.basics[l.id]?.done).length,
      total: content.basics.length,
      next: (() => {
        const l = content.basics.find((x) => !store.state.basics[x.id]?.done);
        return l ? { id: l.id, num: l.num, title: l.title, zh: l.zh, blurb: l.blurb } : null;
      })()
    }
  };
}

function session(url) {
  const n = clamp(parseInt(url.searchParams.get('n'), 10) || 20, 1, 60);
  const type = url.searchParams.get('type');
  const chapter = url.searchParams.get('chapter') || null;
  const pool = allCards().filter((c) => !type || (c.type || 'word') === type);
  const doneLessons = new Set(
    Object.keys(store.state.basics).filter((id) => store.state.basics[id]?.done)
  );
  const picked = pickQueue({
    pool,
    review: store.state.review,
    n,
    chapter,
    now: Date.now(),
    // New words are always allowed: finishing a chapter means its words are in
    // review, not queued behind a per-day cap.
    freshBudget: Infinity,
    unlocked: doneLessons
  });

  return { cards: picked.cards.map(publicCard), due: picked.due, fresh: picked.fresh, chapter };
}

/**
 * Typing practice: a queue built only from cards that already have a review
 * record. Nothing from a chapter still ahead of you can appear, which is the
 * difference between "type what I know" and "type what I have never seen".
 */
function typing(url) {
  const n = clamp(parseInt(url.searchParams.get('n'), 10) || 12, 1, 40);
  const asked = url.searchParams.get('mode');
  const mode = ['word', 'sentence', 'pick'].includes(asked) ? asked : 'word';
  const chapter = url.searchParams.get('chapter') || null;
  const seed = parseInt(url.searchParams.get('seed'), 10) || 0;
  const attempts = store.state.attempts;
  const base = {
    pool: allCards(),
    review: store.state.review,
    n,
    chapter,
    seed,
    learned: learnedSet({ review: store.state.review, attempts }),
    typedAt: typedAtMap(attempts)
  };

  if (mode === 'pick') {
    const res = homophonePicks(base);
    return { mode, chapter, picks: res.items, learned: res.learned, pool: res.learned, reason: res.reason };
  }
  const res = buildTypingSession({ ...base, mode });
  return {
    mode,
    chapter,
    cards: res.cards.map(publicCard),
    learned: res.learned,
    pool: res.eligible,
    reason: res.reason
  };
}

async function login(req, res) {
  const ip = req.socket.remoteAddress || 'local';
  if (auth.tooManyFails(ip)) return send(res, 429, { error: 'Too many attempts. Wait ten minutes.' });
  const { password } = await body(req);
  if (!auth.verifyPassword(password)) {
    auth.noteFail(ip);
    return send(res, 401, { error: 'Wrong password.' });
  }
  auth.clearFails(ip);
  send(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie() });
}

async function setup(req, res) {
  if (auth.hasPassword()) return send(res, 409, { error: 'A password already exists.' });
  const { password } = await body(req);
  try {
    auth.setPassword(password);
  } catch (err) {
    return send(res, err.status || 400, { error: err.message });
  }
  send(res, 200, { ok: true }, { 'set-cookie': auth.sessionCookie() });
}

async function grade(req, res) {
  const { cardId, grade: g, ms } = await body(req);
  const card = findCard(cardId);
  if (!card) return send(res, 404, { error: 'No such card.' });
  const gradeValue = clamp(parseInt(g, 10) || 0, 0, 3);
  const prev = store.state.review[cardId] || { ease: 2.5, interval: 0, reps: 0, lapses: 0 };
  const next = schedule(prev, gradeValue, Date.now());
  if (!prev.introduced) next.introduced = dayKey();
  else next.introduced = prev.introduced;
  store.state.review[cardId] = next;
  store.state.attempts.push({ card: cardId, mode: 'review', ok: gradeValue > 0, grade: gradeValue, ms: ms || 0, at: Date.now() });
  if (store.state.attempts.length > 12000) store.state.attempts.splice(0, store.state.attempts.length - 12000);
  store.save();
  const pool = allCards();
  const rev = store.state.review;
  send(res, 200, {
    ok: true,
    next,
    counts: {
      cards: pool.length,
      due: pool.filter((c) => rev[c.id] && rev[c.id].due <= Date.now()).length,
      fresh: pool.filter((c) => !rev[c.id]).length
    }
  });
}

async function attempt(req, res) {
  const b = await body(req);
  const card = b.cardId ? findCard(b.cardId) : null;
  store.state.attempts.push({
    card: card ? card.id : null,
    mode: String(b.mode || 'drill').slice(0, 24),
    ok: Boolean(b.ok),
    ms: Number(b.ms) || 0,
    detail: b.detail ? String(b.detail).slice(0, 120) : undefined,
    at: Date.now()
  });
  if (store.state.attempts.length > 12000) store.state.attempts.splice(0, store.state.attempts.length - 12000);
  store.save();
  send(res, 200, { ok: true });
}

async function saveReading(req, res, id) {
  const text = content.texts.find((t) => t.id === id);
  if (!text) return send(res, 404, { error: 'No such text.' });
  const { score, total } = await body(req);
  const prev = store.state.readings[id] || { best: 0 };
  store.state.readings[id] = {
    done: true,
    best: Math.max(prev.best || 0, Number(score) || 0),
    total: Number(total) || text.quiz.length,
    at: Date.now()
  };
  store.state.attempts.push({ card: null, mode: 'reading', ok: score >= Math.ceil((Number(total) || text.quiz.length) * 0.6), detail: id, at: Date.now() });
  store.save();
  send(res, 200, { ok: true, reading: store.state.readings[id] });
}

function dictEntries() {
  const map = new Map();
  for (const c of allCards()) {
    map.set(c.hanzi, { hanzi: c.hanzi, pinyin: c.pinyin, en: c.en, tags: c.tags || [] });
  }
  for (const t of content.texts) {
    for (const g of t.glossary) {
      if (!map.has(g.hanzi)) map.set(g.hanzi, { hanzi: g.hanzi, pinyin: g.pinyin, en: g.en, tags: [] });
    }
  }
  return [...map.values()];
}

async function createCard(req, res) {
  const b = await body(req);
  const hanzi = String(b.hanzi || '').trim();
  const pinyin = String(b.pinyin || '').trim();
  const en = String(b.en || '').trim();
  if (!hanzi || !pinyin || !en) return send(res, 400, { error: 'hanzi, pinyin and meaning are required.' });
  if (hanzi.length > 80 || pinyin.length > 120 || en.length > 160) return send(res, 400, { error: 'That entry is too long.' });
  const ex = b.exHanzi
    ? { h: String(b.exHanzi).slice(0, 200), p: String(b.exPinyin || '').slice(0, 240), en: String(b.exEn || '').slice(0, 240) }
    : null;
  const card = {
    id: `u-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    hanzi,
    pinyin,
    en,
    type: ['word', 'phrase', 'sentence'].includes(b.type) ? b.type : /[。？！]$/.test(hanzi) || hanzi.length > 9 ? 'sentence' : 'word',
    tags: Array.isArray(b.tags) ? b.tags.map((t) => String(t).slice(0, 20)).slice(0, 6) : [],
    ex,
    mine: true
  };
  store.state.cards.push(card);
  store.save();
  send(res, 200, { card: publicCard(card) });
}

async function deleteCard(req, res, id) {
  const card = findCard(id);
  if (!card) return send(res, 404, { error: 'No such card.' });
  const mine = store.state.cards.findIndex((c) => c.id === id);
  if (mine >= 0) store.state.cards.splice(mine, 1);
  else if (!store.state.hidden.includes(id)) store.state.hidden.push(id);
  delete store.state.review[id];
  store.save();
  send(res, 200, { ok: true });
}

async function settings(req, res) {
  const b = await body(req);
  const s = store.state.settings;
  if (b.goal != null) s.goal = clamp(parseInt(b.goal, 10) || 20, 5, 200);
  if (b.newPerDay != null) {
    const n = parseInt(b.newPerDay, 10);
    // 0 is a real choice (no new words today), not a missing value.
    if (Number.isFinite(n)) s.newPerDay = clamp(n, 0, 50);
  }
  if (b.theme === 'dark' || b.theme === 'light') s.theme = b.theme;
  if (b.rate != null) s.rate = clamp(Number(b.rate) || 0.9, 0.5, 1.3);
  if (typeof b.name === 'string') s.name = b.name.slice(0, 40);
  if (b.password) {
    if (!auth.verifyPassword(b.currentPassword)) return send(res, 403, { error: 'Current password is wrong.' });
    auth.setPassword(b.password);
  }
  store.save();
  send(res, 200, { settings: s });
}

function exportAll(res) {
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'zhixing',
      version: 1,
      ...store.state
    },
    null,
    2
  );
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': `attachment; filename="zhixing-${dayKey()}.json"`,
    'content-length': Buffer.byteLength(payload)
  });
  res.end(payload);
}

const routes = [
  ['GET', /^\/bootstrap$/, (req, res) => send(res, 200, bootstrap())],
  ['GET', /^\/session$/, (req, res, url) => send(res, 200, session(url))],
  ['GET', /^\/write$/, (req, res, url) => send(res, 200, typing(url))],
  ['POST', /^\/grade$/, grade],
  ['POST', /^\/attempt$/, attempt],
  ['GET', /^\/readings$/, (req, res) =>
    send(res, 200, {
      readings: store.state.readings,
      texts: content.texts.map((t) => ({
        id: t.id,
        title: t.title,
        scene: t.scene,
        level: t.level,
        minutes: t.minutes,
        intro: t.intro,
        lines: t.body.length,
        quiz: t.quiz.length
      }))
    })],
  ['GET', /^\/readings\/([\w-]+)$/, (req, res, url, m) => {
    const t = content.texts.find((x) => x.id === m[1]);
    if (!t) return send(res, 404, { error: 'No such text.' });
    send(res, 200, { text: t, progress: store.state.readings[t.id] || null });
  }],
  ['POST', /^\/readings\/([\w-]+)$/, (req, res, url, m) => saveReading(req, res, m[1])],
  ['GET', /^\/lab$/, (req, res) => send(res, 200, content.lab)],
  ['GET', /^\/basics$/, (req, res) => send(res, 200, { lessons: content.basics, done: store.state.basics })],
  ['POST', /^\/basics\/([\w-]+)$/, (req, res, url, m) => {
    const lesson = content.basics.find((l) => l.id === m[1]);
    if (!lesson) return send(res, 404, { error: 'No such lesson.' });
    store.state.basics[lesson.id] = { done: true, at: Date.now() };
    store.save();
    send(res, 200, { ok: true, done: store.state.basics });
  }],
  ['GET', /^\/chapters$/, (req, res) => send(res, 200, { chapters: chapterMeta(), done: store.state.basics })],
  ['GET', /^\/dictionary$/, (req, res) => send(res, 200, dictionary())],
  ['GET', /^\/dict$/, (req, res) => send(res, 200, { words: dictEntries() })],
  ['GET', /^\/cards$/, (req, res) => send(res, 200, { cards: allCards().map(publicCard) })],
  ['POST', /^\/cards$/, createCard],
  ['DELETE', /^\/cards\/([\w-]+)$/, (req, res, url, m) => deleteCard(req, res, m[1])],
  ['GET', /^\/stats$/, (req, res) => send(res, 200, stats())],
  ['POST', /^\/settings$/, settings],
  ['GET', /^\/export$/, (req, res) => exportAll(res)]
];

export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/^\/api/, '') || '/';
  try {
    if (path === '/me' && req.method === 'GET') {
      return send(res, 200, { authed: auth.isAuthed(req), hasPassword: auth.hasPassword() });
    }
    if (path === '/setup' && req.method === 'POST') return await setup(req, res);
    if (path === '/login' && req.method === 'POST') return await login(req, res);
    if (path === '/logout' && req.method === 'POST') {
      return send(res, 200, { ok: true }, { 'set-cookie': auth.clearCookie() });
    }

    if (!auth.isAuthed(req)) return send(res, 401, { error: 'Not signed in.' });

    for (const [method, re, handler] of routes) {
      if (req.method !== method) continue;
      const m = path.match(re);
      if (m) return await handler(req, res, url, m);
    }
    send(res, 404, { error: `No route for ${req.method} ${path}` });
  } catch (err) {
    console.error('[api]', err);
    if (!res.headersSent) send(res, err.status || 500, { error: err.message || 'Server error' });
  }
}
