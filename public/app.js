(() => {
  'use strict';
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  const raw = window.__API_BASE__ || '';
  const unresolved = raw.startsWith('__PORT_');
  const API = unresolved ? (localHosts.has(location.hostname) ? '' : null) : raw;
  const DECO = ["5a4a3a5af994.jpg", "23224f506354.jpg", "ab16d58e7897.jpg", "2dd1fcbc633f.jpg", "3ce635d6c729.jpg", "737f26937825.jpg", "504373168f54.jpg", "622af9ee2060.jpg", "e7305d3d478f.jpg", "5cbd6f243e70.jpg", "b64ca07ce3de.jpg", "a0c6048bbc0e.jpg", "5caf2d276305.jpg", "6d810c83093f.jpg", "a6890887527b.jpg", "19538c4aedda.jpg", "49bbff0ada6d.jpg", "138245681429.jpg", "739606dce288.jpg", "afc4689dcbcb.jpg"];

  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  const topRoom = document.getElementById('topRoom');
  const topCode = document.getElementById('topCode');

  const S = {
    name: '', code: '', token: '', state: null, offset: 0,
    poll: null, raf: null, view: '', renderedKey: '', busy: false,
    prefs: { rounds: 10, mode: 'options', seconds: 20 },
  };

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const nowS = () => Date.now() / 1000 + S.offset;
  let toastT;
  function toast(msg, kind = '') {
    toastEl.textContent = msg;
    toastEl.className = 'toast show ' + kind;
    clearTimeout(toastT);
    toastT = setTimeout(() => (toastEl.className = 'toast'), 2600);
  }
  async function api(path, body) {
    if (API === null) throw new Error('Сервер недоступен');
    const opts = body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' }
      : { credentials: 'same-origin' };
    const res = await fetch(`${API}${path}`, opts);
    let data = null;
    try { data = await res.json(); } catch (_) { /* ignore */ }
    if (!res.ok) throw new Error((data && data.detail && (typeof data.detail === 'string' ? data.detail : 'Ошибка запроса')) || 'Ошибка сервера');
    return data;
  }
  const frameUrl = (f) => typeof f === 'string' ? `./frames/${encodeURIComponent(f)}` : (f && typeof f.url === 'string' ? f.url : '');
  const frameCredit = (f) => {
    if (!f || typeof f !== 'object') return '';
    const attribution = esc(f.attribution || f.author || 'Источник изображения');
    const license = esc(f.license || 'Лицензия');
    const source = f.sourceUrl ? `<a href="${esc(f.sourceUrl)}" target="_blank" rel="noopener noreferrer">Источник</a>` : '';
    const terms = f.licenseUrl ? `<a href="${esc(f.licenseUrl)}" target="_blank" rel="noopener noreferrer">${license}</a>` : license;
    return `<p class="frame-credit">${attribution}${source ? ' · ' + source : ''} · ${terms}</p>`;
  };
  const initials = (n) => n.trim().slice(0, 1).toUpperCase();
  const plural = (n, a, b, c) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return a;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return b;
    return c;
  };

  // ---------- home ----------
  function renderHome(prefillCode = '') {
    stopPoll();
    S.view = 'home'; S.renderedKey = '';
    topRoom.hidden = true;
    const deco = DECO.slice().sort(() => Math.random() - 0.5).slice(0, 14);
    app.innerHTML = `
      <section class="home">
        <div class="strip" aria-hidden="true">
          <div class="strip-track">${[...deco, ...deco].map((f) => `<div class="strip-cell"><img src="${frameUrl(f)}" alt="" loading="lazy"></div>`).join('')}</div>
        </div>
        <div class="home-inner">
          <div class="home-copy">
            <p class="eyebrow">Игра для двоих онлайн</p>
            <h1>Один кадр.<br>Кто первый узнает фильм?</h1>
            <p class="lead">Создайте комнату, отправьте другу четырёхбуквенный код и угадывайте фильмы по стоп-кадрам. Чем быстрее ответ — тем больше очков.</p>
            <ul class="rules">
              <li><b>100</b> очков за верный ответ</li>
              <li><b>+100</b> за скорость</li>
              <li><b>+25</b> за каждую серию подряд</li>
            </ul>
          </div>
          <div class="home-cards">
            <form class="card" id="createForm" autocomplete="off">
              <h2>Новая игра</h2>
              <label class="field"><span>Ваше имя</span>
                <input id="nameCreate" maxlength="18" placeholder="Например, Саша" value="${esc(S.name)}" data-testid="input-name-create" required>
              </label>
              <button class="btn primary" type="submit" data-testid="button-create">Создать комнату</button>
            </form>
            <form class="card" id="joinForm" autocomplete="off">
              <h2>У меня есть код</h2>
              <label class="field"><span>Ваше имя</span>
                <input id="nameJoin" maxlength="18" placeholder="Например, Женя" value="${esc(S.name)}" data-testid="input-name-join" required>
              </label>
              <label class="field"><span>Код комнаты</span>
                <input id="codeJoin" class="code-input" maxlength="4" placeholder="ABCD" value="${esc(prefillCode)}" data-testid="input-code" required>
              </label>
              <button class="btn" type="submit" data-testid="button-join">Войти</button>
            </form>
          </div>
        </div>
      </section>`;
    $('#createForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#nameCreate').value.trim();
      if (!name) return toast('Введите имя', 'bad');
      await enter(() => api('/api/rooms', { name, ...S.prefs }), name, e.submitter);
    });
    $('#joinForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#nameJoin').value.trim();
      const code = $('#codeJoin').value.trim().toUpperCase();
      if (!name) return toast('Введите имя', 'bad');
      if (code.length !== 4) return toast('Код состоит из 4 символов', 'bad');
      await enter(() => api(`/api/rooms/${code}/join`, { name }), name, e.submitter);
    });
    $('#codeJoin').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  }

  async function enter(fn, name, btn) {
    if (S.busy) return;
    S.busy = true; if (btn) btn.disabled = true;
    try {
      const r = await fn();
      S.name = name; S.code = r.code; S.token = r.token;
      try { history.replaceState(null, '', '#' + r.code); } catch (_) { /* sandboxed */ }
      startPoll();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      S.busy = false; if (btn) btn.disabled = false;
    }
  }

  // ---------- polling ----------
  function startPoll() {
    stopPoll();
    const tickPoll = async () => {
      try {
        const st = await api(`/api/rooms/${S.code}?token=${encodeURIComponent(S.token)}`);
        apply(st);
      } catch (err) {
        if (/не найдена|не в этой/.test(err.message)) { toast(err.message, 'bad'); renderHome(); return; }
      }
      S.poll = setTimeout(tickPoll, 700);
    };
    tickPoll();
    loop();
  }
  function stopPoll() { clearTimeout(S.poll); S.poll = null; cancelAnimationFrame(S.raf); }

  function apply(st) {
    if (S.view === 'home' && !S.code) return;
    S.offset = st.serverNow - Date.now() / 1000;
    S.state = st;
    topRoom.hidden = false; topCode.textContent = st.code;
    if (st.phase === 'lobby') renderLobby(st);
    else if (st.phase === 'round' || st.phase === 'reveal') renderPlay(st);
    else if (st.phase === 'final') renderFinal(st);
  }

  // smooth timers
  function loop() {
    const st = S.state;
    if (st && (st.phase === 'round' || st.phase === 'reveal')) {
      const bar = $('#timerFill');
      const num = $('#timerNum');
      if (st.phase === 'round' && bar) {
        const left = Math.max(0, st.deadline - nowS());
        const frac = left / st.seconds;
        bar.style.transform = `scaleX(${frac})`;
        bar.classList.toggle('low', left < 5);
        if (num) num.textContent = Math.ceil(left);
      }
      if (st.phase === 'reveal') {
        const nx = $('#nextIn');
        if (nx) nx.textContent = Math.max(0, Math.ceil(st.reveal.until - nowS()));
      }
    }
    S.raf = requestAnimationFrame(loop);
  }

  // ---------- lobby ----------
  function seg(name, value, items, enabled) {
    return `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${items.map(([v, l]) =>
      `<button type="button" role="radio" aria-checked="${v === value}" class="${v === value ? 'on' : ''}" data-set="${name}" data-val="${v}" ${enabled ? '' : 'disabled'} data-testid="seg-${name}-${v}">${l}</button>`).join('')}</div>`;
  }
  function renderLobby(st) {
    const isHost = st.me === st.host;
    const key = 'lobby|' + JSON.stringify([st.players.map((p) => [p.id, p.online]), st.rounds, st.mode, st.seconds, st.host]);
    if (S.renderedKey === key) return;
    S.view = 'lobby'; S.renderedKey = key;
    const others = st.players.length - 1;
    app.innerHTML = `
      <section class="lobby">
        <div class="ticket">
          <div class="ticket-main">
            <p class="eyebrow">Код комнаты</p>
            <div class="code" data-testid="text-room-code">${[...st.code].map((c) => `<span>${c}</span>`).join('')}</div>
            <p class="muted small">Друг открывает этот сайт, жмёт «У меня есть код» и вводит эти буквы.</p>
            <button class="btn ghost" id="copyCode" data-testid="button-copy-code">Скопировать код</button>
          </div>
          <div class="ticket-stub" aria-hidden="true"><span>ADMIT TWO</span></div>
        </div>
        <div class="lobby-side">
          <div class="panel">
            <h2>Игроки <span class="muted">${st.players.length}/6</span></h2>
            <ul class="plist">
              ${st.players.map((p) => `<li data-testid="player-${p.id}"><span class="ava">${esc(initials(p.name))}</span><span class="pname">${esc(p.name)}${p.id === st.me ? ' <em>вы</em>' : ''}</span>${p.id === st.host ? '<span class="tag">создатель</span>' : ''}<span class="dot ${p.online ? 'on' : ''}" title="${p.online ? 'в сети' : 'не в сети'}"></span></li>`).join('')}
              ${others === 0 ? `<li class="waiting"><span class="pulse"></span>Ждём друга…</li>` : ''}
            </ul>
          </div>
          <div class="panel">
            <h2>Настройки ${isHost ? '' : '<span class="muted small">выбирает создатель</span>'}</h2>
            <div class="setting"><span>Режим</span>${seg('mode', st.mode, [['options', '4 варианта'], ['input', 'Ввод названия']], isHost)}</div>
            <div class="setting"><span>Раундов</span>${seg('rounds', st.rounds, [[5, '5'], [10, '10'], [15, '15']], isHost)}</div>
            <div class="setting"><span>Секунд на кадр</span>${seg('seconds', st.seconds, [[15, '15'], [20, '20'], [30, '30']], isHost)}</div>
            <p class="muted small mode-note">${st.mode === 'input' ? 'Пишите название на русском или английском — опечатки прощаются. На половине времени появится подсказка с годом, но очки за ответ после неё ниже.' : 'Один ответ на кадр — выбирайте внимательно.'}</p>
          </div>
          ${isHost
            ? `<button class="btn primary big" id="startBtn" data-testid="button-start">${others === 0 ? 'Начать одному' : 'Начать игру'}</button>`
            : `<div class="panel center muted" data-testid="text-wait-host">Создатель комнаты скоро начнёт игру</div>`}
        </div>
      </section>`;
    $('#copyCode').addEventListener('click', () => copy(st.code));
    app.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', async () => {
      const k = b.dataset.set; const v = k === 'mode' ? b.dataset.val : Number(b.dataset.val);
      S.prefs[k] = v;
      try { apply(await api(`/api/rooms/${S.code}/settings`, { token: S.token, [k]: v })); } catch (err) { toast(err.message, 'bad'); }
    }));
    const sb = $('#startBtn');
    if (sb) sb.addEventListener('click', async () => {
      sb.disabled = true;
      try { apply(await api(`/api/rooms/${S.code}/start`, { token: S.token })); } catch (err) { toast(err.message, 'bad'); sb.disabled = false; }
    });
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Код скопирован'); }
    catch (_) { toast('Код: ' + text); }
  }

  // ---------- play ----------
  function scoreboard(st, compact) {
    const res = st.reveal ? st.reveal.results : {};
    const sorted = st.players.slice().sort((a, b) => b.score - a.score);
    return `<ol class="board ${compact ? 'compact' : ''}">${sorted.map((p) => {
      const answered = st.answered && p.id in st.answered;
      let status = '';
      if (st.phase === 'reveal') {
        const r = res[p.id];
        status = r && r.ok ? `<span class="pts good">+${r.pts}</span>` : `<span class="pts bad">${r ? 'мимо' : 'нет ответа'}</span>`;
      } else if (st.mode === 'input') {
        status = st.answered && st.answered[p.id] ? '<span class="pts good">угадал</span>' : answered ? '<span class="pts">думает</span>' : '';
      } else {
        status = answered ? '<span class="pts">ответил</span>' : '';
      }
      return `<li class="${p.id === st.me ? 'me' : ''}" data-testid="score-${p.id}"><span class="ava">${esc(initials(p.name))}</span><span class="pinfo"><span class="pname">${esc(p.name)}${p.streak >= 2 ? ` <span class="streak" title="серия">×${p.streak}</span>` : ''}</span>${status}</span><span class="score">${p.score}</span></li>`;
    }).join('')}</ol>`;
  }

  function renderPlay(st) {
    const myAns = st.myAnswer;
    const key = ['play', st.round, st.phase, st.kind || 'image', st.frame, JSON.stringify(st.clue || {}), JSON.stringify(st.answered), JSON.stringify(myAns), st.hint || '', st.players.map((p) => p.score + ':' + p.online).join(',')].join('|');
    if (S.renderedKey === key) return;
    const sameRound = S.view === 'play' && S.playRound === st.round && S.playPhase === st.phase;
    S.view = 'play'; S.renderedKey = key; S.playRound = st.round; S.playPhase = st.phase;

    // Only update the side bits in-place when the round & phase didn't change (avoid re-loading image, keep input focus)
    if (sameRound) {
      const b = $('#boardWrap'); if (b) b.innerHTML = scoreboard(st);
      if (st.mode === 'options') paintOptions(st);
      else paintInput(st);
      const h = $('#hint'); if (h) { h.textContent = st.hint || ''; h.classList.toggle('show', !!st.hint); }
      return;
    }

    const rv = st.reveal;
    app.innerHTML = `
      <section class="play">
        <div class="stage">
          <div class="hud">
            <span class="round-no" data-testid="text-round">Раунд <b>${st.round}</b> из ${st.rounds} · ${({ image: "по кадру", plot: "по описанию", cast: "по актёрам", credits: "по подсказкам" })[st.kind || "image"]}</span>
            ${st.phase === 'round'
              ? `<span class="timer-num" id="timerNum" data-testid="text-timer">${st.seconds}</span>`
              : `<span class="muted small">дальше через <b id="nextIn">${REVEAL()}</b></span>`}
          </div>
          <div class="timer"><div class="timer-fill" id="timerFill" style="transform:scaleX(${st.phase === 'round' ? 1 : 0})"></div></div>
          <figure class="frame ${st.phase === 'reveal' ? 'revealed' : ''}">
            ${(st.kind || "image") === "image" ? `<img id="frameImg" src="${esc(frameUrl(st.frame))}" alt="Кадр из фильма — угадайте, из какого" data-testid="img-frame">` : `<div class="clue-copy"><span class="eyebrow">Специальный раунд · без кадров</span>${st.kind === "plot" ? `<h2>Угадайте фильм по описанию сюжета</h2><p class="clue-instruction">Прочитайте описание и ${st.mode === "input" ? "введите название фильма" : "выберите название фильма ниже"}</p><p class="clue-main">${esc(st.clue?.plot || "Какой это фильм?")}</p>` : st.kind === "cast" ? `<h2>Какой фильм объединяет этих актёров?</h2><p class="clue-instruction">Все эти актёры снимались в одном фильме. ${st.mode === "input" ? "Введите его название" : "Найдите его среди вариантов"}</p><p class="clue-cast">${(st.clue?.cast || []).map((name) => `<span>${esc(name)}</span>`).join("")}</p>` : `<h2>Угадайте фильм по подсказкам</h2><p class="clue-instruction">${st.mode === "input" ? "Введите название фильма, используя информацию о режиссёре и жанрах" : "Используйте информацию о режиссёре и жанрах, чтобы выбрать фильм ниже"}</p><div class="clue-facts"><p><b>Режиссёр</b><span>${esc(st.clue?.director || "—")}</span></p><p><b>Жанры</b><span>${esc((st.clue?.genres || []).join(" · "))}</span></p></div>`}</div>`}
            ${(st.kind || "image") === "image" ? '<div class="frame-skel" aria-hidden="true"></div>' : ""}
            <span class="hint ${st.hint ? 'show' : ''}" id="hint" data-testid="text-hint">${esc(st.hint || '')}</span>
            ${rv ? `<figcaption class="answer" data-testid="text-answer"><span class="eyebrow">Это был фильм</span><strong>${esc(rv.ru)}</strong><span>${esc(rv.en !== rv.ru ? rv.en + ' · ' : '')}${rv.year}</span></figcaption>` : ''}
          </figure>
          ${(st.kind || "image") === "image" ? frameCredit(st.frame) : ''}
          <div id="answerZone">${st.mode === 'options' ? optionsHTML(st) : inputHTML(st)}</div>
        </div>
        <aside class="side">
          <h2 class="side-h">Счёт</h2>
          <div id="boardWrap">${scoreboard(st)}</div>
          ${st.me === st.host ? '' : ''}
        </aside>
      </section>`;
    const img = $('#frameImg');
    if (img) {
      const frame = img.closest('.frame');
      const markLoaded = () => frame.classList.add('loaded');
      const markFailed = () => { frame.classList.add('loaded', 'failed'); };
      if (img.complete) { if (img.naturalWidth) markLoaded(); else markFailed(); }
      else { img.addEventListener('load', markLoaded, { once: true }); img.addEventListener('error', markFailed, { once: true }); }
    }
    bindAnswer(st);
    // preload nothing else (frames are secret until the round)
  }
  const REVEAL = () => Math.max(0, Math.ceil((S.state?.reveal?.until || 0) - nowS()));

  function optionsHTML(st) {
    return `<div class="opts" role="group" aria-label="Варианты ответа">${st.options.map((o, i) =>
      `<button class="opt" data-i="${i}" data-testid="button-option-${i}"><span class="opt-k">${'ABCD'[i]}</span><span class="opt-t"><b>${esc(o.title)}</b><small>${esc(o.sub)}</small></span></button>`).join('')}</div>`;
  }
  function paintOptions(st) {
    const my = st.myAnswer;
    const rv = st.reveal;
    app.querySelectorAll('.opt').forEach((b) => {
      const i = Number(b.dataset.i);
      b.disabled = !!my || st.phase !== 'round';
      b.classList.toggle('picked', !!my && my.choice === i);
      if (rv) {
        b.classList.toggle('right', rv.correctIndex === i);
        b.classList.toggle('wrong', !!my && my.choice === i && rv.correctIndex !== i);
        // show which friend picked what
        const who = Object.entries(rv.results).filter(([, r]) => r.choice === i).map(([pid]) => st.players.find((p) => p.id === pid)).filter(Boolean);
        let w = b.querySelector('.who');
        if (!w) { w = document.createElement('span'); w.className = 'who'; b.appendChild(w); }
        w.innerHTML = who.map((p) => `<span class="ava sm" title="${esc(p.name)}">${esc(initials(p.name))}</span>`).join('');
      }
    });
  }
  function inputHTML(st) {
    return `<form class="guess" id="guessForm" autocomplete="off">
        <input id="guessIn" placeholder="Название фильма…" maxlength="80" aria-label="Название фильма" data-testid="input-guess" ${st.phase !== 'round' ? 'disabled' : ''}>
        <button class="btn primary" type="submit" data-testid="button-guess" ${st.phase !== 'round' ? 'disabled' : ''}>Ответить</button>
      </form>
      <div class="tries" id="tries"></div>`;
  }
  function paintInput(st) {
    const my = st.myAnswer;
    const done = st.phase !== 'round' || (my && my.ok);
    const inp = $('#guessIn'); const btn = $('#guessForm button');
    if (inp) { inp.disabled = done; btn.disabled = done; }
    const tries = $('#tries');
    if (!tries) return;
    const list = (my && my.tries) || [];
    tries.innerHTML = list.map((t, i) => {
      const ok = my.ok && i === list.length - 1;
      return `<span class="try ${ok ? 'good' : 'bad'}">${esc(t)}</span>`;
    }).join('') + (my && my.ok && st.phase === 'round' ? `<span class="try-note good">Верно! +${my.pts}. Ждём остальных…</span>` : '');
  }
  function bindAnswer(st) {
    if (st.mode === 'options') {
      app.querySelectorAll('.opt').forEach((b) => b.addEventListener('click', async () => {
        if (S.state.myAnswer || S.state.phase !== 'round') return;
        app.querySelectorAll('.opt').forEach((x) => (x.disabled = true));
        b.classList.add('picked');
        try { apply(await api(`/api/rooms/${S.code}/answer`, { token: S.token, choice: Number(b.dataset.i) })); }
        catch (err) { toast(err.message, 'bad'); }
      }));
      paintOptions(st);
    } else {
      const f = $('#guessForm');
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const inp = $('#guessIn'); const text = inp.value.trim();
        if (!text) return;
        inp.value = '';
        try {
          const ns = await api(`/api/rooms/${S.code}/answer`, { token: S.token, text });
          if (ns.myAnswer && ns.myAnswer.ok) toast('Верно!', 'good'); else if (ns.phase === 'round') { toast('Не то. Ещё попытка', 'bad'); }
          apply(ns);
          const again = $('#guessIn'); if (again && !again.disabled) again.focus();
        } catch (err) { toast(err.message, 'bad'); }
      });
      paintInput(st);
      if (st.phase === 'round') setTimeout(() => { const i = $('#guessIn'); if (i && window.matchMedia('(pointer:fine)').matches) i.focus(); }, 50);
    }
  }

  // ---------- final ----------
  function renderFinal(st) {
    const key = 'final|' + st.players.map((p) => p.score + p.online).join(',') + st.history.length;
    if (S.renderedKey === key) return;
    S.view = 'final'; S.renderedKey = key;
    const sorted = st.players.slice().sort((a, b) => b.score - a.score);
    const top = sorted[0];
    const tie = sorted.length > 1 && sorted[1].score === top.score;
    const isHost = st.me === st.host;
    const meWon = !tie && top.id === st.me;
    const title = sorted.length === 1 ? `Ваш результат — ${top.score}` : tie ? 'Ничья!' : meWon ? 'Вы победили' : `Победа: ${esc(top.name)}`;
    app.innerHTML = `
      <section class="final">
        <div class="final-head">
          <p class="eyebrow">Финальные титры</p>
          <h1 data-testid="text-winner">${title}</h1>
          <ol class="podium">${sorted.map((p, i) => {
            const s = st.stats[p.id] || { correct: 0, best: 0 };
            return `<li class="${i === 0 && !tie ? 'gold' : ''}"><span class="place">${i + 1}</span><span class="ava">${esc(initials(p.name))}</span><span class="pname">${esc(p.name)}<small>угадано ${s.correct} из ${st.rounds} · лучшая серия ${s.best}</small></span><span class="score">${p.score}</span></li>`;
          }).join('')}</ol>
          <div class="final-actions">
            ${isHost ? `<button class="btn primary big" id="again" data-testid="button-rematch">Реванш</button><button class="btn" id="toLobby" data-testid="button-lobby">Изменить настройки</button>` : '<p class="muted">Создатель комнаты может начать реванш</p>'}
            <button class="btn ghost" id="leave" data-testid="button-leave">Выйти</button>
          </div>
        </div>
        <h2 class="recap-h">Все кадры игры</h2>
        <div class="recap">${st.history.map((h, i) => {
          const marks = st.players.map((p) => { const r = h.results[p.id]; return `<span class="ava sm ${r && r.ok ? 'ok' : 'no'}" title="${esc(p.name)}: ${r && r.ok ? '+' + r.pts : 'мимо'}">${esc(initials(p.name))}</span>`; }).join('');
          return `<figure class="recap-item">${h.frame ? `<img src="${esc(frameUrl(h.frame))}" alt="Кадр из фильма «${esc(h.ru)}»" loading="lazy">` : `<div class="recap-special">${({ plot: "По описанию", cast: "По актёрам", credits: "По подсказкам" })[h.kind] || "Спецраунд"}</div>`}${h.frame ? frameCredit(h.frame) : ''}<figcaption><span class="n">${i + 1}</span><span class="t"><b>${esc(h.ru)}</b><small>${h.year}</small></span><span class="marks">${marks}</span></figcaption></figure>`;
        }).join('')}</div>
      </section>`;
    const again = $('#again');
    if (again) again.addEventListener('click', async () => { again.disabled = true; try { apply(await api(`/api/rooms/${S.code}/start`, { token: S.token })); } catch (e) { toast(e.message, 'bad'); again.disabled = false; } });
    const tl = $('#toLobby');
    if (tl) tl.addEventListener('click', async () => { try { apply(await api(`/api/rooms/${S.code}/lobby`, { token: S.token })); } catch (e) { toast(e.message, 'bad'); } });
    $('#leave').addEventListener('click', leave);
  }

  function leave() { S.code = ''; S.token = ''; S.state = null; try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {} renderHome(); }

  document.getElementById('brand').addEventListener('click', () => {
    if (S.code && S.state && S.state.phase !== 'final' && S.state.phase !== 'lobby') {
      showConfirm('Выйти из игры? Вернуться можно, войдя в комнату с тем же именем.', leave);
    } else leave();
  });
  function showConfirm(msg, onYes) {
    const d = document.createElement('div');
    d.className = 'modal';
    d.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true"><p>${esc(msg)}</p><div class="row"><button class="btn" data-no>Остаться</button><button class="btn primary" data-yes>Выйти</button></div></div>`;
    document.body.appendChild(d);
    d.querySelector('[data-no]').onclick = () => d.remove();
    d.querySelector('[data-yes]').onclick = () => { d.remove(); onYes(); };
  }

  // keyboard shortcuts for options: 1-4 / A-D
  document.addEventListener('keydown', (e) => {
    if (S.view !== 'play' || !S.state || S.state.mode !== 'options' || S.state.phase !== 'round') return;
    if (e.target.tagName === 'INPUT') return;
    const map = { 1: 0, 2: 1, 3: 2, 4: 3, a: 0, b: 1, c: 2, d: 3 };
    const k = map[e.key.toLowerCase()];
    if (k !== undefined) { const b = app.querySelector(`.opt[data-i="${k}"]`); if (b && !b.disabled) b.click(); }
  });

  if (API === null) {
    app.innerHTML = '<section class="panel center">Сервер игры недоступен. Попробуйте обновить страницу позже.</section>';
    return;
  }
  let pre = '';
  try { pre = (location.hash || '').replace('#', '').toUpperCase().slice(0, 4); } catch (_) {}
  renderHome(/^[A-Z0-9]{4}$/.test(pre) ? pre : '');
})();
