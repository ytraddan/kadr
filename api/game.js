// Кадр — серверная логика комнат для Vercel. Состояние хранится в Upstash Redis (REST).
const crypto = require('crypto');
let MOVIES = require('./_movies.js');
const CLUES = require('./_clues.js');

const REVEAL_SEC = 6;
const MAX_PLAYERS = 6;
const ROOM_TTL = 3 * 3600;

// ---------- storage ----------
const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const R_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const mem = globalThis.__kadrMem || (globalThis.__kadrMem = new Map()); // local dev only

async function redis(cmd) {
  if (!R_URL) {
    if (process.env.VERCEL) throw httpErr(400, 'Хранилище не настроено: подключите Upstash Redis к проекту');
    const [op, key, val, ...rest] = cmd;
    if (op === 'GET') return mem.get(key) ?? null;
    if (op === 'DEL') { mem.delete(key); return 1; }
    if (op === 'SET') {
      if (rest.includes('NX') && mem.has(key)) return null;
      mem.set(key, val);
      const px = rest.indexOf('PX');
      if (px >= 0) setTimeout(() => mem.get(key) === val && mem.delete(key), Number(rest[px + 1])).unref?.();
      return 'OK';
    }
    if (op === 'EXISTS') return mem.has(key) ? 1 : 0;
    return null;
  }
  const res = await fetch(R_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${R_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  return data.result;
}
const loadRoom = async (code) => { const s = await redis(['GET', 'room:' + code]); return s ? JSON.parse(s) : null; };
const saveRoom = (r) => redis(['SET', 'room:' + r.code, JSON.stringify(r), 'EX', ROOM_TTL]);

async function withLock(code, fn) {
  const key = 'lock:' + code;
  const tok = crypto.randomBytes(6).toString('hex');
  for (let i = 0; i < 40; i++) {
    if (await redis(['SET', key, tok, 'NX', 'PX', 4000])) {
      try { return await fn(); } finally { await redis(['DEL', key]); }
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw httpErr(409, 'Сервер занят, попробуйте ещё раз');
}

// ---------- helpers ----------
function httpErr(status, detail) { const e = new Error(detail); e.status = status; return e; }
const now = () => Date.now() / 1000;
const hex = (n) => crypto.randomBytes(n).toString('hex');
const rnd = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

function norm(s) {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/&/g, ' and ')
    .replace(/[«»"'’`.,:;!?()\-–—…/]/g, ' ')
    .replace(/(^|\s)(the|a|an)(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function ratio(a, b) { // 2*LCS/(|a|+|b|) — близко к difflib.SequenceMatcher
  if (!a.length && !b.length) return 1;
  const dp = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return (2 * dp[b.length]) / (a.length + b.length);
}
function variants(m) {
  const out = new Set();
  for (const t of [m.ru, m.en, ...(m.aliases || [])]) {
    out.add(norm(t));
    if (t.includes(':')) out.add(norm(t.split(':')[0]));
  }
  out.delete('');
  return out;
}
function isCorrect(guess, m) {
  const g = norm(guess);
  if (g.length < 2) return false;
  for (const v of variants(m)) {
    if (g === v) return true;
    const r = ratio(g, v);
    if (v.length >= 5 && r >= 0.82) return true;
    if (v.length < 5 && r >= 0.9) return true;
  }
  return false;
}
function cleanName(n) {
  n = String(n || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  if (!n) throw httpErr(400, 'Введите имя');
  return n;
}
function clampSettings(r, { rounds, mode, seconds } = {}) {
  if (rounds != null) r.rounds = Math.max(3, Math.min(20, parseInt(rounds, 10) || 10));
  if (mode === 'options' || mode === 'input') r.mode = mode;
  if (seconds != null) r.seconds = Math.max(10, Math.min(60, parseInt(seconds, 10) || 20));
}
function addPlayer(r, name) {
  const token = hex(12), id = hex(4);
  r.players.push({ id, token, name, score: 0, seen: now(), streak: 0, best: 0, correct: 0 });
  return { token, id };
}
function playerByToken(r, token) {
  const p = r.players.find((x) => x.token === token);
  if (!p) throw httpErr(403, 'Вы не в этой комнате');
  return p;
}
const online = (p) => now() - p.seen < 8;
const byId = (id) => MOVIES.find((m) => m.id === id);

// ---------- TMDB catalog ----------
// Keep the API Read Access Token on the server. Cache the expanded catalog in Redis for 12 hours.
let catalogLoaded = false;
async function ensureCatalog() {
  if (catalogLoaded) return;
  const token = process.env.TMDB_API_READ_ACCESS_TOKEN;
  if (!token) { catalogLoaded = true; return; }
  try {
    const cached = await redis(['GET', 'kadr:tmdb:movies:v1']);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length >= 400) {
        const ids = new Set(MOVIES.map((m) => m.id));
        MOVIES = MOVIES.concat(parsed.filter((m) => !ids.has(m.id)));
        catalogLoaded = true;
        return;
      }
    }
    const pages = Array.from({ length: 25 }, (_, i) => i + 1);
    const batches = [];
    for (let i = 0; i < pages.length; i += 25) {
      const group = await Promise.all(pages.slice(i, i + 25).map(async (page) => {
        const url = new URL('https://api.themoviedb.org/3/discover/movie');
        url.searchParams.set('include_adult', 'false');
        url.searchParams.set('include_video', 'false');
        url.searchParams.set('language', 'ru-RU');
        url.searchParams.set('page', String(page));
        url.searchParams.set('sort_by', 'popularity.desc');
        url.searchParams.set('vote_count.gte', '100');
        const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' } });
        if (!response.ok) throw new Error('TMDB HTTP ' + response.status);
        return response.json();
      }));
      batches.push(...group.flatMap((data) => data.results || []));
    }
    const existing = new Set(MOVIES.map((m) => m.id));
    const extra = [];
    for (const movie of batches) {
      if (!movie || !movie.id || existing.has('tmdb-' + movie.id)) continue;
      const images = [movie.backdrop_path, movie.poster_path].filter(Boolean);
      if (!images.length) continue;
      const year = Number(String(movie.release_date || '').slice(0, 4));
      if (!year) continue;
      const ru = String(movie.title || movie.original_title || '').trim();
      const en = String(movie.original_title || movie.title || '').trim();
      if (!ru || !en) continue;
      const item = {
        id: 'tmdb-' + movie.id, ru, en, aliases: [en, movie.title].filter(Boolean),
        year, frames: images.map((path) => 'https://image.tmdb.org/t/p/w1280' + path),
      };
      existing.add(item.id);
      extra.push(item);
    }
    if (extra.length >= 300) {
      MOVIES = MOVIES.concat(extra);
      await redis(['SET', 'kadr:tmdb:movies:v1', JSON.stringify(extra), 'EX', 43200]);
    }
    catalogLoaded = true;
  } catch (error) {
    // A TMDB outage must never prevent an otherwise playable game.
    console.error('TMDB catalog unavailable:', error.message);
    catalogLoaded = true;
  }
}

// ---------- game flow ----------
function makeGamePlan(rounds) {
  const specialCount = Math.min(4, Math.floor(rounds / 5));
  const eligible = shuffle(MOVIES.filter((m) => CLUES[m.id]).map((m) => m.id));
  const positions = [];
  const candidates = shuffle(Array.from({ length: rounds }, (_, i) => i).filter((i) => i > 0 && i < rounds - 1));
  for (const pos of candidates) {
    if (positions.every((p) => Math.abs(p - pos) > 1)) positions.push(pos);
    if (positions.length >= Math.min(specialCount, eligible.length)) break;
  }
  const deck = new Array(rounds);
  const roundKinds = new Array(rounds).fill('image');
  const used = new Set();
  const types = shuffle(['plot', 'cast', 'credits']);
  positions.forEach((pos, i) => {
    const id = eligible.find((candidate) => !used.has(candidate));
    if (!id) return;
    used.add(id);
    deck[pos] = id;
    roundKinds[pos] = types[i % types.length];
  });
  const rest = shuffle(MOVIES.map((m) => m.id).filter((id) => !used.has(id)));
  for (let i = 0; i < rounds; i++) if (!deck[i]) deck[i] = rest.shift();
  return { deck, roundKinds };
}

function startRound(r) {
  r.round += 1;
  const m = byId(r.deck[r.round - 1]);
  const kind = (r.roundKinds && r.roundKinds[r.round - 1]) || 'image';
  const clue = kind === 'image' ? null : CLUES[m.id];
  const frame = kind === 'image' ? rnd(m.frames) : null;
  let options = null, correctIndex = null;
  if (r.mode === 'options') {
    const others = MOVIES.filter((x) => x.id !== m.id)
      .map((x) => [Math.abs(x.year - m.year) + Math.random() * 25, x])
      .sort((a, b) => a[0] - b[0]).slice(0, 3).map((x) => x[1]);
    const opts = shuffle([m, ...others]);
    options = opts.map((o) => o.id);
    correctIndex = options.indexOf(m.id);
  }
  r.cur = { movie: m.id, kind, clue, frame, options, correctIndex, started: now(), deadline: now() + r.seconds, answers: {} };
  r.phase = 'round';
}
function finishRound(r) {
  const cur = r.cur;
  for (const p of r.players) { const a = cur.answers[p.id]; if (!a || !a.ok) p.streak = 0; }
  r.phase = 'reveal';
  r.revealUntil = now() + REVEAL_SEC;
  const m = byId(cur.movie);
  const results = {};
  for (const [pid, a] of Object.entries(cur.answers)) results[pid] = { ok: !!a.ok, pts: a.pts || 0 };
  r.history.push({ kind: cur.kind || 'image', frame: cur.frame, ru: m.ru, en: m.en, year: m.year, results });
}
function tick(r) {
  const t = now();
  let changed = false;
  if (r.phase === 'round') {
    const cur = r.cur;
    const active = r.players.filter(online);
    const done = active.length > 0 && active.every((p) => cur.answers[p.id] && (r.mode === 'options' || cur.answers[p.id].ok));
    if (t >= cur.deadline || done) { finishRound(r); changed = true; }
  } else if (r.phase === 'reveal' && t >= r.revealUntil) {
    if (r.round >= r.rounds) r.phase = 'final'; else startRound(r);
    changed = true;
  }
  return changed;
}
const scoreFor = (r, cur) => 100 + Math.round((100 * Math.max(0, cur.deadline - now())) / r.seconds);

function publicState(r, me) {
  const st = {
    code: r.code, phase: r.phase, host: r.host, me: me.id,
    rounds: r.rounds, mode: r.mode, seconds: r.seconds, round: r.round, serverNow: now(),
    players: r.players.map((p) => ({ id: p.id, name: p.name, score: p.score, online: online(p), streak: p.streak })),
  };
  if (r.phase === 'round' || r.phase === 'reveal') {
    const cur = r.cur;
    const m = byId(cur.movie);
    st.kind = cur.kind || 'image'; st.frame = cur.frame; st.deadline = cur.deadline; st.started = cur.started;
    if (cur.clue) st.clue = cur.clue;
    if (cur.options) {
      st.options = cur.options.map((id) => { const o = byId(id); return { title: o.ru, sub: o.en !== o.ru ? `${o.en} · ${o.year}` : String(o.year) }; });
    }
    st.answered = {};
    for (const [pid, a] of Object.entries(cur.answers)) st.answered[pid] = (r.phase === 'reveal' || r.mode === 'input') ? !!a.ok : null;
    const mine = cur.answers[me.id];
    st.myAnswer = mine ? { choice: mine.choice ?? null, ok: (r.phase === 'reveal' || r.mode === 'input') ? !!mine.ok : null, pts: mine.pts || 0, tries: mine.tries || [] } : null;
    if (r.mode === 'input' && now() >= cur.started + r.seconds / 2) st.hint = `${m.year} год`;
    if (r.phase === 'reveal') {
      const results = {};
      for (const [pid, a] of Object.entries(cur.answers)) results[pid] = { ok: !!a.ok, pts: a.pts || 0, choice: a.choice ?? null, text: (a.tries || [null]).slice(-1)[0] };
      st.reveal = { ru: m.ru, en: m.en, year: m.year, kind: cur.kind || 'image', correctIndex: cur.correctIndex, until: r.revealUntil, results };
    }
  }
  if (r.phase === 'final') {
    st.history = r.history;
    st.stats = {};
    for (const p of r.players) st.stats[p.id] = { correct: p.correct, best: p.best };
  }
  return st;
}

async function getRoomOr404(code) {
  const r = await loadRoom(String(code || '').toUpperCase());
  if (!r) throw httpErr(404, 'Комната не найдена');
  return r;
}

// ---------- routes ----------
async function route(method, parts, body, query) {
  // POST /api/rooms
  if (parts.length === 1 && parts[0] === 'rooms' && method === 'POST') {
    const name = cleanName(body.name);
    let code;
    for (let i = 0; i < 20; i++) {
      code = Array.from({ length: 4 }, () => rnd('ABCDEFGHJKLMNPQRSTUVWXYZ23456789')).join('');
      if (!(await redis(['EXISTS', 'room:' + code]))) break;
    }
    const r = { code, phase: 'lobby', players: [], round: 0, rounds: 10, mode: 'options', seconds: 20, deck: [], cur: null, history: [] };
    clampSettings(r, body);
    const { token, id } = addPlayer(r, name);
    r.host = id;
    await saveRoom(r);
    return { code, token };
  }
  if (parts[0] === 'health') return { ok: true, movies: MOVIES.length, storage: R_URL ? 'redis' : 'memory', tmdb: !!process.env.TMDB_API_READ_ACCESS_TOKEN };
  if (parts[0] !== 'rooms' || !parts[1]) throw httpErr(404, 'Не найдено');
  const code = parts[1].toUpperCase();
  const action = parts[2] || '';

  if (method === 'GET' && !action) {
    return withLock(code, async () => {
      const r = await getRoomOr404(code);
      const me = playerByToken(r, query.token);
      me.seen = now();
      tick(r);
      await saveRoom(r);
      return publicState(r, me);
    });
  }
  if (method !== 'POST') throw httpErr(405, 'Метод не поддерживается');

  return withLock(code, async () => {
    const r = await getRoomOr404(code);
    let out;
    if (action === 'join') {
      const name = cleanName(body.name);
      const same = r.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
      if (same) {
        if (online(same)) throw httpErr(409, 'Это имя уже занято в комнате');
        same.token = hex(12); same.seen = now();
        out = { code: r.code, token: same.token };
      } else {
        if (r.phase !== 'lobby') throw httpErr(409, 'Игра уже идёт');
        if (r.players.length >= MAX_PLAYERS) throw httpErr(409, 'Комната заполнена');
        out = { code: r.code, token: addPlayer(r, name).token };
      }
    } else {
      const me = playerByToken(r, body.token);
      me.seen = now();
      if (action === 'settings') {
        if (me.id !== r.host || r.phase !== 'lobby') throw httpErr(403, 'Настройки меняет создатель комнаты');
        clampSettings(r, body);
      } else if (action === 'start') {
        if (me.id !== r.host) throw httpErr(403, 'Начать может только создатель комнаты');
        if (r.phase !== 'lobby' && r.phase !== 'final') throw httpErr(409, 'Игра уже идёт');
        for (const p of r.players) Object.assign(p, { score: 0, streak: 0, best: 0, correct: 0 });
        await ensureCatalog();
        const plan = makeGamePlan(r.rounds);
        r.deck = plan.deck; r.roundKinds = plan.roundKinds;
        r.round = 0; r.history = [];
        startRound(r);
      } else if (action === 'lobby') {
        if (me.id !== r.host) throw httpErr(403, 'Только создатель комнаты');
        r.phase = 'lobby'; r.round = 0;
      } else if (action === 'answer') {
        tick(r);
        if (r.phase !== 'round') throw httpErr(409, 'Раунд уже закончился');
        const cur = r.cur;
        const m = byId(cur.movie);
        let a = cur.answers[me.id];
        let ok, pts;
        if (r.mode === 'options') {
          if (a) throw httpErr(409, 'Ответ уже принят');
          const ch = body.choice;
          if (typeof ch !== 'number' || ch < 0 || ch >= cur.options.length) throw httpErr(400, 'Нет такого варианта');
          ok = ch === cur.correctIndex;
          pts = ok ? scoreFor(r, cur) : 0;
          cur.answers[me.id] = { choice: ch, ok, pts };
        } else {
          const text = String(body.text || '').trim().slice(0, 80);
          if (!text) throw httpErr(400, 'Пустой ответ');
          a = a || { ok: false, pts: 0, tries: [] };
          if (a.ok) throw httpErr(409, 'Вы уже угадали');
          a.tries.push(text);
          if (isCorrect(text, m)) {
            a.ok = true;
            const penalty = now() >= cur.started + r.seconds / 2 ? 0.75 : 1;
            a.pts = Math.floor(scoreFor(r, cur) * penalty);
          }
          cur.answers[me.id] = a;
          ok = a.ok; pts = a.pts;
        }
        if (ok) {
          me.streak += 1;
          pts += Math.min(me.streak >= 2 ? 25 * (me.streak - 1) : 0, 100);
          cur.answers[me.id].pts = pts;
          me.score += pts; me.correct += 1; me.best = Math.max(me.best, me.streak);
        }
        tick(r);
      } else throw httpErr(404, 'Не найдено');
      out = publicState(r, me);
    }
    await saveRoom(r);
    return out;
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const url = new URL(req.url, 'http://x');
    let p = url.searchParams.get('path') || url.pathname.replace(/^\/api\/?/, '');
    const parts = p.split('/').filter(Boolean);
    const query = Object.fromEntries(url.searchParams);
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const out = await route(req.method, parts, body || {}, query);
    res.status(200).json(out);
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.status ? e.message : 'Ошибка сервера: ' + e.message });
  }
};
