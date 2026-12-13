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
  const chapterMap = new Map();
  let chapterZh = '';
  try {
    const { chapters } = await api.get('/api/chapters');
    for (const c of chapters) chapterMap.set(c.id, c);
    if (chapter) chapterZh = chapterMap.get(chapter)?.zh || chapter;
  } catch {}

  const state = {
    mode: 'word',
    i: 0,
    done: 0,
    items: [],
    total: 0,
    misses: [],
    learned: 0,
    eligible: 0,
    reason: 'ok',
    // Pick-the-character: the sound is a hint you can hide and bring back.
    showPinyin: true
  };

  const scopeChip = h('span', { class: 'chip jade' }, '打字');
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
          'Only words you have already met in review. The meaning or the sound goes in front of you, the characters have to come out of your own IME.'
        )
      ),
      h('div', { class: 'row' },
        chapter
          ? h('a', { class: 'chip han', href: '#/write', title: 'All learned words' }, `${chapterZh} ×`)
          : null,
        scopeChip
      )
    ),
    tabs,
    body
  );

  function switchMode(id) {
    if (state.mode === id && state.items.length) return;
    state.mode = id;
    state.i = 0;
    state.done = 0;
    state.misses = [];
    tabs.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.id === id));
    draw();
  }

  async function load(mode) {
    const seed = Math.floor(Math.random() * 500);
    const res = await api.get(
      `/api/write?n=12&mode=${mode}&seed=${seed}${chapter ? `&chapter=${encodeURIComponent(chapter)}` : ''}`
    );
    state.learned = res.learned || 0;
    // What this mode can actually ask: words, sentences, or characters.
    state.eligible = res.pool ?? res.learned ?? 0;
    state.reason = res.reason || 'ok';
    if (mode === 'pick') {
      return (res.picks || []).map((p) => ({
        kind: 'pick',
        prompt: p.en,
        // Tone-less on purpose: the tones are part of what you have to know.
        sub: p.sound,
        pinyin: p.pinyin,
        target: p.target,
        options: shuffle(p.options),
        card: { id: p.id, hanzi: p.target, pinyin: p.pinyin, en: p.en }
      }));
    }
    return (res.cards || []).map((c) => ({ kind: 'type', prompt: c.en, target: c.hanzi, card: c }));
  }

  function emptyState(title, message, cta) {
    body.replaceChildren(
      h('div', { class: 'panel glass' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi' }, '空'),
          h('h2', {}, title),
          h('p', { class: 'muted small' }, message),
          h('div', { class: 'row', style: { justifyContent: 'center' } }, ...cta)
        )
      )
    );
  }

  async function draw() {
    body.replaceChildren(h('div', { class: 'loading' }, '载入中'));
    let items;
    try {
      items = await load(state.mode);
    } catch (err) {
      body.replaceChildren(h('div', { class: 'panel glass' }, h('p', {}, err.message)));
      return;
    }
    scopeChip.textContent = state.eligible
      ? `${state.eligible} learned`
      : 'nothing learned yet';

    if (!items.length) {
      const chapterCta = chapter
        ? [h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate(`review/${chapter}`) }, 'Review this chapter')]
        : [];
      if (state.reason === 'no-sentences') {
        emptyState(
          'No sentences yet',
          'Sentences enter typing once they turn up in review. The word drill already uses everything you know.',
          [h('button', { class: 'btn primary', type: 'button', onclick: () => switchMode('word') }, 'Type words'), ...chapterCta]
        );
      } else if (state.reason === 'no-homophones') {
        emptyState(
          'Not enough characters yet',
          'Pick-the-character needs two characters you have learned. A few more words in review and they appear.',
          [h('button', { class: 'btn primary', type: 'button', onclick: () => switchMode('word') }, 'Type words'), ...chapterCta]
        );
      } else {
        emptyState(
          'Nothing to type yet',
          chapter
            ? 'This chapter has no words in review yet. Run its review first — typing only asks for words you have met.'
            : 'Typing draws on words you have already met in review. Finish chapter 1 or run a review session, then come back.',
          [
            h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.navigate(chapter ? `review/${chapter}` : 'review') }, 'Review now'),
            chapter
              ? null
              : h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate('basics') }, 'Start chapter 1')
          ].filter(Boolean)
        );
      }
      return;
    }

    state.items = items;
    state.total = items.length;
    state.i = 0;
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

  function metaRow(item) {
    const c = item.card || {};
    const chap = chapterMap.get(c.chapter);
    return h('div', { class: 'chip-row' },
      chap ? h('span', { class: 'chip han' }, chap.num ? `第 ${Number(chap.num)} 课` : chap.zh) : null,
      c.st ? h('span', { class: 'chip' }, `${c.st.reps} 次 · seen`) : null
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
      const showHint = () => {
        if (!item.card?.pinyin) return;
        hint.textContent = item.card.pinyin;
        hint.className = 'pinyin-answer';
      };

      const showResult = (ok, final, typed) => {
        const marks = markTarget(item.target, typed);
        const chars = Array.from(item.target);
        feedback.replaceChildren(
          h('div', { class: `feedback ${ok ? 'ok' : 'bad'}`, style: { width: '100%' } },
            h('b', {}, ok ? '对了 · correct' : final ? '答案是 · the answer' : '还不对 · not yet'),
            h('div', { class: 'diff', style: { marginTop: '8px' } },
              chars.map((ch, idx) => h('span', { class: marks[idx] ? 'ok' : final ? 'bad' : 'miss' }, ch))
            ),
            item.card?.pinyin
              ? h('div', { class: 'said', style: { marginTop: '6px' } }, `${item.card.pinyin} · ${item.card.en}`)
              : null,
            typed ? h('div', { class: 'said', style: { marginTop: '4px' } }, `你打的：${typed}`) : null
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
          // The sound is the bridge back to the character: give it after the
          // first miss, the full answer after the second.
          showHint();
          if (tries >= 2) {
            finished = true;
            input.disabled = true;
            if (item.card) state.misses.push(item.card);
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

      const isSentence = item.card?.type === 'sentence';

      body.replaceChildren(
        progressRow(),
        h('div', { class: 'panel glass stack', style: { padding: '28px' } },
          metaRow(item),
          h('p', { class: 'eyebrow' }, isSentence ? '听写 · type the whole sentence' : '从意思写汉字 · from meaning'),
          h('p', { style: { fontSize: 'clamp(21px, 3.2vw, 28px)', fontWeight: '600', lineHeight: '1.35' } }, item.prompt),
          h('div', { class: 'row' },
            h('span', { class: 'tiny faint' }, '意思 → 汉字'),
            item.card ? speakButton(item.card.hanzi, 'icon-btn') : null,
            item.card?.pinyin
              ? h('button', {
                  class: 'btn ghost sm',
                  type: 'button',
                  onclick: (e) => {
                    showHint();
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
            h('button', {
              class: 'btn ghost sm',
              type: 'button',
              onclick: () => {
                if (finished) return;
                finished = true;
                tries = 2;
                input.value = item.target;
                input.disabled = true;
                if (!recorded) {
                  record(item, false);
                  recorded = true;
                }
                if (item.card) state.misses.push(item.card);
                showHint();
                showResult(false, true, '');
                feedback.querySelector('button')?.focus();
              }
            }, 'Show answer'),
            h('span', { class: 'tiny faint', style: { marginLeft: 'auto' } }, 'Shift toggles 中/英')
          ),
          feedback
        ),
        imeHelp()
      );
      setTimeout(() => input.focus(), 30);
    } else {
      const pinyinLine = h('p', {
        style: {
          color: 'var(--jade)',
          fontFamily: 'var(--mono)',
          fontSize: '15px',
          display: state.showPinyin ? '' : 'none'
        }
      }, item.sub);
      const caption = h('p', { class: 'tiny faint' });
      const soundToggle = h('button', {
        class: 'btn ghost sm',
        type: 'button',
        'aria-pressed': String(state.showPinyin),
        onclick: (e) => {
          state.showPinyin = !state.showPinyin;
          pinyinLine.style.display = state.showPinyin ? '' : 'none';
          e.currentTarget.setAttribute('aria-pressed', String(state.showPinyin));
          setCaption();
        }
      });
      const setCaption = () => {
        caption.textContent = state.showPinyin
          ? 'the sound, without the tone — you choose the character'
          : 'pinyin hidden — choose from the meaning alone';
        soundToggle.textContent = state.showPinyin ? '隐藏拼音' : '拼音';
      };
      setCaption();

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
        if (!ok && item.card) state.misses.push(item.card);
        record(item, ok);
        speak(item.target);
        feedback.replaceChildren(
          h('div', { class: `feedback ${ok ? 'ok' : 'bad'}` },
            h('b', {}, ok ? '对 — that is the one.' : `应该是 ${item.target} · ${item.pinyin}`)
          ),
          h('div', { class: 'row', style: { justifyContent: 'flex-end' } },
            h('button', { class: 'btn primary', type: 'button', onclick: next }, state.i === state.items.length - 1 ? 'See results' : 'Next')
          )
        );
        feedback.querySelector('button')?.focus();
      }

      body.replaceChildren(
        progressRow(),
        h('div', { class: 'panel glass stack', style: { padding: '28px' } },
          h('p', { class: 'eyebrow' }, '哪一个字 · which character?'),
          h('p', { style: { fontSize: '22px', fontWeight: '600' } }, item.prompt),
          h('div', { class: 'row', style: { gap: '10px' } }, pinyinLine, soundToggle),
          caption,
          options,
          h('p', { class: 'tiny faint' }, 'Your IME lists these under the same letters. Meaning decides, not sound.'),
          feedback
        ),
        imeHelp()
      );
    }
  }

  function summary() {
    const pct = state.total ? Math.round((state.done / state.total) * 100) : 0;
    const misses = state.misses.slice(0, 8);
    body.replaceChildren(
      h('div', { class: 'panel glass stack' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi', style: { color: 'var(--jade)' } }, pct >= 70 ? '好' : '练'),
          h('h2', {}, `${state.done} / ${state.total} ${state.mode === 'pick' ? 'chosen' : 'typed'} correctly`),
          h('p', { class: 'muted small' }, pct >= 70 ? 'Your IME is doing its job.' : 'What you missed stays in review.'),
          misses.length
            ? h('div', { class: 'chip-row', style: { justifyContent: 'center' } },
                ...misses.map((c) =>
                  h('span', { class: 'chip han', title: `${c.pinyin} · ${c.en}` }, c.hanzi)
                )
              )
            : null,
          h('div', { class: 'row', style: { justifyContent: 'center' } },
            h('button', {
              class: 'btn primary',
              type: 'button',
              onclick: () => {
                state.done = 0;
                state.misses = [];
                draw();
              }
            }, 'Another set'),
            h('button', { class: 'btn', type: 'button', onclick: () => ctx.navigate('review') }, 'Review'),
            h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate('dict') }, 'Words')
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
