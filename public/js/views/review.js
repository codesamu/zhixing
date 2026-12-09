import { api } from '../api.js';
import { h, speakButton } from '../ui.js';
import { speak } from '../speech.js';
import { checkPinyin } from '../pinyin.js';

const GRADES = [
  { g: 0, label: '忘了', sub: 'AGAIN', key: '1' },
  { g: 1, label: '有点难', sub: 'HARD', key: '2' },
  { g: 2, label: '记住了', sub: 'GOOD', key: '3' },
  { g: 3, label: '很简单', sub: 'EASY', key: '4' }
];

const HINTS = {
  exact: { cls: 'ok', text: '对 · right' },
  notone: { cls: 'ok', text: '对，声调呢 · right, add the tone' },
  tones: { cls: 'warn', text: '声调不对 · tone is off' },
  wrong: { cls: 'bad', text: '不对 · not yet' }
};

const chapterHead = (c) => (c.num ? `第 ${Number(c.num)} 课 · ${c.title}` : `${c.zh} · ${c.title}`);

export default async function reviewView(main, ctx, params = []) {
  const chapter = params[0] || null;
  const [data, chapterData] = await Promise.all([
    api.get(`/api/session?n=20${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ''}`),
    api.get('/api/chapters')
  ]);
  const { cards } = data;
  const chapters = chapterData.chapters || [];
  const here = chapter ? chapters.find((c) => c.id === chapter) || null : null;

  if (!cards.length) {
    const elsewhere = chapters.filter((c) => c.id !== chapter && (c.due > 0 || c.fresh > 0)).slice(0, 8);
    main.replaceChildren(
      h('div', { class: 'panel glass' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi' }, '空'),
          h('h2', {}, here ? `${here.zh} is clear` : 'Nothing due'),
          h('p', { class: 'muted small' },
            here
              ? 'Nothing due here, and every word in this chapter has been introduced. Pick another chapter.'
              : 'Come back later, or add a phrase you actually need.'
          ),
          h('div', { class: 'row', style: { justifyContent: 'center' } },
            here ? h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('review') }, 'All chapters') : null,
            here ? h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate(`write/${chapter}`) }, 'Type this chapter') : null,
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('read') }, 'Read instead'),
            h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate('add') }, 'Add a phrase')
          ),
          elsewhere.length
            ? h('div', { class: 'chip-row', style: { justifyContent: 'center', marginTop: '12px' } },
                ...elsewhere.map((c) =>
                  h('button', { class: 'chip han', type: 'button', onclick: () => ctx.navigate(`review/${c.id}`) },
                    `${c.zh} · ${c.due || c.fresh}`
                  )
                )
              )
            : null
        )
      )
    );
    return;
  }

  let i = 0;
  let revealed = false;
  let good = 0;
  let startedAt = performance.now();
  const stage = h('div', { class: 'study-card glass' });
  const bar = h('div', { class: 'bar' });
  const counter = h('span', { class: 'chip' });
  const gradeRow = h('div', { class: 'grades', hidden: true });
  const footer = h('div', { class: 'row', style: { justifyContent: 'center' } },
    h('button', { class: 'btn ghost sm', type: 'button', onclick: () => finish() }, 'End session')
  );

  const strip = h('div', { class: 'chip-row' },
    h('button', {
      class: `chip${chapter ? '' : ' is-active'}`,
      type: 'button',
      onclick: () => ctx.navigate('review')
    }, '全部 All'),
    ...chapters.map((c) =>
      h('button', {
        class: `chip han${chapter === c.id ? ' is-active' : ''}`,
        type: 'button',
        title: `${c.cards} cards · ${c.seen} seen · ${c.due} due · ${c.fresh} new`,
        onclick: () => ctx.navigate(`review/${c.id}`)
      }, `${c.zh}${c.due ? ` · ${c.due}` : ''}`)
    )
  );

  main.replaceChildren(
    h('section', { class: 'study' },
      strip,
      here
        ? h('p', { class: 'tiny faint', style: { textAlign: 'center' } }, chapterHead(here))
        : null,
      h('div', { class: 'stack', style: { gap: '8px' } },
        h('div', { class: 'spread' }, h('p', { class: 'eyebrow' }, here ? `复习 · ${here.zh}` : '复习 Review'), counter),
        bar
      ),
      stage,
      gradeRow,
      h('p', { class: 'tiny faint', style: { textAlign: 'center' } },
        'read the characters, type the sound · space reveals · 1–4 grades · the next interval is on each button'
      ),
      footer
    )
  );

  const card = () => cards[i];

  function showGrades() {
    const c = card();
    gradeRow.hidden = false;
    gradeRow.replaceChildren(
      ...GRADES.map((g) =>
        h('button', { class: 'grade', type: 'button', dataset: { g: String(g.g) }, onclick: () => grade(g.g) },
          h('span', {}, g.label),
          h('small', {}, c?.preview?.[g.g] ? `${g.sub} · ${c.preview[g.g]}` : g.sub)
        )
      )
    );
  }

  function exampleOf(c) {
    return c.ex
      ? h('div', { class: 'example' },
          h('div', { class: 'h' }, c.ex.h),
          h('div', { class: 'p' }, c.ex.p),
          h('div', { class: 'e' }, c.ex.en)
        )
      : null;
  }

  function draw() {
    const c = card();
    if (!c) return finish();
    revealed = false;
    startedAt = performance.now();
    gradeRow.hidden = true;
    gradeRow.replaceChildren();
    counter.textContent = `${i + 1} / ${cards.length}`;
    bar.replaceChildren(h('i', { style: { width: `${(i / cards.length) * 100}%` } }));

    const big = c.type === 'sentence' ? 'lg' : 'xl';
    const audio = speakButton(c.hanzi, 'icon-btn');
    const revealEl = h('div', { class: 'stack', style: { alignItems: 'center', gap: '10px' }, hidden: true });
    let answerInput = null;

    function reveal() {
      if (revealed) return;
      revealed = true;
      if (answerInput) answerInput.disabled = true;
      revealEl.hidden = false;
      revealEl.replaceChildren(
        h('div', { class: 'reveal-line' }),
        h('p', { class: 'study-reading', style: { fontSize: '18px' } }, c.pinyin),
        h('p', { class: 'study-sub' }, c.en),
        exampleOf(c),
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => speak(c.hanzi) }, '听 · listen')
      );
      showGrades();
    }
    stage._reveal = reveal;

    // New card: character, sound and meaning are shown together and graded.
    // Nothing to guess — you are learning the reading direction from the start.
    if (c.isNew) {
      stage.replaceChildren(
        h('div', { class: 'stack', style: { alignItems: 'center', gap: '10px' } },
          h('span', { class: 'chip jade' }, '新的 · new'),
          h('div', { class: `hanzi ${big}` }, c.hanzi),
          h('p', { class: 'study-reading' }, c.pinyin),
          h('p', { class: 'study-sub' }, c.en),
          exampleOf(c),
          h('p', { class: 'tiny faint' }, 'Look and listen now. Later you only have to read it back, not write it.')
        ),
        h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '4px' } }, audio)
      );
      revealed = true;
      showGrades();
      return;
    }

    // A card with no romanisation can only be recalled from the meaning.
    if (!c.pinyin) {
      stage.replaceChildren(
        h('div', { class: 'stack', style: { alignItems: 'center', gap: '10px' } },
          ...(c.tags || []).slice(0, 2).map((t) => h('span', { class: 'chip han' }, t)),
          h('div', { class: `hanzi ${big}` }, c.hanzi),
          h('p', { class: 'tiny faint' }, 'What does it mean?')
        ),
        h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '4px' } },
          audio,
          h('button', { class: 'btn sm', type: 'button', onclick: () => reveal() }, 'Reveal')
        ),
        revealEl
      );
      return;
    }

    // Reading card: the character is on screen, you produce the sound.
    const input = h('input', {
      class: 'pinyin-input',
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': 'Pinyin for this character',
      placeholder: 'wo3 · wǒ · wo'
    });
    const result = h('p', { class: 'pinyin-result', hidden: true });
    let attempts = 0;
    answerInput = input;

    const check = () => {
      if (revealed) return;
      const value = input.value.trim();
      const r = checkPinyin(c.pinyin, value);
      if (r.level === 'empty') return;
      attempts += 1;
      const hint = HINTS[r.level];
      const correct = r.level === 'exact' || r.level === 'notone';
      input.classList.toggle('ok', correct);
      input.classList.toggle('bad', !correct);
      result.hidden = false;
      result.className = `pinyin-result ${hint.cls}`;
      result.replaceChildren(h('b', {}, hint.text));
      if (r.level !== 'exact') result.append('  ', h('span', { class: 'pinyin-answer' }, c.pinyin));
      // The full answer appears once the sound is right, or after two misses.
      if (correct || attempts >= 2) reveal();
    };

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        check();
      }
    });

    stage.replaceChildren(
      h('div', { class: 'stack', style: { alignItems: 'center', gap: '10px' } },
        ...(c.tags || []).slice(0, 2).map((t) => h('span', { class: 'chip han' }, t)),
        h('div', { class: `hanzi ${big}` }, c.hanzi),
        h('p', { class: 'tiny faint' }, '读出来 · type the sound — tones welcome, not required'),
        input,
        h('div', { class: 'row', style: { justifyContent: 'center' } },
          h('button', { class: 'btn primary sm', type: 'button', onclick: check }, '检查 Check'),
          h('button', { class: 'btn ghost sm', type: 'button', onclick: () => reveal() }, '答案 Answer')
        ),
        result
      ),
      h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '4px' } },
        audio,
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => ctx.navigate('write') }, 'Type it')
      ),
      revealEl
    );

    // A keyboard is the point here; do not pop the soft keyboard on touch.
    if (window.matchMedia?.('(hover: hover)').matches) input.focus();
  }

  async function grade(value) {
    const c = card();
    if (!c) return;
    if (value >= 2) good += 1;
    const ms = Math.round(performance.now() - startedAt);
    i += 1;
    if (i >= cards.length) finish();
    else draw();
    try {
      await api.post('/api/grade', { cardId: c.id, grade: value, ms });
    } catch {}
  }

  async function finish() {
    const answered = Math.min(i, cards.length);
    main.replaceChildren(
      h('div', { class: 'panel glass' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi', style: { color: 'var(--jade)' } }, answered >= cards.length ? '完成' : '收工'),
          h('h2', {}, answered ? `${answered} 张卡 · ${Math.round((good / answered) * 100)}% felt right` : 'Session ended early'),
          h('p', { class: 'muted small' }, 'The rest will come back when they are due.'),
          h('div', { class: 'row', style: { justifyContent: 'center' } },
            h('button', {
              class: 'btn primary',
              type: 'button',
              onclick: () => ctx.navigate(chapter ? `review/${chapter}` : 'review')
            }, 'Another set'),
            chapter
              ? h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate(`write/${chapter}`) }, 'Type these')
              : null,
            h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate('today') }, 'Done')
          )
        )
      )
    );
  }

  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    // Let buttons keep their native Enter/Space activation.
    if (e.target instanceof Element && e.target.closest('button, a')) return;
    if (e.code === 'Space' || e.key === 'Enter') {
      e.preventDefault();
      if (!revealed) stage._reveal?.();
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= 4 && revealed) {
      e.preventDefault();
      grade(n - 1);
    }
  };
  document.addEventListener('keydown', onKey, { signal: ctx.signal });

  draw();
}
