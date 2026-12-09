import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './store.js';

const read = (name, fallback) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'content', name), 'utf8'));
  } catch (err) {
    console.error(`[content] could not read ${name}: ${err.message}`);
    return fallback;
  }
};

const baseCards = read('cards.json', []);
export const basics = read('basics.json', []);

const bare = (hanzi) => String(hanzi).replace(/[。？！?!]+$/, '');

/**
 * The basics course introduces its own words and model sentences. Turn them
 * into ordinary cards tagged level 1, ordered as the lessons meet them, so a
 * beginner reviews 你好 / 我 / 是 first instead of workplace vocabulary.
 * A card that already exists in cards.json (你好, 中国…) is pulled into the
 * course order rather than duplicated.
 */
function deriveBasicsCards() {
  const byHanzi = new Map(baseCards.map((c) => [c.hanzi, c]));
  const out = [];
  const seen = new Set();
  let order = 0;

  const adopt = (hanzi, card) => {
    const key = bare(hanzi);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const existing = byHanzi.get(hanzi) || byHanzi.get(key);
    if (existing) {
      // Even a card that is already level 1 has to join the lesson that teaches
      // it, or it stays in the loose "extra" chapter: 我 is taught in b2 yet
      // showed up under 电脑词 and never in the b2 chip.
      existing.level = 1;
      existing.order = order++;
      existing.lesson = card.lesson;
      return;
    }
    out.push({ ...card, level: 1, order: order++ });
  };

  for (const lesson of basics) {
    let words = 0;
    let sentences = 0;
    for (const step of Array.isArray(lesson.steps) ? lesson.steps : []) {
      if (step.kind === 'words') {
        for (const w of step.words || []) {
          if (!w?.hanzi) continue;
          adopt(w.hanzi, {
            id: `${lesson.id}-w${++words}`,
            hanzi: w.hanzi,
            pinyin: w.pinyin,
            en: w.en,
            type: 'word',
            tags: ['basics', lesson.zh],
            lesson: lesson.id
          });
        }
      } else if (step.kind === 'build' && Array.isArray(step.parts) && step.parts.length) {
        const hanzi = step.parts.join('') + (step.punct || '。');
        adopt(hanzi, {
          id: `${lesson.id}-s${++sentences}`,
          hanzi,
          pinyin: step.pinyin,
          en: step.en,
          type: 'sentence',
          tags: ['basics', lesson.zh],
          lesson: lesson.id
        });
      }
    }
  }
  return out;
}

export const content = {
  cards: baseCards.concat(deriveBasicsCards()),
  texts: read('texts.json', []),
  basics,
  lab: read('computer.json', { shortcuts: [], uiTerms: [], homophones: [], errors: [], ime: [], drills: [] })
};

export const cardById = new Map(content.cards.map((c) => [c.id, c]));
