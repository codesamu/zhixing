let defaultRate = 0.92;
let active = null;

export function setRate(rate) {
  const n = Number(rate);
  if (Number.isFinite(n)) defaultRate = Math.min(1.3, Math.max(0.5, n));
}

export function initSpeech() {
  if (!('speechSynthesis' in window)) return;
  const load = () => window.speechSynthesis.getVoices();
  load();
  window.speechSynthesis.addEventListener?.('voiceschanged', load);
}

function pickVoice() {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  return (
    voices.find((v) => /^zh[-_]CN/i.test(v.lang) && /xiaoxiao|ting|mandarin|huihui|yaoyao/i.test(v.name)) ||
    voices.find((v) => /^zh[-_]CN/i.test(v.lang)) ||
    voices.find((v) => /^zh/i.test(v.lang)) ||
    null
  );
}

export function speak(text, rate) {
  if (!('speechSynthesis' in window) || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(text));
    u.lang = 'zh-CN';
    u.rate = Number(rate) || defaultRate;
    const voice = pickVoice();
    if (voice) u.voice = voice;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  try {
    window.speechSynthesis?.cancel();
  } catch {}
}

export const canRecognize = () => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

export function listen({ onPartial, onFinal, onError, onEnd } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.('unsupported');
    return { stop() {} };
  }
  const rec = new SR();
  rec.lang = 'zh-CN';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  let finalText = '';
  let ended = false;

  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) finalText += res[0].transcript;
      else interim += res[0].transcript;
    }
    onPartial?.(finalText + interim);
  };
  rec.onerror = (e) => onError?.(e.error || 'error');
  rec.onend = () => {
    if (ended) return;
    ended = true;
    active = null;
    onFinal?.(finalText);
    onEnd?.(finalText);
  };

  active = rec;
  try {
    rec.start();
  } catch {
    onError?.('busy');
  }

  return {
    stop() {
      try {
        rec.stop();
      } catch {}
    }
  };
}

export function stopListening() {
  if (!active) return;
  try {
    active.abort();
  } catch {}
  active = null;
}

const KEEP = /[^\p{Script=Han}A-Za-z0-9]/gu;
export const normalizeHan = (s) => String(s || '').replace(KEEP, '').toLowerCase();

function lcsMarks(target, said) {
  const a = Array.from(target);
  const b = Array.from(said);
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const marks = new Array(n).fill(false);
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      marks[i] = true;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  return marks;
}

export function spokenScore(target, said) {
  const t = normalizeHan(target);
  const s = normalizeHan(said);
  if (!t.length) return { pct: 0, marks: [], said: s };
  const marks = lcsMarks(t, s);
  const hit = marks.filter(Boolean).length;
  return { pct: Math.round((hit / t.length) * 100), marks, said: s };
}
