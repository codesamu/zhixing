import { api } from '../api.js';
import { h, speakButton } from '../ui.js';

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const statusOf = (w) =>
  w.mine
    ? { label: '我的 mine', cls: ' gold' }
    : w.status === 'new'
      ? { label: '新 new', cls: '' }
      : w.status === 'known'
        ? { label: '已学 known', cls: ' jade' }
        : { label: '复习 learning', cls: ' jade' };

function row(w) {
  const st = statusOf(w);
  return h(
    'div',
    { class: 'list-item' },
    h('span', { class: 'li-zh' }, w.hanzi),
    h('span', { class: 'li-main' }, h('b', {}, w.pinyin || '—'), h('span', {}, w.en)),
    h('span', { class: `chip${st.cls}` }, st.label),
    speakButton(w.hanzi, 'icon-btn')
  );
}

export default async function dictView(main, ctx) {
  const data = await api.get('/api/dictionary');
  const chapters = data.chapters || [];
  const byId = new Map(chapters.map((c) => [c.id, c]));
  // A dictionary shows everything by default; the toggle hides the words not
  // met yet, which is the more useful filter once the deck grows.
  const state = { q: '', chapter: 'all', showNew: true };

  const countChip = h('span', { class: 'chip jade' }, `${data.counts.learned} / ${data.counts.total} 已学`);
  const search = h('input', {
    class: 'input',
    type: 'search',
    placeholder: '汉字 · pinyin · meaning',
    'aria-label': 'Search the dictionary',
    autocomplete: 'off',
    autocapitalize: 'off',
    spellcheck: 'false'
  });
  const chips = h('div', { class: 'chip-row' });
  const toggle = h('button', { class: 'chip', type: 'button' });
  const list = h('div', { class: 'stack' });

  function visibleWords() {
    const q = norm(state.q);
    return data.words.filter((w) => {
      if (state.chapter !== 'all' && w.chapter !== state.chapter) return false;
      if (!state.showNew && w.status === 'new' && !q) return false;
      if (!q) return true;
      return norm(w.hanzi).includes(q) || norm(w.pinyin).includes(q) || norm(w.en).includes(q);
    });
  }

  function render() {
    chips.replaceChildren(
      h(
        'button',
        {
          class: `chip${state.chapter === 'all' ? ' is-active' : ''}`,
          type: 'button',
          onclick: () => {
            state.chapter = 'all';
            render();
          }
        },
        '全部 All'
      ),
      ...chapters.map((c) =>
        h(
          'button',
          {
            class: `chip han${state.chapter === c.id ? ' is-active' : ''}`,
            type: 'button',
            title: `${c.cards} cards · ${c.seen} seen · ${c.due} due`,
            onclick: () => {
              state.chapter = c.id;
              render();
            }
          },
          c.zh
        )
      )
    );

    toggle.textContent = state.showNew ? '隐藏新词 · hide new' : '含新词 · show new';
    toggle.className = `chip${state.showNew ? ' is-active' : ''}`;
    countChip.textContent = `${data.counts.learned} / ${data.counts.total} 已学`;

    const visible = visibleWords();
    const groups = new Map();
    for (const w of visible) {
      if (!groups.has(w.chapter)) groups.set(w.chapter, []);
      groups.get(w.chapter).push(w);
    }

    const nodes = [];
    for (const [id, words] of groups) {
      const meta = byId.get(id);
      nodes.push(
        h(
          'div',
          { class: 'section-title' },
          h('h2', {}, meta ? meta.zh : id === 'mine' ? '我的词' : '电脑词'),
          h('span', { class: 'zh' }, meta ? meta.title : ''),
          h(
            'a',
            { class: 'btn ghost sm', href: `#/review/${id}`, style: { marginLeft: 'auto' } },
            'Practice'
          )
        )
      );
      nodes.push(h('div', { class: 'list' }, words.map(row)));
    }
    if (!visible.length) nodes.push(h('p', { class: 'muted small' }, 'Nothing matches that yet.'));
    list.replaceChildren(...nodes);
  }

  search.addEventListener('input', () => {
    state.q = search.value.trim();
    render();
  });

  main.replaceChildren(
    h(
      'div',
      { class: 'page-head' },
      h(
        'div',
        { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '词典 · dictionary'),
        h('h1', {}, 'Everything you have met'),
        h(
          'p',
          { class: 'lede' },
          'Characters, pinyin and meaning for the whole course, grouped by chapter. Search by 汉字, by sound (tones optional) or by meaning.'
        )
      ),
      countChip
    ),
    h(
      'section',
      { class: 'panel glass stack' },
      search,
      chips,
      h(
        'div',
        { class: 'row', style: { alignItems: 'center' } },
        toggle,
        h(
          'span',
          { class: 'tiny faint', style: { marginLeft: 'auto' } },
          'new words join review as you meet them in a chapter'
        )
      )
    ),
    list,
    h(
      'p',
      { class: 'tiny faint' },
      'Tap the speaker to hear a word. Practice opens that chapter in review — 20 cards, due first, then new ones.'
    )
  );

  render();
}
