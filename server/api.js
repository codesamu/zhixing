import crypto from 'node:crypto';
import { store } from './store.js';
import { content } from './content.js';
import * as auth from './auth.js';
import { schedule } from './srs.js';

const DAY = 86400000;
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
const dayNumber = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / DAY);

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

function countIntroducedToday() {
  const today = dayKey();
  return Object.values(store.state.review).filter((r) => r.introduced === today).length;
}

function rotate(list, by) {
  if (!list.length) return list;
  const k = ((by % list.length) + list.length) % list.length;
  return list.slice(k).concat(list.slice(0, k));
}

function publicCard(card) {
  const st = store.state.review[card.id];
  return {
    id: card.id,
    hanzi: card.hanzi,
    pinyin: card.pinyin,
    en: card.en,
    type: card.type || 'word',
    tags: card.tags || [],
    ex: card.ex || null,
    isNew: !st,
    st: st
      ? { due: st.due, interval: st.interval, ease: st.ease, reps: st.reps, lapses: st.lapses, last: st.last }
      : null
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

function stats() {
  const attempts = store.state.attempts;
  const days = activity();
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
  const now = Date.now();
  const pool = allCards().filter((c) => !type || (c.type || 'word') === type);
  const rev = store.state.review;

  const due = pool
    .filter((c) => rev[c.id] && rev[c.id].due <= now)
    .sort((a, b) => rev[a.id].due - rev[b.id].due);
  // Course material first: the basics cards come in the order the lessons
  // teach them, so a beginner meets 我 before 双击. Everything else keeps the
  // daily rotation.
  const unseen = pool.filter((c) => !rev[c.id]);
  const freshAll = unseen
    .filter((c) => c.level === 1)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .concat(rotate(unseen.filter((c) => c.level !== 1), dayNumber()));
  const budget = Math.max(0, store.state.settings.newPerDay - countIntroducedToday());
  const fresh = freshAll.slice(0, budget);

  const picks = due.slice(0, n);
  for (const f of fresh) {
    if (picks.length >= n) break;
    picks.push(f);
  }
  // A quiet day with nothing due and no new budget left still deserves a
  // session: fall back to the soonest cards.
  if (!picks.length) {
    const soon = pool.filter((c) => rev[c.id]).sort((a, b) => rev[a.id].due - rev[b.id].due).slice(0, Math.min(n, 8));
    picks.push(...soon);
  }

  return { cards: picks.map(publicCard), due: due.length, fresh: fresh.length };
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
  if (b.newPerDay != null) s.newPerDay = clamp(parseInt(b.newPerDay, 10) || 8, 0, 50);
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
