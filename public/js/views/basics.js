import { api } from '../api.js';
import { h, icon, speakButton } from '../ui.js';

const DAY = 86400000;

const seedOf = (text) => {
  let x = 2166136261;
  for (const ch of String(text)) {
    x ^= ch.codePointAt(0);
    x = Math.imul(x, 16777619);
  }
  return x >>> 0;
};

function shuffled(list, seed) {
  const a = list.slice();
  let s = seed >>> 0 || 1;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

const punctOf = (step) => step.punct || '。';
const sentenceOf = (step) => step.parts.join('') + punctOf(step);

/* ── sentence builder ───────────────────────────────────────── */

function builder(step, key, onSolved = () => {}) {
  const tiles = step.parts.map((text) => ({ text, picked: false }));
  const bank = shuffled(tiles, seedOf(key));
  const order = [];
  let solved = false;
  let tries = 0;

  const answerRow = h('div', { class: 'answer-row' });
  const bankRow = h('div', { class: 'tile-bank' });
  const message = h('p', { class: 'tiny faint' });
  const hintBtn = h('button', { class: 'btn ghost sm', type: 'button', hidden: true }, 'Show the answer');
  const reveal = h('div', { class: 'build-reveal', hidden: true });

  function solve() {
    solved = true;
    paint();
    reveal.hidden = false;
    reveal.replaceChildren(
      h('div', { class: 'br-hanzi hanzi' }, sentenceOf(step)),
      h('p', { class: 'br-pinyin' }, step.pinyin),
      h('p', { class: 'br-en' }, step.en),
      step.note ? h('p', { class: 'br-note' }, step.note) : null,
      h('div', { class: 'row' }, speakButton(sentenceOf(step), 'icon-btn'))
    );
    message.textContent = '';
    hintBtn.hidden = true;
    onSolved();
  }

  hintBtn.addEventListener('click', solve);

  function check() {
    if (solved || order.length !== tiles.length) return;
    if (order.map((t) => t.text).join('') === step.parts.join('')) {
      solve();
      return;
    }
    tries += 1;
    answerRow.classList.remove('shake');
    void answerRow.offsetWidth;
    answerRow.classList.add('shake');
    message.textContent =
      tries === 1
        ? 'Not that order yet — take a tile back out and try again.'
        : 'Chinese order is subject, then time, then place, then verb. You can look at the answer and move on.';
    if (tries >= 2) hintBtn.hidden = false;
  }

  function paint() {
    const placed = order.map((tile, idx) =>
      h(
        'button',
        {
          class: 'tile-chip placed',
          type: 'button',
          disabled: solved,
          onclick: () => {
            if (solved) return;
            order.splice(idx, 1);
            tile.picked = false;
            paint();
          }
        },
        tile.text
      )
    );
    if (!placed.length) placed.push(h('span', { class: 'tiny faint' }, 'Tap the words below, in order.'));
    answerRow.replaceChildren(...placed);

    bankRow.replaceChildren(
      ...bank
        .filter((t) => !t.picked)
        .map((tile) =>
          h(
            'button',
            {
              class: 'tile-chip',
              type: 'button',
              disabled: solved,
              onclick: () => {
                if (solved) return;
                tile.picked = true;
                order.push(tile);
                paint();
                check();
              }
            },
            tile.text
          )
        )
    );
  }

  paint();

  return h(
    'div',
    { class: 'stack' },
    h('p', { class: 'eyebrow' }, '造句 · build the sentence'),
    h('p', { class: 'build-prompt' }, step.en),
    answerRow,
    bankRow,
    h('div', { class: 'row' }, message, hintBtn),
    reveal
  );
}

/* ── steps ──────────────────────────────────────────────────── */

function stepEl(step, key, onSolved) {
  if (step.kind === 'build') return builder(step, key, onSolved);

  if (step.kind === 'tones') {
    return h(
      'div',
      { class: 'stack' },
      h('h2', { class: 'lesson-h' }, step.title),
      h(
        'div',
        { class: 'tone-table' },
        step.rows.map((r) =>
          h(
            'div',
            { class: 'tone-row' },
            h('span', { class: 'tone-mark' }, r.mark),
            h('div', {},
              h('div', { class: 'tone-pitch' }, `${r.tone} · ${r.pitch}`),
              r.example
                ? h('div', { class: 'tone-ex' }, h('b', {}, r.example.hanzi), r.example.pinyin, '·', r.example.en)
                : null
            ),
            r.example ? speakButton(r.example.hanzi, 'icon-btn') : null
          )
        )
      )
    );
  }

  if (step.kind === 'words') {
    return h(
      'div',
      { class: 'stack' },
      h('h2', { class: 'lesson-h' }, 'Words for this lesson'),
      h(
        'div',
        { class: 'word-grid' },
        step.words.map((w) =>
          h(
            'div',
            { class: 'word-cell' },
            h('span', { class: 'wc-hanzi hanzi' }, w.hanzi),
            h('span', { class: 'wc-pinyin' }, w.pinyin),
            h('span', { class: 'wc-en' }, w.en),
            speakButton(w.hanzi, 'icon-btn')
          )
        )
      ),
      h('p', { class: 'tiny faint' }, 'Tap the speaker to hear each one. They will come back in review, in this order.')
    );
  }

  if (step.kind === 'tip') {
    return h(
      'div',
      { class: 'stack tip-block' },
      h('p', { class: 'eyebrow' }, 'tip · 小提示'),
      h('h2', { class: 'lesson-h' }, step.title),
      h('p', { class: 'lesson-body' }, step.body)
    );
  }

  return h(
    'div',
    { class: 'stack' },
    step.title ? h('h2', { class: 'lesson-h' }, step.title) : null,
    h('p', { class: 'lesson-body' }, step.body)
  );
}

/* ── list ───────────────────────────────────────────────────── */

function lessonCard(lesson, done) {
  const words = lesson.steps
    .filter((s) => s.kind === 'words')
    .reduce((n, s) => n + s.words.length, 0);
  const builds = lesson.steps.filter((s) => s.kind === 'build').length;
  return h(
    'a',
    { class: `lesson-card${done[lesson.id]?.done ? ' is-done' : ''}`, href: `#/basics/${lesson.id}` },
    h('span', { class: 'lc-num' }, `LESSON ${lesson.num}`),
    h('span', { class: 'lc-zh hanzi' }, lesson.zh),
    h('b', {}, lesson.title),
    h('p', {}, lesson.blurb),
    h(
      'span',
      { class: 'lc-meta' },
      h('span', { class: 'chip' }, `${words} new words`),
      builds ? h('span', { class: 'chip' }, `${builds} to build`) : null
    )
  );
}

function index(main, ctx, { lessons, done }) {
  const doneCount = lessons.filter((l) => done[l.id]?.done).length;
  const next = lessons.find((l) => !done[l.id]?.done) || null;

  main.replaceChildren(
    h(
      'div',
      { class: 'page-head' },
      h(
        'div',
        { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '从零开始 · start from zero'),
        h('h1', {}, 'Basics'),
        h('p', { class: 'muted small' }, 'Pinyin, tones, and one sentence pattern per chapter — plus the words that describe the language itself.')
      ),
      h(
        'div',
        { class: 'row' },
        h('span', { class: 'chip jade' }, `${doneCount} / ${lessons.length} lessons`),
        h('span', { class: 'chip' }, 'no handwriting needed')
      )
    ),

    next
      ? h(
          'section',
          { class: 'panel glass spread' },
          h(
            'div',
            { class: 'stack', style: { gap: '4px' } },
            h('p', { class: 'eyebrow' }, `next · 第 ${Number(next.num)} 课`),
            h('h2', { class: 'lesson-h' }, `${next.zh} — ${next.title}`),
            h('p', { class: 'lesson-body' }, next.blurb)
          ),
          h('a', { class: 'btn primary lg', href: `#/basics/${next.id}` },
            'Continue',
            h('span', { html: icon('arrow', 16) })
          )
        )
      : h(
          'section',
          { class: 'panel glass' },
          h(
            'div',
            { class: 'empty' },
            h('div', { class: 'hanzi', style: { fontSize: '44px', color: 'var(--jade)' } }, '恭喜'),
            h('h2', {}, `All ${lessons.length} lessons done`),
            h('p', { class: 'muted small' }, 'Keep the words alive in review, and build sentences whenever word order starts to feel slippery.')
          )
        ),

    h('div', { class: 'lesson-grid' }, lessons.map((l) => lessonCard(l, done))),

    h(
      'section',
      { class: 'panel glass spread' },
      h(
        'div',
        { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '造句 · sentence building'),
        h('h2', { class: 'lesson-h' }, 'Build eight sentences'),
        h('p', { class: 'muted small' }, 'Word tiles pulled from every lesson and shuffled. The fastest way to feel Chinese word order.')
      ),
      h('a', { class: 'btn', href: '#/basics/practice' }, 'Practise', h('span', { html: icon('arrow', 16) }))
    )
  );
}

/* ── lesson player ──────────────────────────────────────────── */

function play(main, ctx, data, lesson) {
  const steps = lesson.steps;
  let i = 0;

  const stage = h('div', { class: 'panel glass lesson-stage' });
  const dots = h('div', { class: 'lesson-dots' });
  const back = h('button', { class: 'btn ghost', type: 'button' }, h('span', { html: icon('back', 15) }), 'Back');
  const next = h('button', { class: 'btn primary', type: 'button' });

  back.addEventListener('click', () => {
    if (i === 0) return ctx.navigate('basics');
    i -= 1;
    render();
  });

  next.addEventListener('click', () => {
    if (i >= steps.length - 1) return finish();
    i += 1;
    render();
  });

  async function finish() {
    try {
      await api.post(`/api/basics/${lesson.id}`);
    } catch {}
    const idx = data.lessons.findIndex((l) => l.id === lesson.id);
    const nx = data.lessons[idx + 1] || null;
    main.replaceChildren(
      h(
        'div',
        { class: 'panel glass' },
        h(
          'div',
          { class: 'empty' },
          h('div', { class: 'hanzi', style: { fontSize: '46px', color: 'var(--jade)' } }, '好'),
          h('h2', {}, `${lesson.zh} — done`),
          h('p', { class: 'muted small' }, 'These words are now in your review queue, in the order you met them.'),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'center' } },
            nx ? h('a', { class: 'btn primary', href: `#/basics/${nx.id}` }, `Next: ${nx.zh}`) : null,
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('review') }, 'Review these words'),
            h('a', { class: 'btn ghost', href: '#/basics' }, 'All lessons')
          )
        )
      )
    );
  }

  function render() {
    const step = steps[i];
    next.replaceChildren(
      i === steps.length - 1 ? 'Finish lesson' : 'Next',
      h('span', { html: icon('arrow', 15) })
    );
    dots.replaceChildren(
      ...steps.map((_, idx) =>
        h('button', {
          class: `lesson-dot${idx <= i ? ' is-on' : ''}`,
          type: 'button',
          'aria-label': `Step ${idx + 1}`,
          onclick: () => {
            i = idx;
            render();
          }
        })
      )
    );

    stage.replaceChildren(stepEl(step, `${lesson.id}-${i}`, () => { next.disabled = false; }));
    next.disabled = step.kind === 'build';
  }

  main.replaceChildren(
    h(
      'div',
      { class: 'page-head' },
      h(
        'div',
        { class: 'stack', style: { gap: '4px' } },
        h('a', { class: 'eyebrow', href: '#/basics' }, '← basics'),
        h('h1', {}, `第 ${Number(lesson.num)} 课 · ${lesson.zh}`),
        h('p', { class: 'muted small' }, lesson.title)
      ),
      h('span', { class: 'chip' }, `${steps.length} steps`)
    ),
    dots,
    stage,
    h('div', { class: 'lesson-foot' }, back, next)
  );

  render();
}

/* ── free sentence practice ─────────────────────────────────── */

let round = 0;

function practice(main, ctx, lessons) {
  const all = [];
  for (const l of lessons) {
    l.steps.forEach((s, idx) => {
      if (s.kind === 'build') all.push({ step: s, key: `${l.id}-${idx}` });
    });
  }
  const queue = shuffled(all, seedOf(`${Math.floor(Date.now() / DAY)}-${round}`)).slice(0, 8);
  let i = 0;
  round += 1;

  const stage = h('div', { class: 'panel glass lesson-stage' });
  const next = h('button', { class: 'btn primary', type: 'button', disabled: true },
    'Next', h('span', { html: icon('arrow', 15) })
  );

  function done() {
    main.replaceChildren(
      h(
        'div',
        { class: 'panel glass' },
        h(
          'div',
          { class: 'empty' },
          h('div', { class: 'hanzi', style: { fontSize: '44px', color: 'var(--jade)' } }, '完成'),
          h('h2', {}, 'Eight sentences built'),
          h('p', { class: 'muted small' }, 'If any of them felt automatic, that pattern is yours now.'),
          h(
            'div',
            { class: 'row', style: { justifyContent: 'center' } },
            h('button', { class: 'btn primary', type: 'button', onclick: () => practice(main, ctx, lessons) }, 'Another eight'),
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('review') }, 'Review words'),
            h('a', { class: 'btn ghost', href: '#/basics' }, 'Basics')
          )
        )
      )
    );
  }

  function render() {
    if (i >= queue.length) return done();
    next.disabled = true;
    next.replaceChildren(i === queue.length - 1 ? 'Finish' : 'Next', h('span', { html: icon('arrow', 15) }));
    stage.replaceChildren(
      h('p', { class: 'eyebrow' }, `造句 ${i + 1} / ${queue.length}`),
      builder(queue[i].step, `${queue[i].key}-p${round}`, () => { next.disabled = false; })
    );
  }

  next.addEventListener('click', () => {
    i += 1;
    render();
  });

  main.replaceChildren(
    h(
      'div',
      { class: 'page-head' },
      h(
        'div',
        { class: 'stack', style: { gap: '4px' } },
        h('a', { class: 'eyebrow', href: '#/basics' }, '← basics'),
        h('h1', {}, '造句 · build'),
        h('p', { class: 'muted small' }, 'Subject, time, place, verb, object. Drag nothing — just tap in order.')
      ),
      h('span', { class: 'chip' }, '8 sentences')
    ),
    stage,
    h('div', { class: 'lesson-foot' }, h('span'), next)
  );

  render();
}

/* ── entry ──────────────────────────────────────────────────── */

export default async function basicsView(main, ctx, params = []) {
  const data = await api.get('/api/basics');
  if (params[0] === 'practice') return practice(main, ctx, data.lessons);
  const lesson = data.lessons.find((l) => l.id === params[0]);
  if (lesson) return play(main, ctx, data, lesson);
  return index(main, ctx, data);
}
