import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const TMP_FILE = path.join(DATA_DIR, 'db.json.tmp');

const defaults = () => ({
  version: 1,
  settings: {
    goal: 20,
    newPerDay: 8,
    theme: 'dark',
    rate: 0.9,
    name: ''
  },
  cards: [],
  hidden: [],
  review: {},
  attempts: [],
  readings: {},
  basics: {},
  meta: { created: Date.now() }
});

function read() {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const base = defaults();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      cards: parsed.cards || [],
      hidden: parsed.hidden || [],
      review: parsed.review || {},
      attempts: parsed.attempts || [],
      readings: parsed.readings || {},
      basics: parsed.basics || {}
    };
  } catch {
    return defaults();
  }
}

fs.mkdirSync(DATA_DIR, { recursive: true });

export const store = {
  state: read(),
  save() {
    try {
      fs.writeFileSync(TMP_FILE, JSON.stringify(this.state));
      fs.renameSync(TMP_FILE, DB_FILE);
    } catch (err) {
      console.error('[store] could not write db:', err.message);
    }
  }
};
