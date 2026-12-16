// The phone side: join a room with its code, then show whatever the TV says to show.
(function () {
  const { esc, uid, Games } = PG;
  const app = document.getElementById('app');
  const params = new URLSearchParams(location.search);

  // ?as=<name> gives a separate identity per tab, for testing several phones in one browser.
  const K = params.get('as') || '';
  let myId = localStorage.getItem('pg-pid' + K);
  if (!myId) { myId = uid(); localStorage.setItem('pg-pid' + K, myId); }
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('pg-join' + K) || '{}'); } catch (e) { /* ignore */ }

  let room = null;
  let code = null;
  let state = null;
  let offset = 0; // host clock minus our clock
  let lastMsgAt = 0;
  let joinTimer = null;
  let pingTimer = null;
  let errorMsg = '';
  let screen = 'form';

  // ---------- Join form ----------
  function showForm(msg) {
    screen = 'form';
    leaveRoom();
    const c = (params.get('code') || saved.code || '').toUpperCase();
    setHtml(`
      <div class="join">
        <div class="logo small">Couch<span>Party</span></div>
        <form id="joinForm" autocomplete="off">
          <label>Room code</label>
          <input id="code" data-keep maxlength="4" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="ABCD" value="${esc(c)}">
          <label>Your name</label>
          <input id="name" data-keep maxlength="12" autocomplete="off" placeholder="Name" value="${esc(saved.name || '')}">
          <button type="submit" class="big-btn">Join</button>
        </form>
        ${msg ? '<div class="error">' + esc(msg) + '</div>' : ''}
        <div class="small-print">The room code is on the TV.</div>
      </div>`, true);
    const codeEl = document.getElementById('code');
    codeEl.addEventListener('input', () => {
      codeEl.value = codeEl.value.toUpperCase().replace(/[^A-Z]/g, '');
    });
    document.getElementById('joinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const cc = codeEl.value.trim().toUpperCase();
      const nn = document.getElementById('name').value.trim();
      if (cc.length !== 4) return showForm('Room codes are 4 letters.');
      if (!nn) return showForm('Type a name first.');
      join(cc, nn);
    });
  }

  function join(c, name) {
    saved = { code: c, name };
    localStorage.setItem('pg-join' + K, JSON.stringify(saved));
    code = c;
    state = null;
    screen = 'joining';
    setHtml('<div class="center-msg"><div class="spinner"></div>Joining room ' + esc(c) + '…</div>', true);
    room = Net.openRoom(c, onMessage, (st) => {
      if (st === 'NOT_FOUND' && !state && screen === 'joining') showForm("Couldn't find room " + c + '. Check the code on the TV.');
    });
    room.send('p2h', { t: 'join', id: myId, name });
    clearTimeout(joinTimer);
    joinTimer = setTimeout(() => {
      if (!state) showForm("Couldn't find room " + c + '. Check the code on the TV.');
    }, 8000);
    // Re-send join a couple of times in case the first message went out before the channel was ready.
    setTimeout(() => { if (!state && room) room.send('p2h', { t: 'join', id: myId, name }); }, 1500);
    setTimeout(() => { if (!state && room) room.send('p2h', { t: 'join', id: myId, name }); }, 4000);
    clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (room) room.send('p2h', { t: 'ping', id: myId });
      if (state && Date.now() - lastMsgAt > 9000) document.body.classList.add('lost');
    }, 3000);
  }

  function leaveRoom() {
    clearInterval(pingTimer); clearTimeout(joinTimer);
    if (room) { room.close(); room = null; }
    state = null;
  }

  function onMessage(event, m) {
    if (event !== 'h2p' || !m) return;
    if (m.t === 'reject') {
      if (m.to !== myId) return;
      if (state && m.reason === 'gone') {
        // The TV restarted and forgot us: just join again.
        room.send('p2h', { t: 'join', id: myId, name: saved.name });
        return;
      }
      return showForm(m.reason === 'gone' ? 'That room has closed.' : m.reason);
    }
    if (m.t !== 'state') return;
    lastMsgAt = Date.now();
    document.body.classList.remove('lost');
    offset = m.now - Date.now();
    const me = m.players.find((p) => p.id === myId);
    if (!me) {
      if (state) { room.send('p2h', { t: 'join', id: myId, name: saved.name }); }
      return; // waiting for the host to add us
    }
    state = m;
    screen = 'room';
    clearTimeout(joinTimer);
    render();
  }

  // ---------- Room screens ----------
  function render() {
    const me = state.players.find((p) => p.id === myId);
    const isVip = state.vip === myId;
    let body;
    if (state.phase === 'lobby') body = lobbyHtml(me, isVip);
    else {
      const g = Games.byId[state.gameId];
      const view = state.views[myId];
      body = view ? g.renderPhone(view, { me, isVip, players: state.players, esc }) : waitHtml('Hang tight…');
    }
    setHtml(`
      <div class="topbar" style="--c:${me.color}">
        <span class="me">${me.icon} ${esc(me.name)}${isVip ? ' <span class="vip">VIP</span>' : ''}</span>
        <span class="room">${esc(state.code)} · ${me.score} ${state.phase === 'game' && Games.byId[state.gameId] && Games.byId[state.gameId].scoreUnit ? Games.byId[state.gameId].scoreUnit : 'pts'}</span>
      </div>
      <div class="lost-banner">Reconnecting to the TV…</div>
      <div class="screen">${body}</div>`);
  }

  function waitHtml(t) { return '<div class="center-msg"><div class="big-emoji">📺</div>' + t + '</div>'; }

  let selectedGame = null;
  function lobbyHtml(me, isVip) {
    const n = state.players.length;
    const list = state.players.map((p) => `<li style="--c:${p.color}">${p.icon} ${esc(p.name)}</li>`).join('');
    if (!isVip) {
      const vip = state.players.find((p) => p.id === state.vip);
      return `<div class="center-msg"><div class="big-emoji">🎉</div>You're in!<div class="sub">Waiting for ${esc(vip ? vip.name : 'the VIP')} to start the game.</div></div><ul class="plist">${list}</ul>`;
    }
    selectedGame = selectedGame || state.gameId;
    const g = state.games.find((x) => x.id === selectedGame) || state.games[0];
    const picker = state.games.length > 1
      ? '<div class="game-pick">' + state.games.map((x) => `<button class="pick ${x.id === g.id ? 'on' : ''}" data-pick="${x.id}"><b>${esc(x.title)}</b><span>${esc(x.tagline)}</span></button>`).join('') + '</div>'
      : `<div class="game-one"><b>${esc(g.title)}</b><span>${esc(g.tagline)}</span></div>`;
    const ready = n >= g.min;
    return `
      <div class="vip-box">
        <div class="sub">You're the VIP. Start when everyone has joined.</div>
        ${picker}
        <button class="big-btn" data-lobby="start" ${ready ? '' : 'disabled'}>${ready ? 'Everybody\'s in, start!' : 'Need ' + (g.min - n) + ' more player' + (g.min - n === 1 ? '' : 's')}</button>
      </div>
      <ul class="plist">${list}</ul>`;
  }

  // ---------- Rendering helpers ----------
  let lastHtml = '';
  function setHtml(html, force) {
    if (!force && html === lastHtml) { tickTimers(); return; }
    // Keep whatever the player was typing.
    const keep = {};
    let focusId = null;
    app.querySelectorAll('[data-keep]').forEach((el) => { keep[el.id] = el.value; });
    if (document.activeElement && document.activeElement.id) focusId = document.activeElement.id;
    app.innerHTML = html;
    lastHtml = html;
    if (!force) {
      Object.keys(keep).forEach((id) => { const el = document.getElementById(id); if (el && keep[id]) el.value = keep[id]; });
      if (focusId) { const el = document.getElementById(focusId); if (el) el.focus(); }
    }
    tickTimers();
  }

  function tickTimers() {
    app.querySelectorAll('[data-deadline]').forEach((el) => {
      const left = Math.max(0, Math.ceil((+el.dataset.deadline - (Date.now() + offset)) / 1000));
      el.textContent = left;
      el.classList.toggle('urgent', left <= 10);
    });
  }
  setInterval(tickTimers, 250);

  // ---------- Input: declarative buttons and forms ----------
  function send(a) {
    if (room) room.send('p2h', { t: 'act', id: myId, a });
    if (navigator.vibrate) navigator.vibrate(20);
  }
  app.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { selectedGame = pick.dataset.pick; room.send('p2h', { t: 'lobby', id: myId, cmd: 'select', game: selectedGame }); render(); return; }
    const lob = e.target.closest('[data-lobby]');
    if (lob && !lob.disabled) {
      room.send('p2h', { t: 'lobby', id: myId, cmd: lob.dataset.lobby, game: selectedGame });
      lob.disabled = true;
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act && !act.disabled) {
      send(JSON.parse(act.dataset.act));
      act.classList.add('sent');
      app.querySelectorAll('[data-act]').forEach((b) => (b.disabled = true));
    }
  });
  app.addEventListener('submit', (e) => {
    const jf = e.target.closest('form[data-json]');
    if (jf) {
      e.preventDefault();
      const a = { t: jf.dataset.json };
      new FormData(jf).forEach((val, key) => { a[key] = val; });
      send(a);
      const btn = jf.querySelector('button[type=submit]');
      if (btn) { btn.disabled = true; btn.textContent = 'Locking in…'; }
      return;
    }
    const f = e.target.closest('form[data-submit]');
    if (!f) return;
    e.preventDefault();
    const input = f.querySelector('input, textarea');
    const text = (input.value || '').trim();
    if (!text) return;
    send({ t: f.dataset.submit, text });
    input.value = '';
    input.blur();
    const btn = f.querySelector('button');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
  });

  // Leave = forget the room on this phone.
  window.addEventListener('pagehide', () => { /* keep session so a reload rejoins */ });

  // Auto-rejoin after a reload if we were in a room in the last hour.
  if (saved.code && saved.name && saved.at && Date.now() - saved.at < 3600 * 1000 && !params.get('code')) {
    join(saved.code, saved.name);
  } else if (params.get('code') && saved.name && saved.code === params.get('code').toUpperCase() && saved.at && Date.now() - saved.at < 3600 * 1000) {
    join(saved.code, saved.name);
  } else {
    showForm();
  }
  setInterval(() => {
    if (state) { saved.at = Date.now(); localStorage.setItem('pg-join' + K, JSON.stringify(saved)); }
  }, 5000);
})();
