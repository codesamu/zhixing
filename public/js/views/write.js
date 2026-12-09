import { api } from '../api.js';
import { h, icon, speakButton, toast, barEl } from '../ui.js';
import { normalizeHan, spokenScore, speak } from '../speech.js';
import { shuffle } from '../drills.js';

const MODES = [
  { id: 'word', label: '词 Words' },
  { id: 'sentence', label: '句 Sentences' },
  { id: 'pick', label: '选字 Pick' }
];

/** Per-character correctness aligned to the *displayed* string. */
function markTarget(target, typed) {
  const raw = Array.from(target);
  const idxMap = [];
  raw.forEach((ch, i) => {
    if (normalizeHan(ch)) idxMap.push(i);
  });
  const { marks } = spokenScore(target, typed);
  const out = new Array(raw.length).fill(true);
  idxMap.forEach((ri, k) => {
    out[ri] = Boolean(marks[k]);
  });
  return out;
}

export default async function writeView(main, ctx, params = []) {
  const chapter = params[0] || null;
  const cache = new Map();
  let chapterLabel = '';
  if (chapter) {
    try {
      const { chapters } = await api.get('/api/chapters');
      const found = chapters.find((c) => c.id === chapter);
      if (found) chapterLabel = found.zh;
    } catch {}
  }
  let lab = null;
  const state = { mode: 'word', i: 0, done: 0, items: [], total: 0 };

  const body = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    ...MODES.map((m) =>
      h('button', { class: 'tab', type: 'button', role: 'tab', dataset: { id: m.id }, onclick: () => switchMode(m.id) }, m.label)
    )
  );

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '打字 · typing'),
        h('h1', {}, 'Write it on a keyboard'),
        h('p', { class: 'lede' },
          'Recognising 保存 is easier than producing it. Here you type the characters with your own IME — the skill that makes a Chinese computer usable.'
        )
      ),
      h('div', { class: 'row' },
        chapter
          ? h('a', { class: 'chip han', href: '#/write', title: 'All words' }, `${chapterLabel || chapter} ×`)
          : null,
        h('span', { class: 'chip jade' }, '电脑技能')
      )
    ),
    tabs,
    body
  );

  function switchMode(id) {
    state.mode = id;
    state.i = 0;
    state.done = 0;
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.id === id));
    draw();
  }

  async function queue(mode) {
    if (mode === 'pick') {
      if (!lab) lab = await api.get('/api/lab');
      return shuffle(lab.homophones)
        .slice(0, 10)
        .map((x) => ({
          kind: 'pick',
          prompt: x.en,
          sub: `${x.pinyin} · ${x.tone}`,
          target: x.answer,
          options: shuffle([x.answer, ...x.others]).slice(0, 4)
        }));
    }
    const key = chapter ? `${mode}:${chapter}` : mode;
    if (!cache.has(key)) {
      const res = await api.get(
        `/api/session?n=12&type=${mode}${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ''}`
      );
      cache.set(key, res.cards);
    }
    // No pinyin on the prompt: copying the romanisation in green teaches nothing.
    return cache.get(key).map((c) => ({
      kind: 'type',
      prompt: c.en,
      target: c.hanzi,
      card: c
    }));
  }

  async function draw() {
    body.replaceChildren(h('div', { class: 'loading' }, '载入中'));
    let items;
    try {
      items = await queue(state.mode);
    } catch (err) {
      body.replaceChildren(h('div', { class: 'panel glass' }, h('p', {}, err.message)));
      return;
    }
    if (!items.length) {
      body.replaceChildren(
        h('div', { class: 'panel glass' },
          h('div', { class: 'empty' },
            h('div', { class: 'hanzi' }, '空'),
            h('p', { class: 'muted small' }, 'Nothing queued for this mode yet. Add a phrase first.'),
            h('button', { class: 'btn sm', type: 'button', onclick: () => ctx.navigate('add') }, 'Add a phrase')
          )
        )
      );
      return;
    }
    state.items = items;
    state.total = items.length;
    state.i = Math.min(state.i, items.length - 1);
    paint();
  }

  function progressRow() {
    return h('div', { class: 'stack', style: { gap: '6px' } },
      h('div', { class: 'spread' },
        h('span', { class: 'chip' }, `${state.done} correct`),
        h('span', { class: 'tiny faint' }, `${state.i + 1} / ${state.items.length}`)
      ),
      barEl(state.i, state.items.length)
    );
  }

  function paint() {
    const item = state.items[state.i];
    if (!item) return summary();

    let finished = false;
    let tries = 0;
    let recorded = false;

    const feedback = h('div', { class: 'stack' });
    const next = () => {
      state.i += 1;
      if (state.i >= state.items.length) summary();
      else paint();
    };

    if (item.kind === 'type') {
      const input = h('input', {
        class: 'answer-input',
        type: 'text',
        lang: 'zh',
        id: 'answer',
        autocapitalize: 'off',
        autocomplete: 'off',
        spellcheck: 'false',
        placeholder: '在这里打字…',
        'aria-label': 'Type the Chinese characters'
      });

      const hint = h('span', { class: 'tiny faint' });

      const showResult = (ok, final, typed) => {
        const marks = markTarget(item.target, typed);
        const chars = Array.from(item.target);
        feedback.replaceChildren(
          h('div', { class: `feedback ${ok ? 'ok' : 'bad'}`, style: { width: '100%' } },
            h('b', {}, ok ? '对了 · correct' : final ? '答案是 · the answer' : '还不对 · not yet'),
            h('div', { class: 'diff', style: { marginTop: '8px' } },
              chars.map((ch, idx) => h('span', { class: marks[idx] ? 'ok' : final ? 'bad' : 'miss' }, ch))
            ),
            typed ? h('div', { class: 'said', style: { marginTop: '6px' } }, `你打的：${typed}`) : null
          ),
          h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
            final
              ? h('button', { class: 'btn primary', type: 'button', onclick: next }, state.i === state.items.length - 1 ? 'See results' : 'Next')
              : h('span', { class: 'tiny faint' }, '改一下，再按 Enter')
          )
        );
      };

      const check = () => {
        if (finished) return next();
        const typed = input.value.trim();
        if (!typed) {
          toast('先打点字 · type something first');
          input.focus();
          return;
        }
        const ok = normalizeHan(typed) === normalizeHan(item.target);
        if (!recorded) {
          record(item, ok);
          recorded = true;
        }
        if (ok) {
          finished = true;
          state.done += 1;
          input.classList.add('ok');
          input.classList.remove('bad');
          input.disabled = true;
          showResult(true, true, typed);
          feedback.querySelector('button')?.focus();
        } else {
          tries += 1;
          input.classList.add('bad');
          if (tries >= 2) {
            finished = true;
            input.disabled = true;
            showResult(false, true, typed);
            feedback.querySelector('button')?.focus();
          } else {
            showResult(false, false, typed);
            input.select();
          }
        }
      };

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          check();
        } else if (e.key === 'Escape') {
          input.value = '';
          input.classList.remove('bad', 'ok');
        }
      });

      body.replaceChildren(
        progressRow(),
        h('div', { class: 'panel glass stack', style: { padding: '28px' } },
          h('p', { class: 'eyebrow' }, 'Type this in Chinese'),
          h('p', { style: { fontSize: 'clamp(21px, 3.2vw, 28px)', fontWeight: '600', lineHeight: '1.35' } }, item.prompt),
          h('div', { class: 'row' },
            h('span', { class: 'tiny faint' }, '意思 → 汉字'),
            item.card ? speakButton(item.card.hanzi, 'icon-btn') : null,
            item.card
              ? h('button', {
                  class: 'btn ghost sm',
                  type: 'button',
                  onclick: (e) => {
                    hint.textContent = item.card.pinyin;
                    hint.className = 'pinyin-answer';
                    e.currentTarget.remove();
                  }
                }, '拼音')
              : null,
            hint
          ),
          h('div', { class: 'field', style: { marginTop: '6px' } },
            h('label', { for: 'answer' }, '汉字 · characters'),
            input
          ),
          h('div', { class: 'row' },
            h('button', { class: 'btn primary', type: 'button', onclick: check }, '检查 Check'),
            h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { input.value = item.target; input.focus(); } }, 'Show answer'),
            h('span', { class: 'tiny faint', style: { marginLeft: 'auto' } }, 'Shift toggles 中/英')
          ),
          feedback
        ),
        imeHelp()
      );
      setTimeout(() => input.focus(), 30);
    } else {
      const options = h('div', { class: 'options' });
      const buttons = item.options.map((opt, idx) =>
        h('button', { class: 'option', type: 'button', onclick: (e) => choose(idx, e.currentTarget) },
          h('span', { class: 'opt-key' }, String(idx + 1)),
          h('span', { class: 'opt-zh' }, opt)
        )
      );
      options.append(...buttons);

      function choose(idx, el) {
        if (finished) return;
        finished = true;
        const ok = item.options[idx] === item.target;
        buttons.forEach((b, k) => {
          b.disabled = true;
          if (item.options[k] === item.target) b.classList.add('correct');
        });
        if (!ok) el.classList.add('wrong');
        else state.done += 1;
        record(item, ok);
        speak(item.target);
        feedback.replaceChildren(
          h('div', { class: `feedback ${ok ? 'ok' : 'bad'}` }, ok ? '对 — that is the one.' : `应该是 ${item.target}`),
          h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
            h('button', { class: 'btn primary', type: 'button', onclick: next }, state.i === state.items.length - 1 ? 'See results' : 'Next')
          )
        );
        feedback.querySelector('button')?.focus();
      }

      body.replaceChildren(
        progressRow(),
        h('div', { class: 'panel glass stack', style: { padding: '28px' } },
          h('p', { class: 'eyebrow' }, 'Same pinyin — which character?'),
          h('p', { style: { fontSize: '22px', fontWeight: '600' } }, item.prompt),
          h('p', { style: { color: 'var(--jade)', fontFamily: 'var(--mono)', fontSize: '15px' } }, item.sub),
          options,
          h('p', { class: 'tiny faint' }, 'This is exactly the candidate list your IME shows. Meaning decides, not sound.'),
          feedback
        ),
        imeHelp()
      );
    }
  }

  function summary() {
    const pct = state.total ? Math.round((state.done / state.total) * 100) : 0;
    body.replaceChildren(
      h('div', { class: 'panel glass' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi', style: { color: 'var(--jade)' } }, pct >= 70 ? '好' : '练'),
          h('h2', {}, `${state.done} / ${state.total} typed correctly`),
          h('p', { class: 'muted small' }, pct >= 70 ? 'Your IME is doing its job.' : 'What you missed is now in review.'),
          h('div', { class: 'row', style: { justifyContent: 'center' } },
            h('button', {
              class: 'btn primary',
              type: 'button',
              onclick: () => {
                cache.clear();
                state.i = 0;
                state.done = 0;
                draw();
              }
            }, 'Another set'),
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('review') }, 'Review'),
            h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate('computer') }, 'Computer lab')
          )
        )
      )
    );
  }

  function record(item, ok) {
    api
      .post('/api/attempt', { cardId: item.card?.id, mode: item.kind === 'pick' ? 'pick' : 'write', ok })
      .catch(() => {});
  }

  switchMode('word');
}

function imeHelp() {
  return h('details', { class: 'panel glass panel-tight' },
    h('summary', { style: { cursor: 'pointer', fontSize: '13px' } }, '输入法小贴士 · IME notes'),
    h('div', { class: 'stack', style: { marginTop: '10px', gap: '8px' } },
      h('p', { class: 'small muted' },
        'Type the pinyin, press ', h('kbd', {}, 'space'), ' for the first candidate, ', h('kbd', {}, '1'),
        '–', h('kbd', {}, '9'), ' for the rest. ü is typed as ', h('kbd', {}, 'v'), ' — 女 nǚ = ',
        h('kbd', {}, 'n'), h('kbd', {}, 'v'), '.'
      ),
      h('p', { class: 'small muted' },
        'If Latin letters come out as Chinese, press ', h('kbd', {}, 'Shift'),
        ' to leave Chinese mode. Punctuation converts too: ',
        h('kbd', {}, ','), ' gives ，and ', h('kbd', {}, '.'), ' gives 。.'
      ),
      h('button', { class: 'btn ghost sm', type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => { location.hash = '#/computer'; } },
        'Full IME guide', h('span', { html: icon('arrow', 14) })
      )
    )
  );
}
