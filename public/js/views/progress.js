import { api } from '../api.js';
import { h, icon, barEl, speakButton } from '../ui.js';

const MODE_LABEL = {
  review: '复习 review',
  write: '打字 typing',
  pick: '选字 candidates',
  speak: '口语 speaking',
  reading: '阅读 reading',
  drill: '电脑 computer'
};

export default async function progressView(main, ctx) {
  const stats = await api.get('/api/stats');
  const level = (n) => (n >= 10 ? 4 : n >= 6 ? 3 : n >= 3 ? 2 : n > 0 ? 1 : 0);

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '进度 · progress'),
        h('h1', {}, 'What has actually stuck'),
        h('p', { class: 'lede' }, 'Everything here is measured on this machine. Nothing is compared to anyone else.')
      ),
      h('a', { class: 'btn sm', href: '/api/export', download: '' },
        h('span', { html: icon('download', 15) }), 'Backup JSON'
      )
    ),

    h('div', { class: 'stat-grid' },
      stat(String(stats.streak), 'day streak'),
      stat(`${stats.today.n}`, 'reviews today'),
      stat(String(stats.learned), 'cards matured'),
      stat(String(stats.total), 'total attempts')
    ),

    h('section', { class: 'panel glass stack' },
      h('div', { class: 'section-title' }, h('h2', {}, '最近三十天'), h('span', { class: 'zh' }, 'last 30 days')),
      h('div', { class: 'heat' },
        ...stats.series.map((d) =>
          h('div', {
            class: 'heat-cell',
            dataset: { l: String(level(d.n)) },
            title: `${d.key} · ${d.n} attempts · ${d.ok} correct`
          })
        )
      ),
      h('div', { class: 'spread' },
        h('span', { class: 'tiny faint' }, `${stats.series[0]?.label || ''} → today`),
        h('div', { class: 'heat-legend' },
          'less',
          ...[0, 1, 2, 3, 4].map((l) => h('i', { dataset: { l: String(l) }, class: `heat-cell`, style: { width: '10px', height: '10px' } })),
          'more'
        )
      )
    ),

    h('div', { class: 'grid-2' },
      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '按技能'), h('span', { class: 'zh' }, 'by skill')),
        stats.byMode.length
          ? h('div', { class: 'stack' },
              ...stats.byMode
                .sort((a, b) => b.n - a.n)
                .map((m) =>
                  h('div', { class: 'stack', style: { gap: '5px' } },
                    h('div', { class: 'spread' },
                      h('span', { class: 'small' }, MODE_LABEL[m.mode] || m.mode),
                      h('span', { class: 'tiny faint' }, `${m.pct}% · ${m.n}`)
                    ),
                    barEl(m.pct, 100)
                  )
                )
            )
          : h('p', { class: 'muted small' }, 'No attempts recorded yet.')
      ),

      h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' }, h('h2', {}, '难点'), h('span', { class: 'zh' }, 'leech list')),
        stats.weak.length
          ? h('div', { class: 'list' },
              ...stats.weak.map((w) =>
                h('div', { class: 'list-item' },
                  h('span', { class: 'li-zh' }, w.hanzi),
                  h('span', { class: 'li-main' },
                    h('b', {}, w.pinyin),
                    h('span', {}, `${w.en} · forgot ${w.lapses}×`)
                  ),
                  speakButton(w.hanzi, 'icon-btn')
                )
              )
            )
          : h('p', { class: 'muted small' }, 'Nothing is fighting back yet.')
      )
    ),

    h('section', { class: 'panel glass stack' },
      h('div', { class: 'section-title' }, h('h2', {}, '阅读进度'), h('span', { class: 'zh' }, 'readings')),
      h('div', { class: 'spread' },
        h('span', { class: 'small muted' }, `${stats.readings.done} of ${stats.readings.total} passages finished`),
        h('button', { class: 'btn sm', type: 'button', onclick: () => ctx.navigate('read') }, 'Open library')
      ),
      barEl(stats.readings.done, stats.readings.total)
    )
  );
}

function stat(value, label) {
  return h('div', { class: 'stat glass' }, h('b', {}, value), h('span', {}, label));
}
