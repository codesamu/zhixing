import { api } from '../api.js';
import { h, icon, speakButton, toast } from '../ui.js';
import { renderTokens } from '../dict.js';
import { speak } from '../speech.js';
import { mcq } from '../drills.js';

export default async function readView(main, ctx, params) {
  const id = params?.[0];
  if (id) return reader(main, ctx, id);
  return library(main, ctx);
}

async function library(main, ctx) {
  const { texts, readings } = await api.get('/api/readings');
  const done = texts.filter((t) => readings[t.id]?.done).length;

  const cardOf = (t) =>
    h('a', { class: 'list-item click', href: `#/read/${t.id}` },
      h('span', { class: 'li-zh' }, t.title.slice(0, 2)),
      h('span', { class: 'li-main' },
        h('b', {}, t.title),
        h('span', {}, t.intro)
      ),
      h('span', { class: 'row', style: { gap: '6px' } },
        h('span', { class: 'chip han' }, t.scene),
        h('span', { class: 'chip' }, t.level),
        readings[t.id]?.done ? h('span', { class: 'chip jade' }, '✓') : null
      )
    );

  // Reading starts where the learner is: HSK 1 sits at the top on its own so
  // a beginner has somewhere to begin, and the real-life texts follow.
  const groups = [
    {
      title: 'HSK 1 · 从零开始',
      zh: 'start here',
      intro: 'Short lines built from the basics — greetings, names, ordering.',
      items: texts.filter((t) => /hsk\s*1\b/i.test(t.level))
    },
    {
      title: 'HSK 2 and up · 真实材料',
      zh: 'real life',
      intro: 'Chats, emails, listings, dialogs — the language you will actually meet.',
      items: texts.filter((t) => !/hsk\s*1\b/i.test(t.level))
    }
  ].filter((g) => g.items.length);

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '阅读 · reading'),
        h('h1', {}, 'Text you will actually meet'),
        h('p', { class: 'lede' },
          'Tap any word for its reading, and listen to any line. No pinyin layer — that is the point.'
        )
      ),
      h('span', { class: 'chip jade' }, `${done} / ${texts.length} read`)
    ),
    h('div', { class: 'stack', style: { gap: '24px' } },
      ...groups.map((g) =>
        h('section', { class: 'stack', style: { gap: '10px' } },
          h('div', { class: 'section-title' }, h('h2', {}, g.title), h('span', { class: 'zh' }, g.zh)),
          h('p', { class: 'lede', style: { margin: 0 } }, g.intro),
          h('div', { class: 'list' }, ...g.items.map(cardOf))
        )
      )
    )
  );
}

async function reader(main, ctx, id) {
  const { text, progress } = await api.get(`/api/readings/${id}`);

  let pop = null;
  let timer = null;
  const hidePop = () => pop?.classList.remove('show');
  const showPop = (entry) => {
    if (!pop) {
      pop = h('div', { class: 'popover glass', role: 'dialog' });
      document.body.append(pop);
      document.addEventListener('click', (e) => {
        if (pop && !pop.contains(e.target)) hidePop();
      }, { signal: ctx.signal });
      ctx.signal.addEventListener('abort', () => {
        pop?.remove();
        pop = null;
      });
    }
    pop.replaceChildren(
      h('div', { class: 'spread' },
        h('div', {},
          h('div', { class: 'pop-h' }, entry.hanzi),
          h('div', { class: 'pop-p' }, entry.pinyin),
          h('div', { class: 'pop-e' }, entry.en)
        ),
        speakButton(entry.hanzi, 'btn sm')
      )
    );
    pop.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(hidePop, 6000);
  };

  const quizMount = h('div', { class: 'stack' });
  const bestChip = h('span', { class: 'chip jade', hidden: !progress?.done }, progress?.done ? `best ${progress.best}/${progress.total}` : '');

  const lines = text.body.map((line) =>
    h('div', { class: 'line' },
      h('span', { class: 'who' }, line.who || '旁白'),
      h('div', {},
        h('div', { class: `txt${line.who ? '' : ' narr'}` }, renderTokens(line.text, showPop)),
        h('div', { class: 'line-actions' }, speakButton(line.text, 'btn sm ghost', 'Read this line'))
      )
    )
  );

  main.replaceChildren(
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost sm', type: 'button', onclick: () => ctx.navigate('read') },
        h('span', { html: icon('back', 15) }), 'All readings'
      ),
      bestChip
    ),

    h('header', { class: 'stack', style: { gap: '8px' } },
      h('div', { class: 'row' },
        h('span', { class: 'chip han' }, text.scene),
        h('span', { class: 'chip' }, text.level),
        h('span', { class: 'chip' }, `${text.minutes} min`)
      ),
      h('h1', { class: 'hanzi', style: { fontSize: 'clamp(26px, 4vw, 34px)' } }, text.title),
      h('p', { class: 'lede' }, text.intro)
    ),

    h('section', { class: 'panel glass stack' },
      h('div', { class: 'spread' },
        h('span', { class: 'tiny faint' }, 'tap a word · 点词看意思'),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => speak(text.body.map((l) => l.text).join('。')) },
            h('span', { html: icon('speaker', 15) }), '听全文'
          )
        )
      ),
      h('div', { class: 'reader' }, lines)
    ),

    h('section', { class: 'panel glass stack' },
      h('div', { class: 'section-title' }, h('h2', {}, '生词'), h('span', { class: 'zh' }, 'key words')),
      h('div', { class: 'glossary' },
        ...text.glossary.map((g) =>
          h('button', { class: 'gloss', type: 'button', onclick: () => { speak(g.hanzi); showPop(g); } },
            h('span', { class: 'g-h' }, g.hanzi),
            h('span', { class: 'g-p' }, g.pinyin),
            h('span', { class: 'g-e' }, g.en)
          )
        )
      )
    ),

    h('section', { class: 'panel glass stack' },
      h('div', { class: 'section-title' }, h('h2', {}, '理解'), h('span', { class: 'zh' }, 'check yourself')),
      quizMount
    )
  );

  const items = text.quiz.map((q, n) => ({
    prompt: q.q,
    options: q.options,
    answer: q.answer,
    why: q.why,
    hanzi: true,
    kicker: `问题 ${n + 1}`,
    tag: text.scene
  }));

  mcq(quizMount, items, {
    mode: 'reading',
    signal: ctx.signal,
    againLabel: '重新做一次',
    onFinish: async ({ correct, total }) => {
      try {
        await api.post(`/api/readings/${id}`, { score: correct, total });
        toast(correct === total ? '全对 — full marks' : `Saved ${correct}/${total}`);
        ctx.reload();
        bestChip.hidden = false;
        bestChip.textContent = `best ${Math.max(correct, progress?.best || 0)}/${total}`;
      } catch {}
    }
  });
}
