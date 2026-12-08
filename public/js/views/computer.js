import { api } from '../api.js';
import { h, icon, speakButton } from '../ui.js';
import { speak } from '../speech.js';
import { mcq, shuffle } from '../drills.js';

export default async function computerView(main, ctx) {
  let lab;
  try {
    lab = await api.get('/api/lab');
  } catch (err) {
    main.replaceChildren(h('div', { class: 'panel glass' }, h('p', {}, err.message)));
    return;
  }

  const buildUi = () => {
    const pool = lab.uiTerms.map((t) => t.zh);
    return lab.uiTerms.map((t) => {
      const distractors = shuffle(pool.filter((z) => z !== t.zh)).slice(0, 3);
      const options = shuffle([t.zh, ...distractors]);
      return {
        prompt: t.en,
        options,
        answer: options.indexOf(t.zh),
        why: `${t.zh} · ${t.pinyin}`,
        hanzi: true,
        kicker: 'Which label would you click?',
        tag: '界面词汇'
      };
    });
  };

  const buildErrors = () => {
    const pool = lab.errors;
    return lab.errors.map((e) => {
      const options = shuffle([e.en, ...shuffle(pool.filter((x) => x !== e)).slice(0, 3).map((x) => x.en)]);
      return {
        prompt: e.zh,
        options,
        answer: options.indexOf(e.en),
        why: `怎么做：${e.action}`,
        hanzi: true,
        kicker: 'What does this dialog tell you?',
        tag: '报错信息'
      };
    });
  };

  const buildHomophones = () =>
    lab.homophones.map((t) => {
      const options = shuffle([t.answer, ...t.others]).slice(0, 4);
      return {
        prompt: t.en,
        sub: `${t.pinyin} · ${t.tone}`,
        options,
        answer: options.indexOf(t.answer),
        why: `${t.answer} (${t.tone}) — candidates look alike; the meaning decides.`,
        hanzi: true,
        kicker: 'Same pinyin — which character?',
        tag: '选字'
      };
    });

  const BUILD = { ui: buildUi, errors: buildErrors, homophones: buildHomophones };
  const TITLES = { ui: '界面词汇 · Interface words', errors: '报错信息 · Error messages', homophones: '选字 · Pick the character' };

  function launch(kind) {
    const mount = h('div', { class: 'stack' });
    main.replaceChildren(
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost sm', type: 'button', onclick: renderHome },
          h('span', { html: icon('back', 15) }), 'Computer lab'
        ),
        h('span', { class: 'chip' }, TITLES[kind])
      ),
      mount
    );
    mcq(mount, BUILD[kind](), { mode: 'drill', signal: ctx.signal, againLabel: '再来一组' });
  }

  function renderHome() {
    main.replaceChildren(
      h('div', { class: 'page-head' },
        h('div', { class: 'stack', style: { gap: '4px' } },
          h('p', { class: 'eyebrow' }, '电脑中文 · screen Chinese'),
          h('h1', {}, 'Use a Chinese computer, not just a Chinese mouth'),
          h('p', { class: 'lede' },
            'Menus, dialogs, keyboard shortcuts and the IME. This is the vocabulary of getting work done: 保存, 附件, 验证码, 权限.'
          )
        ),
        h('span', { class: 'chip jade' }, `${lab.shortcuts.length} shortcuts · ${lab.uiTerms.length} labels`)
      ),

      h('div', { class: 'tiles' },
        ...lab.drills.map((d) =>
          h('button', { class: 'tile', type: 'button', style: { cursor: 'pointer' }, onclick: () => launch(d.id) },
            h('span', { class: 'tile-icon', html: icon(d.id === 'errors' ? 'monitor' : d.id === 'homophones' ? 'keyboard' : 'layers', 18) }),
            h('b', {}, d.title),
            h('span', {}, d.desc)
          )
        )
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '输入法 · the IME'),
          h('span', { class: 'zh' }, 'how typing actually works')
        ),
        h('p', { class: 'small muted' }, 'Every one of these is a real habit, not trivia. Practise them in the Type section.'),
        h('div', { class: 'grid-2' },
          ...lab.ime.map((tip, n) =>
            h('div', { class: 'glass panel-tight', style: { borderRadius: '14px' } },
              h('div', { class: 'row', style: { gap: '8px', marginBottom: '4px' } },
                h('span', { class: 'chip jade' }, String(n + 1)),
                h('b', { style: { fontSize: '13.5px' } }, tip.title)
              ),
              h('p', { class: 'small muted', html: tip.body })
            )
          )
        )
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '快捷键 · shortcuts'),
          h('span', { class: 'zh' }, 'press, don\'t click')
        ),
        h('div', { class: 'list' },
          ...lab.shortcuts.map((s) =>
            h('div', { class: 'list-item' },
              h('span', { class: 'kbd', title: `macOS: ${s.mac}`, style: { minWidth: '86px', textAlign: 'center' } }, s.keys),
              h('span', { class: 'li-main' },
                h('b', {}, `${s.en} · ${s.zh}`),
                h('span', {}, s.pinyin)
              ),
              h('button', {
                class: 'icon-btn',
                type: 'button',
                'aria-label': 'Listen',
                html: icon('speaker', 16),
                onclick: () => speak(s.zh)
              })
            )
          )
        )
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '报错信息 · read the dialog'),
          h('span', { class: 'zh' }, 'then decide')
        ),
        h('div', { class: 'list' },
          ...lab.errors.slice(0, 4).map((e) =>
            h('div', { class: 'list-item', style: { alignItems: 'flex-start' } },
              h('span', { class: 'li-main' },
                h('b', { class: 'hanzi', style: { fontSize: '16px', fontWeight: '400' } }, e.zh),
                h('span', {}, e.en)
              ),
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Listen', html: icon('speaker', 16), onclick: () => speak(e.zh) })
            )
          )
        ),
        h('button', { class: 'btn sm', type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => launch('errors') }, 'Practise all eight')
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '界面词汇 · on-screen words'),
          h('span', { class: 'zh' }, 'muscle memory')
        ),
        h('div', { class: 'glossary' },
          ...lab.uiTerms.map((t) =>
            h('button', { class: 'gloss', type: 'button', onclick: () => speak(t.zh) },
              h('span', { class: 'g-h' }, t.zh),
              h('span', { class: 'g-p' }, t.pinyin),
              h('span', { class: 'g-e' }, t.en)
            )
          )
        ),
        h('button', { class: 'btn sm', type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => launch('ui') }, 'Drill these')
      ),

      h('p', { class: 'tiny faint' }, 'Tip: switch macOS/Windows to a Chinese IME for a day and read every menu you click.')
    );
  }

  renderHome();
}
