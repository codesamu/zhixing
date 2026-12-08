import { api } from './api.js';
import { h, icon, barEl } from './ui.js';

export function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * items: [{ prompt, sub, options:[string], answer:index, why, hanzi:boolean, cardId }]
 */
export function mcq(container, items, { mode = 'drill', signal, onFinish, againLabel = 'Go again' } = {}) {
  let index = 0;
  let correct = 0;
  let locked = false;
  let startedAt = performance.now();

  const record = (item, ok) => {
    api
      .post('/api/attempt', {
        cardId: item.cardId || null,
        mode,
        ok,
        ms: Math.round(performance.now() - startedAt)
      })
      .catch(() => {});
  };

  function finish() {
    const pct = items.length ? Math.round((correct / items.length) * 100) : 0;
    const again = h('button', { class: 'btn primary', type: 'button', onclick: () => restart() }, againLabel);
    container.replaceChildren(
      h('div', { class: 'panel glass stack', style: { alignItems: 'center', textAlign: 'center', padding: '36px 24px' } },
        h('div', { class: 'hanzi', style: { fontSize: '44px', color: 'var(--jade)' } }, pct >= 80 ? '很好' : pct >= 50 ? '不错' : '再来'),
        h('h2', {}, `${correct} / ${items.length} correct`),
        h('p', { class: 'muted small' }, pct >= 80 ? 'Solid. These are ready for review.' : 'Keep going — the misses will come back in review.'),
        h('div', { class: 'row', style: { justifyContent: 'center' } }, again)
      )
    );
    onFinish?.({ correct, total: items.length, pct });
  }

  function restart() {
    index = 0;
    correct = 0;
    locked = false;
    startedAt = performance.now();
    draw();
  }

  function draw() {
    if (index >= items.length) return finish();
    locked = false;
    const item = items[index];
    const feedback = h('div', { class: 'feedback', hidden: true });
    const nextBtn = h('button', { class: 'btn primary', type: 'button', hidden: true, onclick: () => { index++; draw(); } }, 'Next');

    const optionEls = item.options.map((opt, i) =>
      h(
        'button',
        {
          class: 'option',
          type: 'button',
          dataset: { i: String(i) },
          onclick: () => choose(i)
        },
        h('span', { class: 'opt-key' }, String.fromCharCode(65 + i)),
        h('span', { class: item.hanzi === false ? '' : 'opt-zh' }, opt)
      )
    );

    function choose(i) {
      if (locked) return;
      locked = true;
      const ok = i === item.answer;
      if (ok) correct++;
      optionEls.forEach((el, k) => {
        el.disabled = true;
        el.classList.toggle('correct', k === item.answer);
        el.classList.toggle('wrong', k === i && !ok);
      });
      feedback.hidden = false;
      feedback.className = `feedback ${ok ? 'ok' : 'bad'}`;
      feedback.replaceChildren(
        h('b', {}, ok ? '对了 — correct' : '不对 — not quite'),
        item.why ? h('span', { class: 'why' }, item.why) : null
      );
      nextBtn.hidden = false;
      nextBtn.textContent = index === items.length - 1 ? 'See results' : 'Next';
      nextBtn.focus();
      record(item, ok);
    }

    container.replaceChildren(
      h('div', { class: 'stack' },
        h('div', { class: 'row', style: { justifyContent: 'space-between' } },
          h('span', { class: 'chip' }, `${index + 1} / ${items.length}`),
          item.tag ? h('span', { class: 'chip jade' }, item.tag) : null
        ),
        barEl(index, items.length),
        h('div', { class: 'panel glass stack', style: { padding: '24px' } },
          h('p', { class: 'eyebrow' }, item.kicker || 'Choose one'),
          item.hanzi === false
            ? h('h2', {}, item.prompt)
            : h('h2', { class: 'hanzi', style: { fontSize: 'clamp(26px, 4vw, 34px)' } }, item.prompt),
          item.sub ? h('p', { class: 'muted small' }, item.sub) : null
        ),
        h('div', { class: 'options' }, optionEls),
        feedback,
        h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, nextBtn)
      )
    );

    const onKey = (e) => {
      if (e.key >= '1' && e.key <= '9') {
        const i = Number(e.key) - 1;
        if (i < optionEls.length) {
          e.preventDefault();
          choose(i);
        }
      } else if (e.key === 'Enter' && locked) {
        e.preventDefault();
        nextBtn.click();
      }
    };
    document.addEventListener('keydown', onKey, { signal });
  }

  draw();
  return { restart };
}
