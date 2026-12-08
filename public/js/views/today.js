import { api } from '../api.js';
import { h, icon, ringEl, speakButton } from '../ui.js';

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 5) return '夜深了';
  if (hour < 12) return '早上好';
  if (hour < 18) return '下午好';
  return '晚上好';
};

const dateLabel = () =>
  new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());

export default async function todayView(main, ctx) {
  const data = await api.get('/api/bootstrap');
  ctx.app.bootstrap = data;
  ctx.app.settings = data.settings;
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    data.settings.theme === 'light' ? '#e9f1ee' : '#06110e'
  );

  const due = data.counts.due;
  const fresh = Math.min(data.counts.fresh, data.settings.newPerDay);
  const doneToday = data.today.n;
  const goal = data.settings.goal;
  const name = data.settings.name ? `，${data.settings.name}` : '';

  let word = null;
  try {
    const res = await api.get('/api/session?n=1&type=word');
    word = res.cards[0] || null;
  } catch {}

  const headline = due > 0 ? `${due} 张卡等着你` : fresh > 0 ? '新的一批卡片' : '今天清空了';
  const sub =
    due > 0
      ? 'Reviews first, then a few new ones. About five minutes.'
      : fresh > 0
        ? 'Nothing is due — a good moment to meet new words.'
        : 'No reviews due. Try a reading or a typing drill instead.';

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, dateLabel()),
        h('h1', {}, `${greeting()}${name}`)
      ),
      h('div', { class: 'row' },
        h('span', { class: 'chip gold' }, `🔥 ${data.streak} 天`),
        h('span', { class: 'chip offline' }, 'offline'),
        h('span', { class: 'chip' }, `${doneToday}/${goal} today`)
      )
    ),

    h('section', { class: 'hero glass fluted' },
      h('div', { class: 'flute-band' }),
      h('div', { class: 'hero-text stack', style: { gap: '8px' } },
        h('p', { class: 'eyebrow' }, '今日 · Today'),
        h('h2', { class: 'hanzi' }, headline),
        h('p', { class: 'lede small' }, sub),
        h('div', { class: 'row', style: { marginTop: '6px' } },
          h('button', { class: 'btn primary lg', type: 'button', onclick: () => ctx.navigate('review') },
            'Start review',
            h('span', { html: icon('arrow', 16) })
          ),
          h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.navigate('write') }, 'Type instead')
        )
      ),
      h('div', { class: 'stack', style: { alignItems: 'center', gap: '8px' } },
        ringEl(doneToday, goal),
        h('span', { class: 'tiny faint' }, due > 0 ? `${due} due` : 'nothing due')
      )
    ),

    data.basics && data.basics.done < data.basics.total
      ? h('section', { class: 'panel glass spread' },
          h('div', { class: 'stack', style: { gap: '4px' } },
            h('p', { class: 'eyebrow' }, '从零开始 · basics'),
            h('h2', { style: { fontSize: '20px', margin: 0 } },
              data.basics.next ? `第 ${Number(data.basics.next.num)} 课 · ${data.basics.next.zh}` : 'Basics'
            ),
            h('p', { class: 'muted small' },
              `Lesson ${data.basics.done + 1} of ${data.basics.total} — sounds first, then one sentence pattern at a time.`
            )
          ),
          h('a', { class: 'btn primary', href: `#/basics/${data.basics.next ? data.basics.next.id : ''}` },
            'Start here',
            h('span', { html: icon('arrow', 15) })
          )
        )
      : null,

    h('div', { class: 'tiles' },
      h('a', { class: 'tile', href: '#/write' },
        h('span', { class: 'tile-icon', html: icon('keyboard', 18) }),
        h('b', {}, 'Type Chinese'),
        h('span', {}, 'Pinyin in, characters out — the computer skill.')
      ),
      h('a', { class: 'tile', href: '#/read' },
        h('span', { class: 'tile-icon', html: icon('book', 18) }),
        h('b', {}, 'Read something real'),
        h('span', {}, `${data.reading.total - data.reading.done} readings left: chat, email, listings.`)
      ),
      h('a', { class: 'tile', href: '#/computer' },
        h('span', { class: 'tile-icon', html: icon('monitor', 18) }),
        h('b', {}, 'Screen Chinese'),
        h('span', {}, 'Menus, shortcuts, error dialogs, the IME.')
      )
    ),

    h('div', { class: 'grid-2' },
      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '今日一词'), h('span', { class: 'zh' }, 'word of the day')),
        word
          ? h('div', { class: 'spread', style: { alignItems: 'flex-start' } },
              h('div', {},
                h('div', { class: 'hanzi', style: { fontSize: '38px' } }, word.hanzi),
                h('div', { style: { color: 'var(--jade)', fontSize: '14px' } }, word.pinyin),
                h('div', { class: 'muted small' }, word.en)
              ),
              h('div', { class: 'row' },
                speakButton(word.hanzi, 'icon-btn'),
                h('button', { class: 'btn sm', type: 'button', onclick: () => ctx.navigate('review') }, 'Practise')
              )
            )
          : h('p', { class: 'muted small' }, 'Nothing to show yet.')
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '今日计划'), h('span', { class: 'zh' }, 'plan')),
        h('div', { class: 'list' },
          item(`${Math.min(due, 20)} 张复习卡`, due > 0 ? 'due now' : 'all clear', () => ctx.navigate('review')),
          item('一个新读音', 'read a passage aloud', () => ctx.navigate('read')),
          item('五个快捷键', 'menu + keyboard Chinese', () => ctx.navigate('computer'))
        )
      )
    )
  );
}

function item(title, sub, onClick) {
  return h('button', { class: 'list-item click', type: 'button', onclick: onClick, style: { width: '100%' } },
    h('span', { class: 'li-main' }, h('b', {}, title), h('span', {}, sub)),
    h('span', { html: icon('arrow', 15), style: { color: 'var(--faint)' } })
  );
}
