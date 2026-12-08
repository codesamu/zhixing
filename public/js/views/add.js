import { api } from '../api.js';
import { h, icon, toast, speakButton } from '../ui.js';

export default async function addView(main, ctx) {
  const hanziI = h('input', { class: 'input hanzi', placeholder: '例如：保存', required: true, maxlength: '80' });
  const pinyinI = h('input', { class: 'input', placeholder: 'bǎocún', required: true, maxlength: '120' });
  const enI = h('input', { class: 'input', placeholder: 'to save (a file)', required: true, maxlength: '160' });
  const typeI = h('select', { class: 'select' },
    h('option', { value: 'word' }, '词 · word'),
    h('option', { value: 'phrase' }, '短语 · phrase'),
    h('option', { value: 'sentence' }, '句子 · sentence')
  );
  const tagsI = h('input', { class: 'input', placeholder: 'work, computer', maxlength: '80' });
  const exH = h('input', { class: 'input hanzi', placeholder: '请保存文件。' });
  const exP = h('input', { class: 'input', placeholder: 'Qǐng bǎocún wénjiàn.' });
  const exE = h('input', { class: 'input', placeholder: 'Please save the file.' });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Save to my deck');

  const listMount = h('div', { class: 'list' });
  const countChip = h('span', { class: 'chip' });

  const form = h('form', { class: 'panel glass stack' },
    h('div', { class: 'form-grid' },
      h('div', { class: 'field' }, h('label', {}, '中文 Hanzi'), hanziI),
      h('div', { class: 'field' }, h('label', {}, '拼音 Pinyin'), pinyinI)
    ),
    h('div', { class: 'field' }, h('label', {}, '意思 Meaning'), enI),
    h('div', { class: 'form-grid' },
      h('div', { class: 'field' }, h('label', {}, 'Type'), typeI),
      h('div', { class: 'field' }, h('label', {}, 'Tags'), tagsI)
    ),
    h('details', {},
      h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, 'Example sentence (optional)'),
      h('div', { class: 'stack', style: { marginTop: '10px', gap: '8px' } },
        exH, exP, exE
      )
    ),
    h('div', { class: 'row' }, submit, h('span', { class: 'tiny faint' }, 'Added cards are due immediately.'))
  );

  async function refresh() {
    const { cards } = await api.get('/api/cards');
    const mine = cards.filter((c) => String(c.id).startsWith('u-'));
    countChip.textContent = `${mine.length} 个自己的词`;
    listMount.replaceChildren(
      ...(mine.length
        ? mine
            .slice()
            .reverse()
            .map((c) =>
              h('div', { class: 'list-item' },
                h('span', { class: 'li-zh' }, c.hanzi),
                h('span', { class: 'li-main' },
                  h('b', {}, `${c.pinyin} — ${c.en}`),
                  h('span', {}, c.type)
                ),
                speakButton(c.hanzi, 'icon-btn'),
                h('button', {
                  class: 'icon-btn',
                  type: 'button',
                  'aria-label': 'Delete',
                  html: icon('trash', 16),
                  onclick: async () => {
                    try {
                      await api.del(`/api/cards/${c.id}`);
                      toast('Removed');
                      refresh();
                      ctx.reload();
                    } catch (err) {
                      toast(err.message);
                    }
                  }
                })
              )
            )
        : [h('p', { class: 'muted small' }, 'Nothing yet. Add the phrase you needed today — the one you had to look up.')])
    );
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try {
      await api.post('/api/cards', {
        hanzi: hanziI.value,
        pinyin: pinyinI.value,
        en: enI.value,
        type: typeI.value,
        tags: tagsI.value.split(',').map((t) => t.trim()).filter(Boolean),
        exHanzi: exH.value,
        exPinyin: exP.value,
        exEn: exE.value
      });
      toast('已保存 · saved');
      form.reset();
      hanziI.focus();
      refresh();
      ctx.reload();
    } catch (err) {
      toast(err.message);
    }
    submit.disabled = false;
  });

  main.replaceChildren(
    h('div', { class: 'page-head' },
      h('div', { class: 'stack', style: { gap: '4px' } },
        h('p', { class: 'eyebrow' }, '添加 · your own material'),
        h('h1', {}, 'Add what you actually needed'),
        h('p', { class: 'lede' },
          'The deck is a starter, not a syllabus. Every word you had to look up today belongs here — it joins review, typing and speaking.'
        )
      ),
      countChip
    ),
    form,
    h('section', { class: 'stack' },
      h('div', { class: 'section-title' }, h('h2', {}, '我的词'), h('span', { class: 'zh' }, 'your additions')),
      listMount
    )
  );

  refresh().catch(() => {});
}
