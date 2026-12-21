# 知星 Zhīxīng

A personal Chinese-learning PWA: single user, local-first, no accounts, no course marketplace.
It is built around the two things that actually gate using Chinese — **understanding real text**
and **producing characters on a keyboard** — with speaking as the third leg.

Starts from almost zero: the course begins with pinyin and the four tones, then builds one
sentence pattern at a time (A 是 B, 有/没有, 这/那/的, 在, 喜欢, time words, 会/能/想, prices),
with tappable word tiles for assembling sentences yourself.

Runs on your own machine at `http://127.0.0.1:4747`. Zero npm dependencies.

## Run it

```bash
npm start          # http://127.0.0.1:4747
npm run dev        # same, restarts on file changes
PORT=5000 npm start
```

First visit asks you to create a passphrase (6+ characters, stored as a scrypt hash in
`data/auth.json`). Every later visit asks for it. One user, one passphrase.

You can also seed it non-interactively:

```bash
APP_PASSWORD='your passphrase' npm start
```

Install it as an app: Chrome/Edge → the install icon in the address bar; Safari on iOS →
Share → Add to Home Screen. A service worker caches the shell so it opens offline
(reviewing still needs the local server, since that is where your progress lives).

## What is in it

| Section | 中文 | What it trains |
| --- | --- | --- |
| Today | 今天 | Streak, today's queue, one word of the day |
| Basics | 基础 | The from-zero course: pinyin and tones, then one sentence pattern per chapter (是, 有, 的, 在, 吗, time, 会/能/想), each with word tiles you assemble into sentences. Twelve beginner chapters, plus chapter 13 for classroom and meta words (请, 能, 怎么, 告诉, 检查…) |
| Review | 复习 | Spaced repetition (SM-2 flavoured) over 300 practical cards, beginning with the course vocabulary. A due card shows the characters and asks for the **sound** — type `wo`, `wo3` or `wǒ` for 我 — so you practise reading, not guessing characters from English. The chapter strip drills one lesson at a time — picking a chapter by hand hands you all of its new words at once, budget or not |
| Type | 打字 | Type characters with your own IME, using only the words review has graded correct — meaning (and pinyin for sentences) in front, characters out of your IME. Each set opens with whatever you typed longest ago, so two sessions in a row share nothing. Pick-the-character asks every character you know, homophones first and near sounds after. Chapter strip and `#/write/<chapter>` scope it to one lesson |
| Read | 阅读 | 27 texts, beginner first — nineteen at HSK 1 and below (15 pre-HSK 1, 4 at HSK 1: greetings, a first conversation, a first class, tea or water, family, a shop, a café order, a cat at home, the time and a plan, a friend, one day, a dog, a cold day, buying fruit, a friend visits, a trip to Beijing, buying a Chinese book, my teacher), then WeChat, email, delivery chat, rental ad, update dialog, bank error, hospital SMS, station announcement — tappable words, TTS, comprehension quiz |
| Words | 词典 | Every character the app knows, grouped by chapter: hanzi, pinyin, meaning, and whether you have met it (new / learning / known). Search by 汉字, by pinyin without tones, or by meaning |
| Computer | 电脑 | UI labels, 16 keyboard shortcuts, 8 error dialogs, a 10-point IME guide |
| Speak | 口语 | Model audio, microphone check, per-character feedback |
| Add | 添加 | Your own words and sentences, immediately in every mode |
| Progress | 进度 | HSK grade, streak, a year of days, accuracy by skill, leech list, JSON backup |

The design brief: liquid glass panels with fluted (ribbed) glass accents, no images, no
frameworks, no build step. Everything is hand-written CSS and vanilla ES modules.

## Data

Everything lives in `./data` (git-ignored):

- `db.json` — settings, your cards, review state, attempts, reading scores
- `auth.json` — the passphrase hash
- `secret` — the session-cookie HMAC key

`Progress → Backup JSON` (or `GET /api/export`) downloads a copy. Delete `data/auth.json`
to reset a forgotten passphrase — progress survives.

Seed content is plain JSON in `content/` and can be edited freely:

- `basics.json` — the beginner course. Each lesson has `steps` of kind `note`, `tip`,
  `tones`, `words` (`{hanzi, pinyin, en}`) or `build` (`{en, pinyin, parts: [...]}`). The words
  and built sentences automatically become level-1 cards in the order the lessons teach them,
  so new reviews never jump ahead to workplace vocabulary.
- `cards.json` — `{ id, hanzi, pinyin, en, type, tags, ex: { h, p, en } }`
- `texts.json` — body lines, glossary, quiz
- `computer.json` — shortcuts, UI terms, homophones, error messages, IME guide

Restart the server after editing seed content. Your own cards are never touched.

## Notes and limits

- Speech recognition uses the Web Speech API and works in Chrome/Edge (it streams audio to
  the browser vendor's recogniser). Safari/Firefox fall back to listening and self-rating.
- Model audio uses `speechSynthesis` with a `zh-CN` voice; quality depends on what your OS has.
- Single user by design: no roles, no sharing, no sync. Back up `data/db.json`.
- Passphrase rate limiting is in memory (8 failures / IP / 10 min), which is enough for
  localhost; put it behind a reverse proxy if you ever expose it.

## Tests

```bash
npm test
```
