import { api, onUnauth } from './api.js';
import { h, icon, toast, openModal, errorBox } from './ui.js';
import { loadDict } from './dict.js';
import { initSpeech, stopSpeaking, stopListening, setRate } from './speech.js';
import authScreen from './views/auth.js';
import todayView from './views/today.js';
import reviewView from './views/review.js';
import writeView from './views/write.js';
import readView from './views/read.js';
import computerView from './views/computer.js';
import speakView from './views/speak.js';
import addView from './views/add.js';
import progressView from './views/progress.js';
import basicsView from './views/basics.js';
import dictView from './views/dict.js';

const NAV = [
  { id: 'today', label: 'Today', zh: '今天', icon: 'sun' },
  { id: 'basics', label: 'Basics', zh: '基础', icon: 'blocks' },
  { id: 'review', label: 'Review', zh: '复习', icon: 'layers' },
  { id: 'write', label: 'Type', zh: '打字', icon: 'keyboard' },
  { id: 'read', label: 'Read', zh: '阅读', icon: 'book' },
  { id: 'dict', label: 'Words', zh: '词典', icon: 'words' },
  { id: 'computer', label: 'Computer', zh: '电脑', icon: 'monitor' },
  { id: 'speak', label: 'Speak', zh: '口语', icon: 'mic' },
  { id: 'add', label: 'Add', zh: '添加', icon: 'plus' },
  { id: 'progress', label: 'Progress', zh: '进度', icon: 'chart' }
];

const VIEWS = {
  today: todayView,
  basics: basicsView,
  review: reviewView,
  write: writeView,
  read: readView,
  dict: dictView,
  computer: computerView,
  speak: speakView,
  add: addView,
  progress: progressView
};

const app = { bootstrap: null, settings: null };
let controller = null;

function applyTheme(theme) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#e9f1ee' : '#06110e');
}

const navigate = (path) => {
  const next = `#/${path}`;
  // Moving to the route we are already on fires no hashchange, so a button
  // like "Another set" would do nothing. Route again by hand.
  if (location.hash === next) {
    route();
    return;
  }
  location.hash = next;
};

async function reload() {
  app.bootstrap = await api.get('/api/bootstrap');
  app.settings = app.bootstrap.settings;
}

async function toggleTheme() {
  const next = app.settings?.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
  if (app.settings) app.settings.theme = next;
  try {
    await api.post('/api/settings', { theme: next });
  } catch {}
}

function buildShell() {
  const root = document.getElementById('app');
  const nav = h(
    'nav',
    { class: 'nav', 'aria-label': 'Sections' },
    NAV.map((item) =>
      h(
        'a',
        { class: 'nav-item', href: `#/${item.id}`, dataset: { id: item.id } },
        h('span', { class: 'ni-icon', html: icon(item.icon, 19) }),
        h('span', { class: 'ni-label' }, item.label),
        h('span', { class: 'ni-zh' }, item.zh)
      )
    )
  );

  const rail = h(
    'aside',
    { class: 'rail glass fluted' },
    h(
      'a',
      { class: 'brand', href: '#/today' },
      h('span', { class: 'brand-mark', html: icon('spark', 18) }),
      h('span', { class: 'brand-text' }, h('strong', {}, '知星'), h('small', {}, 'Zhīxīng'))
    ),
    nav,
    h(
      'div',
      { class: 'rail-foot' },
      h('button', { class: 'rail-btn', type: 'button', onclick: toggleTheme }, h('span', { html: icon('moon', 16) }), h('span', {}, 'Theme')),
      h('button', { class: 'rail-btn', type: 'button', onclick: openSettings }, h('span', { html: icon('sliders', 16) }), h('span', {}, 'Settings')),
      h(
        'button',
        {
          class: 'rail-btn',
          type: 'button',
          onclick: async () => {
            try {
              await api.post('/api/logout');
            } catch {}
            location.hash = '';
            location.reload();
          }
        },
        h('span', { html: icon('logout', 16) }),
        h('span', {}, 'Lock')
      )
    )
  );

  root.replaceChildren(
    h('div', { class: 'shell' }, rail, h('main', { class: 'main' }, h('div', { class: 'view', id: 'view' })))
  );
}

async function route() {
  controller?.abort();
  controller = new AbortController();
  stopSpeaking();
  stopListening();

  const view = document.getElementById('view');
  if (!view) return;

  const raw = location.hash.replace(/^#\/?/, '') || 'today';
  const [name, ...params] = raw.split('/');
  const entry = NAV.find((n) => n.id === name) || NAV[0];

  document.querySelectorAll('.nav-item').forEach((a) => {
    const on = a.dataset.id === entry.id;
    a.classList.toggle('is-active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  view.replaceChildren(h('div', { class: 'loading' }, '载入中'));
  window.scrollTo(0, 0);

  try {
    await VIEWS[entry.id](view, { app, signal: controller.signal, navigate, reload }, params);
  } catch (err) {
    if (err.message === 'unauthorized') return;
    view.replaceChildren(errorBox(err));
  }
}

function openSettings() {
  const s = { ...(app.settings || {}) };
  const nameI = h('input', { class: 'input', value: s.name || '', placeholder: 'Your name', maxlength: '40' });
  const goalI = h('input', { class: 'input', type: 'number', min: '5', max: '200', value: String(s.goal ?? 20) });
  const rateI = h('input', { class: 'input', type: 'range', min: '0.6', max: '1.2', step: '0.05', value: String(s.rate ?? 0.9) });
  const curI = h('input', { class: 'input', type: 'password', placeholder: 'Current passphrase', autocomplete: 'current-password' });
  const passI = h('input', { class: 'input', type: 'password', placeholder: 'New passphrase (leave blank to keep)', autocomplete: 'new-password' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save');

  const form = h(
    'form',
    { class: 'stack' },
    h('div', { class: 'form-grid' },
      h('div', { class: 'field' }, h('label', {}, 'Name'), nameI),
      h('div', { class: 'field' }, h('label', {}, 'Daily goal'), goalI)
    ),
    h('div', { class: 'form-grid' },
      h('div', { class: 'field' },
        h('label', {}, 'New cards'),
        h('p', { class: 'tiny faint' }, 'No daily cap — every word from a chapter you finish is in review.')
      ),
      h('div', { class: 'field' }, h('label', {}, 'Speech speed'), rateI)
    ),
    h('hr', { class: 'divider' }),
    h('h3', {}, 'Passphrase'),
    h('div', { class: 'form-grid' }, curI, passI),
    h('hr', { class: 'divider' }),
    h(
      'div',
      { class: 'row' },
      save,
      h('a', { class: 'btn ghost', href: '/api/export', download: '' }, h('span', { html: icon('download', 16) }), 'Backup'),
      h('span', { class: 'tiny faint', style: { marginLeft: 'auto' } }, 'Everything stays in ./data')
    )
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    save.disabled = true;
    const payload = {
      name: nameI.value,
      goal: Number(goalI.value),
      rate: Number(rateI.value)
    };
    if (passI.value) {
      payload.password = passI.value;
      payload.currentPassword = curI.value;
    }
    try {
      const res = await api.post('/api/settings', payload);
      app.settings = res.settings;
      setRate(res.settings.rate);
      if (res.settings.name) app.settings.name = res.settings.name;
      toast('Saved');
      modal.close();
      route();
    } catch (err) {
      toast(err.message);
      save.disabled = false;
    }
  });

  const modal = openModal(form, { title: '设置 Settings' });
}

async function enterApp() {
  initSpeech();
  await loadDict();
  await reload();
  applyTheme(app.settings?.theme);
  setRate(app.settings?.rate);
  buildShell();
  if (!location.hash) location.hash = '#/today';
  await route();
}

async function boot() {
  try {
    const me = await api.get('/api/me');
    if (!me.authed) {
      document.getElementById('app').replaceChildren(authScreen(me.hasPassword, () => enterApp()));
      return;
    }
    await enterApp();
  } catch (err) {
    document.getElementById('app').replaceChildren(
      h('div', { class: 'auth-wrap' }, errorBox(err))
    );
  }
}

onUnauth(() => {
  if (!document.querySelector('.auth-card')) boot();
});

window.addEventListener('hashchange', route);

const netStatus = () => document.body.classList.toggle('is-offline', !navigator.onLine);
window.addEventListener('online', netStatus);
window.addEventListener('offline', netStatus);
netStatus();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // A new worker taking over means the code on the page is one deploy behind;
  // reload once so the open app is the one the server is serving. A page that
  // started without a controller is the first install calling clients.claim(),
  // not an update: reloading there can restart the install again and again
  // (desktop Safari does this) and turns the tab into a refresh loop.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    // At most one reload per half minute, so a worker that keeps being
    // replaced can never hold the tab in a refresh loop.
    let last = 0;
    try {
      last = Number(sessionStorage.getItem('zx-sw-reload') || 0);
    } catch {}
    if (Date.now() - last < 30000) return;
    reloaded = true;
    try {
      sessionStorage.setItem('zx-sw-reload', String(Date.now()));
    } catch {}
    location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      // updateViaCache: 'none' so a CDN cache header cannot pin an old worker.
      .register('/sw.js', { updateViaCache: 'none' })
      // Ask for a new worker on every open: a deploy is otherwise only noticed
      // when the browser happens to check on its own.
      .then((reg) => reg.update())
      .catch(() => {});
  });
}

boot();
