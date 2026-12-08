// Pinyin comparison for reading practice: "wǒ", "wo3" and "wo" are all valid input.
// Tone marks carry a number; neutral syllables (ma) carry none, and ü is written v/u.

const MARKED = {
  'ā': ['a', 1], 'á': ['a', 2], 'ǎ': ['a', 3], 'à': ['a', 4],
  'ē': ['e', 1], 'é': ['e', 2], 'ě': ['e', 3], 'è': ['e', 4],
  'ī': ['i', 1], 'í': ['i', 2], 'ǐ': ['i', 3], 'ì': ['i', 4],
  'ō': ['o', 1], 'ó': ['o', 2], 'ǒ': ['o', 3], 'ò': ['o', 4],
  'ū': ['u', 1], 'ú': ['u', 2], 'ǔ': ['u', 3], 'ù': ['u', 4],
  'ǖ': ['u', 1], 'ǘ': ['u', 2], 'ǚ': ['u', 3], 'ǜ': ['u', 4],
  'ü': ['u', 0], 'ń': ['n', 2], 'ň': ['n', 3], 'ǹ': ['n', 4], 'ḿ': ['m', 2], 'ê': ['e', 0]
};

/** Letters without tones, plus the tones in the order they were written. */
export function parsePinyin(input) {
  const text = String(input ?? '').toLowerCase();
  let base = '';
  const tones = [];
  for (const ch of text) {
    const marked = MARKED[ch];
    if (marked) {
      base += marked[0];
      if (marked[1]) tones.push(marked[1]);
      continue;
    }
    if (ch >= '0' && ch <= '5') {
      const n = Number(ch);
      if (n >= 1 && n <= 4) tones.push(n); // 5 and 0 are the neutral tone
      continue;
    }
    if (ch === 'v') { base += 'u'; continue; }
    if (ch === ':') continue; // "u:" typed for ü
    if (ch >= 'a' && ch <= 'z') base += ch;
    // spaces, apostrophes, punctuation and anything else are ignored
  }
  return { base, tones };
}

/**
 * Compare what the learner typed with the card's pinyin.
 * level: exact (letters + tones) · notone (letters right, no tone given)
 *      · tones (letters right, tones wrong) · wrong · empty
 */
export function checkPinyin(target, typed) {
  const want = parsePinyin(target);
  const got = parsePinyin(typed);
  if (!got.base) return { level: 'empty', want, got };
  if (got.base !== want.base) return { level: 'wrong', want, got };
  const sameTones = want.tones.length === got.tones.length && want.tones.every((t, k) => t === got.tones[k]);
  if (sameTones) return { level: 'exact', want, got };
  if (!got.tones.length) return { level: 'notone', want, got };
  return { level: 'tones', want, got };
}
