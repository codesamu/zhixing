import { api } from '../api.js';
import { h, icon, toast } from '../ui.js';
import { speak, listen, canRecognize, spokenScore } from '../speech.js';

export default async function speakView(main, ctx) {
  let cards = [];
  try {
    const res = await api.get('/api/session?n=12&type=sentence');
    cards = res.cards;
  } catch {}
  if (!cards.length) {
    const all = await api.get('/api/cards');
    cards = all.cards.filter((c) => c.type === 'sentence').slice(0, 12);
  }

  if (!cards.length) {
    main.replaceChildren(
      h('div', { class: 'panel glass' },
        h('div', { class: 'empty' },
          h('div', { class: 'hanzi' }, '口'),
          h('p', { class: 'muted small' }, 'Add a sentence in the Add section to practise speaking it.')
        )
      )
    );
    return;
  }

  let i = 0;

  const chip = h('span', { class: 'chip' });
  const target = h('div', { class: 'hanzi', style: { fontSize: 'clamp(28px, 4.6vw, 40px)', lineHeight: '1.6' } });
  const pinyinEl = h('p', { style: { color: 'var(--jade)', fontSize: '15px' }, hidden: true });
  const english = h('p', { class: 'muted small' });
  const transcript = h('p', { class: 'said' }, '');
  const scoreBox = h('div', { class: 'stack', hidden: true });
  const micBtn = h('button', { class: 'mic-btn', type: 'button', 'aria-label': 'Start recording', html: icon('mic', 26) });
  const statusLine = h('span', { class: 'tiny faint' }, canRecognize() ? 'Chrome/Edge listen in zh-CN. Allow the microphone.' : 'Speech recognition is not available in this browser.');

  let rec = null;
  let listening = false;

  function paint() {
    const c = cards[i];
    chip.textContent = `${i + 1} / ${cards.length}`;
    target.replaceChildren(...Array.from(c.hanzi).map((ch) => h('span', {}, ch)));
    pinyinEl.textContent = c.pinyin;
    pinyinEl.hidden = true;
    english.textContent = c.en;
    transcript.textContent = '';
    scoreBox.hidden = true;
    scoreBox.replaceChildren();
    statusLine.textContent = canRecognize() ? 'Chrome/Edge listen in zh-CN. Allow the microphone.' : 'Speech recognition is not available in this browser.';
    if (listening) {
      try {
        rec?.stop();
      } catch {}
      listening = false;
      micBtn.classList.remove('rec');
    }
  }

  micBtn.addEventListener('click', () => {
    if (listening) {
      rec?.stop();
      return;
    }
    if (!canRecognize()) {
      toast('No speech recognition here — use Chrome or Edge.');
      return;
    }
    listening = true;
    micBtn.classList.add('rec');
    statusLine.textContent = '正在听… speak now';
    const c = cards[i];
    rec = listen({
      onPartial: (text) => {
        transcript.textContent = text;
      },
      onError: (err) => {
        listening = false;
        micBtn.classList.remove('rec');
        statusLine.textContent =
          err === 'not-allowed'
            ? 'Microphone blocked. Allow it in the address bar.'
            : err === 'no-speech'
              ? '没听到 — nothing heard. Try again.'
              : `Recognition error: ${err}`;
      },
      onEnd: () => {
        listening = false;
        micBtn.classList.remove('rec');
      },
      onFinal: (text) => {
        if (!text) return;
        const { pct, marks, said } = spokenScore(c.hanzi, text);
        target.replaceChildren(
          ...Array.from(c.hanzi).map((ch, idx) => {
            const keep = marks[idx];
            return h('span', { style: { color: keep ? 'var(--jade)' : 'var(--cinnabar)' } }, ch);
          })
        );
        scoreBox.hidden = false;
        scoreBox.replaceChildren(
          h('div', { class: `feedback ${pct >= 70 ? 'ok' : 'bad'}` },
            h('b', {}, `${pct}% 对上 · characters matched`),
            h('span', { class: 'why' }, pct >= 90 ? 'Very close. Watch the tones.' : pct >= 60 ? 'Understandable — clean up the red characters.' : 'Try again more slowly, one phrase at a time.')
          ),
          h('p', { class: 'said' }, `听到的是：${said || '—'}`)
        );
        api.post('/api/attempt', { cardId: c.id, mode: 'speak', ok: pct >= 70 }).catch(() => {});
      }
    });
  });

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '口语 · speaking'),
        h('h1', {}, 'Say it out loud'),
        h('p', { class: 'lede' }, 'Listen, repeat, and let the browser check which characters it heard. Green means it understood you.')
      ),
      chip
    ),

    h('section', { class: 'panel glass stack', style: { padding: '28px' } },
      h('div', { class: 'stack', style: { alignItems: 'center', gap: '8px', textAlign: 'center' } },
        english,
        target,
        pinyinEl,
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => speak(cards[i].hanzi) },
            h('span', { html: icon('speaker', 15) }), '听 · listen'
          ),
          h('button', { class: 'btn ghost sm', type: 'button', onclick: () => { pinyinEl.hidden = !pinyinEl.hidden; } }, '拼音')
        )
      ),
      h('hr', { class: 'divider' }),
      h('div', { class: 'mic-row', style: { justifyContent: 'center' } },
        micBtn,
        h('div', { class: 'stack', style: { gap: '2px' } },
          h('b', { style: { fontSize: '14px' } }, '按住话筒说话'),
          statusLine
        )
      ),
      transcript,
      scoreBox
    ),

    h('div', { class: 'row', style: { justifyContent: 'space-between' } },
      h('button', { class: 'btn', type: 'button', onclick: () => { i = (i - 1 + cards.length) % cards.length; paint(); } },
        h('span', { html: icon('back', 15) }), 'Previous'
      ),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', type: 'button', onclick: () => speak(cards[i].hanzi, 0.65) }, 'Slow'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => { i = (i + 1) % cards.length; paint(); } },
          'Next', h('span', { html: icon('arrow', 15) })
        )
      )
    )
  );

  paint();
}
