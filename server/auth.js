import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.js';

const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret');
const COOKIE = 'zx_session';
const MAX_AGE_S = 60 * 60 * 24 * 30;

fs.mkdirSync(DATA_DIR, { recursive: true });

function secret() {
  try {
    const s = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (s.length >= 32) return s;
  } catch {}
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_FILE, s, { mode: 0o600 });
  return s;
}

const SECRET = secret();

function hash(password, salt) {
  return crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}

function readAuth() {
  try {
    return JSON.parse(fs.readFileSync(AUTH_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeAuth(rec) {
  fs.writeFileSync(AUTH_FILE, JSON.stringify(rec, null, 2), { mode: 0o600 });
}

// A password can be supplied on first boot with APP_PASSWORD, otherwise the
// first visit asks for one.
if (!readAuth() && process.env.APP_PASSWORD) {
  setPassword(process.env.APP_PASSWORD);
}

export function hasPassword() {
  return Boolean(readAuth());
}

export function setPassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    const err = new Error('Use at least 6 characters.');
    err.status = 400;
    throw err;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  writeAuth({ salt, hash: hash(password, salt), algo: 'scrypt-16384-8-1', at: Date.now() });
  return true;
}

export function verifyPassword(password) {
  const rec = readAuth();
  if (!rec) return false;
  const attempt = Buffer.from(hash(String(password || ''), rec.salt), 'hex');
  const expected = Buffer.from(rec.hash, 'hex');
  if (attempt.length !== expected.length) return false;
  return crypto.timingSafeEqual(attempt, expected);
}

function sign(payload) {
  return crypto.createHmac('sha256', SECRET).update(payload).digest('hex');
}

export function sessionCookie() {
  const exp = Date.now() + MAX_AGE_S * 1000;
  const value = `${exp}.${sign(String(exp))}`;
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function isAuthed(req) {
  const raw = parseCookies(req.headers.cookie || '')[COOKIE];
  if (!raw) return false;
  const [exp, sig] = raw.split('.');
  if (!exp || !sig) return false;
  const expected = sign(exp);
  if (sig.length !== expected.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  return Number(exp) > Date.now();
}

// Very small brute-force guard: 8 failures per IP per 10 minutes.
const fails = new Map();
export function tooManyFails(ip) {
  const rec = fails.get(ip);
  if (!rec || rec.reset < Date.now()) return false;
  return rec.n >= 8;
}
export function noteFail(ip) {
  const rec = fails.get(ip);
  if (!rec || rec.reset < Date.now()) fails.set(ip, { n: 1, reset: Date.now() + 10 * 60_000 });
  else rec.n++;
}
export function clearFails(ip) {
  fails.delete(ip);
}
