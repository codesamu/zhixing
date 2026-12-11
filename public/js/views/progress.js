import { api } from '../api.js';
import { h, icon, barEl, speakButton } from '../ui.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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

    (() => {
      const hsk = stats.hsk;
      const grade = hsk.level ? `HSK ${hsk.level}` : 'pre-HSK 1';
      return h('section', { class: 'panel glass stack' },
        h('div', { class: 'spread', style: { alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' } },
          h('div', { class: 'stack', style: { gap: '2px' } },
            h('p', { class: 'eyebrow' }, 'hsk · how far you are'),
            h('div', { class: 'row', style: { gap: '10px', alignItems: 'baseline' } },
              h('b', { style: { fontSize: '30px', lineHeight: '1' } }, grade),
              h('span', { class: 'tiny faint' }, `${hsk.learned} words you can produce`)
            )
          ),
          h('div', { class: 'row', style: { gap: '5px', flexWrap: 'wrap' } },
            ...hsk.ladder.map((s) =>
              h('span', { class: `chip${hsk.level >= s.level ? ' is-active' : ''}` }, `HSK ${s.level}`)
            )
          )
        ),
        barEl(hsk.learned, hsk.next ? hsk.next.words : Math.max(hsk.learned, 1)),
        h('div', { class: 'spread', style: { flexWrap: 'wrap', gap: '8px' } },
          h('span', { class: 'small' }, hsk.next
            ? `${hsk.learned} of ${hsk.next.words} words for HSK ${hsk.next.level} — ${hsk.next.words - hsk.learned} to go`
            : `${hsk.learned} words — the top of the HSK ladder`),
          h('span', { class: 'tiny faint' }, 'words and phrases, not sentences')
        )
      );
    })(),

    (() => {
      const cal = stats.calendar;
      const start = new Date(`${cal.start}T00:00:00`);
      const dayAt = (i) => {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        return d;
      };
      const keyAt = (d) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

      // Month names sit on the column whose week the month starts in.
      const months = [];
      let seenMonth = -1;
      for (let w = 0; w < 53; w++) {
        const m = dayAt(w * 7).getMonth();
        months.push(m !== seenMonth ? MONTHS[m] : '');
        seenMonth = m;
      }

      const cells = cal.days.map(([n, ok], i) => {
        const key = keyAt(dayAt(i));
        const future = key > cal.today;
        const dataset = { l: String(future ? 0 : level(n)) };
        if (future) dataset.future = '1';
        else if (key === cal.today) dataset.today = '1';
        return h('i', {
          class: 'heat-cell cal-cell',
          dataset,
          title: `${key} · ${n} attempts · ${ok} correct`
        });
      });
      const active = cal.days.filter(([n]) => n > 0).length;

      return h('section', { class: 'panel glass stack' },
        h('div', { class: 'section-title' },
          h('h2', {}, '打卡'),
          h('span', { class: 'zh' }, `${active} active days · 🔥 ${stats.streak}`)
        ),
        h('div', { class: 'cal-scroll' },
          h('div', { class: 'cal' },
            h('div', { class: 'cal-days' }, ...['', '一', '', '三', '', '五', ''].map((t) => h('span', {}, t))),
            h('div', { class: 'cal-main' },
              h('div', { class: 'cal-months' }, ...months.map((m) => h('span', {}, m))),
              h('div', { class: 'cal-grid' }, ...cells)
            )
          )
        ),
        h('div', { class: 'spread' },
          h('span', { class: 'tiny faint' }, 'each square is a day you practised · today is outlined'),
          h('div', { class: 'heat-legend' },
            'less',
            ...[0, 1, 2, 3, 4].map((l) => h('i', { dataset: { l: String(l) }, class: 'heat-cell', style: { width: '10px', height: '10px' } })),
            'more'
          )
        )
      );
    })(),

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
