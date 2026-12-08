import { api } from './api.js';
import { h } from './ui.js';

const index = new Map();
let matchable = new Set();
let loaded = false;

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;
export const isHan = (ch) => HAN.test(ch);

export async function loadDict() {
  if (loaded) return;
  try {
    const { words } = await api.get('/api/dict');
    for (const w of words) {
      index.set(w.hanzi, w);
      if (w.hanzi.length <= 4) matchable.add(w.hanzi);
    }
    loaded = true;
  } catch (err) {
    if (err.message !== 'unauthorized') console.warn('[dict]', err.message);
  }
}

export function lookup(word) {
  return index.get(word) || null;
}

/**
 * Greedy longest-match segmentation. Non-Han runs (numbers, ASCII, punctuation)
 * come back as plain text so prices and menu paths stay readable.
 */
export function tokenize(text) {
  const chars = Array.from(String(text || ''));
  const out = [];
  let i = 0;
  while (i < chars.length) {
    if (!isHan(chars[i])) {
      let j = i;
      while (j < chars.length && !isHan(chars[j])) j++;
      out.push({ text: chars.slice(i, j).join(''), dict: null });
      i = j;
      continue;
    }
    let hit = null;
    for (let len = Math.min(4, chars.length - i); len >= 2; len--) {
      const cand = chars.slice(i, i + len).join('');
      if (matchable.has(cand)) {
        hit = { text: cand, dict: index.get(cand) };
        i += len;
        break;
      }
    }
    if (!hit) {
      const c = chars[i];
      hit = { text: c, dict: index.get(c) || null };
      i += 1;
    }
    out.push(hit);
  }
  return out;
}

export function renderTokens(text, onTap) {
  const f = document.createDocumentFragment();
  for (const tok of tokenize(text)) {
    if (!tok.dict) {
      f.append(document.createTextNode(tok.text));
      continue;
    }
    const span = h(
      'span',
      {
        class: 'tok has-def',
        tabindex: '0',
        role: 'button',
        'aria-label': `${tok.text}, ${tok.dict.pinyin}, ${tok.dict.en}`,
        title: `${tok.dict.pinyin} — ${tok.dict.en}`
      },
      tok.text
    );
    const open = (e) => {
      e.stopPropagation();
      onTap(tok.dict, span);
    };
    span.addEventListener('click', open);
    span.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open(e);
      }
    });
    f.append(span);
  }
  return f;
}
