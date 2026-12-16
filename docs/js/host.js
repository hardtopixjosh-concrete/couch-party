// The TV side: creates a room, shows the room code, keeps every player's state,
// and runs whichever game the VIP (first player to join) picks.
(function () {
  const { esc, uid, roomCode, Games, COLORS, ICONS } = PG;
  const SAVE_KEY = 'pg-host-v1';
  const MAX_PLAYERS = 8;
  const MIN_PLAYERS = 3;

  const stage = document.getElementById('stage');
  const params = new URLSearchParams(location.search);

  // ---- Persistent room state (survives an accidental reload of the TV page) ----
  let S = null;
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (saved && Date.now() - saved.savedAt < 45 * 60 * 1000 && !params.has('new')) S = saved;
  } catch (e) { /* ignore */ }
  if (!S) S = { code: roomCode(), players: [], phase: 'lobby', gameId: Games.list[0].id, game: null, savedAt: Date.now() };
  S.players.forEach((p) => { p.lastSeen = Date.now(); });
  if (!Games.byId[S.gameId]) { S.gameId = Games.list[0].id; S.phase = 'lobby'; S.game = null; }

  const lastSeen = {};

  const host = {
    get players() { return S.players; },
    get code() { return S.code; },
    now: () => Date.now(),
    speed: Math.max(1, +params.get('speed') || 1), // ?speed=10 for quick testing
    update,
    sound: (n) => Sound.play(n),
    endToLobby() { S.phase = 'lobby'; S.game = null; S.players.forEach((p) => (p.score = 0)); update(); },
    playAgain() { startGame(S.gameId); },
    isConnected(p) { return !!p.bot || Date.now() - (lastSeen[p.id] || 0) < 15000; },
  };
  window.Host = host;

  // ---- Network ----
  const joinUrl = (location.origin + location.pathname).replace(/tv\.html$/, '').replace(/\/$/, '') + '/';
  const shortUrl = joinUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  let room = null;
  let netStatus = 'connecting';
  function connect() {
    room = Net.openRoom(S.code, onMessage, (st) => {
      if (st === 'ID_TAKEN') {
        // Someone else is using this code right now: pick a new one.
        room.close(); S.code = roomCode(); S.players = []; S.phase = 'lobby'; S.game = null;
        update(); connect(); return;
      }
      netStatus = st === 'SUBSCRIBED' ? 'ok' : st.toLowerCase();
      if (netStatus === 'ok') broadcast();
      render(true);
    }, { host: true });
  }

  function onMessage(event, m) {
    if (event !== 'p2h' || !m || !m.id) return;
    lastSeen[m.id] = Date.now();
    const p = S.players.find((x) => x.id === m.id);
    if (m.t === 'join') {
      if (p) { p.name = cleanName(m.name) || p.name; update(); return; }
      if (S.phase !== 'lobby') return reject(m.id, 'A game is already going in room ' + S.code + '. Wait for it to finish, then join.');
      if (S.players.length >= MAX_PLAYERS) return reject(m.id, 'Room ' + S.code + ' is full (8 players).');
      let name = cleanName(m.name) || 'Player';
      if (S.players.some((x) => x.name.toUpperCase() === name.toUpperCase())) {
        return reject(m.id, 'Someone in this room is already called ' + name + '. Pick another name.');
      }
      const used = new Set(S.players.map((x) => x.slot));
      let slot = 0; while (used.has(slot)) slot++;
      S.players.push({ id: m.id, name, slot, color: COLORS[slot], icon: ICONS[slot], score: 0 });
      Sound.play('join');
      addBots();
      update();
      return;
    }
    if (!p) { if (m.t === 'ping') reject(m.id, 'gone'); return; }
    if (m.t === 'ping') return;
    if (m.t === 'leave') {
      if (S.phase === 'lobby') { S.players = S.players.filter((x) => x.id !== m.id); update(); }
      return;
    }
    if (m.t === 'lobby') return lobbyCommand(p, m);
    if (m.t === 'act' && S.phase === 'game' && S.game) {
      Games.byId[S.gameId].action(host, S.game, p.id, m.a || {});
      update();
    }
  }

  function cleanName(n) {
    return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 12);
  }
  function reject(id, reason) { room.send('h2p', { t: 'reject', to: id, reason }); }

  function isVip(p) { return S.players[0] && S.players[0].id === p.id; }

  function lobbyCommand(p, m) {
    if (!isVip(p)) return;
    if (m.cmd === 'start' && S.phase === 'lobby') {
      const g = Games.byId[m.game] || Games.byId[S.gameId];
      if (S.players.length < (g.minPlayers || MIN_PLAYERS)) return;
      startGame(g.id);
    } else if (m.cmd === 'select' && S.phase === 'lobby' && Games.byId[m.game]) {
      S.gameId = m.game;
      update();
    } else if (m.cmd === 'again') {
      startGame(S.gameId);
    } else if (m.cmd === 'lobby') {
      host.endToLobby();
    } else if (m.cmd === 'kick' && S.phase === 'lobby') {
      S.players = S.players.filter((x) => x.id !== m.who || x.id === p.id);
      reject(m.who, 'You were removed from the room.');
      update();
    }
  }

  function startGame(gameId) {
    S.gameId = gameId;
    S.players.forEach((p) => (p.score = 0));
    S.phase = 'game';
    S.game = Games.byId[gameId].create(host);
    Sound.play('start');
    update();
  }

  // ---- Practice bots: tv.html?bots=3 adds fake players once the first real player joins ----
  const BOT_NAMES = ['Botty', 'Robo Rita', 'Chad GPT', 'Beep Boop', 'Sir Bolt', 'Gizmo', 'Unit 7'];
  const BOT_TEXT = ['a haunted toaster', 'my ex', 'three raccoons in a coat', 'taxes', 'a strongly worded email', 'crying in the car',
    'pineapple', 'the group chat', 'free samples', 'a goose', 'jazz hands', 'my therapist', 'glitter', 'cold pizza', 'a timeshare',
    'my mom', 'yelling', 'a lawsuit', 'nachos', 'interpretive dance', 'witness protection', 'vibes', 'the DMV', 'a llama'];
  function addBots() {
    const want = Math.min(7, Math.max(0, +params.get('bots') || 0));
    if (!want || S.players.some((p) => p.bot)) return;
    for (let i = 0; i < want && S.players.length < MAX_PLAYERS; i++) {
      const used = new Set(S.players.map((x) => x.slot));
      let slot = 0; while (used.has(slot)) slot++;
      S.players.push({ id: 'bot-' + i + '-' + uid(), bot: true, name: BOT_NAMES[i], slot, color: COLORS[slot], icon: '🤖', score: 0 });
    }
  }
  const botBusy = {};
  function runBots() {
    if (S.phase !== 'game' || !S.game) return;
    const g = Games.byId[S.gameId];
    S.players.filter((p) => p.bot).forEach((b) => {
      if (botBusy[b.id]) return;
      let a = g.botAct ? g.botAct(host, S.game, b.id) : null;
      const v = g.botAct ? null : g.playerView(host, S.game, b.id);
      if (!a && !v) return;
      const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
      if (!v) { /* botAct decided */ } else if (v.s === 'write') a = { t: v.act || (S.gameId === 'fakeout' ? 'fake' : 'write'), text: rand(BOT_TEXT) + (Math.random() < 0.3 ? ' ' + Math.floor(Math.random() * 99) : '') };
      else if (v.s === 'choose') { const ok = v.choices.filter((c) => !c.off); if (ok.length) a = { t: v.act, v: rand(ok).v }; }
      else if (v.s === 'vote') { const ok = v.options.filter((o) => !o.mine); if (ok.length) a = { t: 'vote', i: rand(ok).i }; }
      if (!a) return;
      botBusy[b.id] = true;
      setTimeout(() => {
        botBusy[b.id] = false;
        if (S.phase === 'game' && S.game) { g.action(host, S.game, b.id, a); update(); }
      }, (2000 + Math.random() * 5000) / host.speed);
    });
  }
  setInterval(runBots, 700);

  // ---- State fan-out ----
  let pending = false;
  function update() {
    if (pending) return;
    pending = true;
    setTimeout(() => {
      pending = false;
      S.savedAt = Date.now();
      try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ }
      render();
      broadcast();
    }, 30);
  }

  function broadcast() {
    if (!room) return;
    const g = Games.byId[S.gameId];
    const views = {};
    S.players.forEach((p) => {
      views[p.id] = S.phase === 'game' && S.game ? g.playerView(host, S.game, p.id) : null;
    });
    room.send('h2p', {
      t: 'state',
      now: Date.now(),
      code: S.code,
      phase: S.phase,
      gameId: S.gameId,
      games: Games.list.map((x) => ({ id: x.id, title: x.title, tagline: x.tagline, min: x.minPlayers || MIN_PLAYERS })),
      players: S.players.map((p) => ({ id: p.id, name: p.name, color: p.color, icon: p.icon, score: p.score })),
      vip: S.players[0] ? S.players[0].id : null,
      views,
    });
  }

  // ---- Rendering ----
  let lastHtml = '';
  function render(force) {
    let html;
    if (S.phase === 'game' && S.game) {
      html = Games.byId[S.gameId].renderTV(host, S.game);
    } else {
      html = lobbyHtml();
    }
    html += statusHtml();
    if (force || html !== lastHtml) {
      stage.innerHTML = html;
      lastHtml = html;
      const qr = stage.querySelector('#qr');
      if (qr) drawQr(qr, joinUrl + '?code=' + S.code);
      tickTimers();
    }
  }

  function statusHtml() {
    if (netStatus === 'ok') return '';
    return '<div class="net-warn">' + (netStatus === 'connecting' ? 'Connecting…' : 'Connection problem (' + esc(netStatus) + '). Check the internet. Retrying…') + '</div>';
  }

  function playerChip(p, extra) {
    const off = !host.isConnected(p);
    return '<div class="chip pop' + (off ? ' off' : '') + '" style="--c:' + p.color + '"><span class="chip-icon">' + p.icon + '</span><span class="chip-name">' + esc(p.name) + '</span>' + (extra || '') + '</div>';
  }
  host.playerChip = playerChip;

  function lobbyHtml() {
    const g = Games.byId[S.gameId];
    const n = S.players.length;
    const min = g.minPlayers || MIN_PLAYERS;
    const slots = [];
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const p = S.players[i];
      slots.push(p ? playerChip(p, i === 0 ? '<span class="vip">VIP</span>' : '') : '<div class="chip empty">waiting…</div>');
    }
    let hint;
    if (n === 0) hint = 'Grab your phone and join. The first person in is the VIP and starts the game.';
    else if (n < min) hint = 'Need at least ' + min + ' players. ' + (min - n) + ' more to go!';
    else hint = '<b>' + esc(S.players[0].name) + '</b> (VIP), press <b>Start</b> on your phone when everyone is in.';
    return `
      <div class="lobby">
        <div class="lobby-left">
          <div class="logo">Couch<span>Party</span></div>
          <div class="join-steps">
            <div class="step"><span class="num">1</span> On your phone, go to</div>
            <div class="url">${esc(shortUrl)}</div>
            <div class="step"><span class="num">2</span> Enter the room code</div>
            <div class="code">${esc(S.code)}</div>
          </div>
          <div class="qr-wrap"><div id="qr"></div><div class="qr-cap">or scan to join</div></div>
        </div>
        <div class="lobby-right">
          <div class="game-card">
            <div class="game-title">${esc(g.title)}</div>
            <div class="game-tag">${esc(g.tagline)}</div>
            ${Games.list.length > 1 ? '<div class="game-count">' + Games.list.length + ' games · the VIP picks on their phone</div>' : ''}
          </div>
          <div class="players-head">Players ${n}/${MAX_PLAYERS}</div>
          <div class="player-grid">${slots.join('')}</div>
          <div class="hint">${hint}</div>
        </div>
      </div>`;
  }

  function drawQr(el, text) {
    try {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch (e) { el.textContent = ''; }
  }

  // Countdown labels: any element with data-deadline="<ms timestamp>".
  function tickTimers() {
    stage.querySelectorAll('[data-deadline]').forEach((el) => {
      const left = Math.max(0, Math.ceil((+el.dataset.deadline - Date.now()) / 1000));
      el.textContent = left;
      el.classList.toggle('urgent', left <= 10);
    });
  }

  // Fit the fixed 1920x1080 stage to whatever screen the TV reports.
  function fit() {
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    stage.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  // ---- Main loop ----
  let lastConn = '';
  setInterval(() => {
    tickTimers();
    if (S.phase === 'game' && S.game) Games.byId[S.gameId].tick(host, S.game, Date.now());
    // Drop players who left the lobby (closed the page) after 60s of silence.
    if (S.phase === 'lobby') {
      const before = S.players.length;
      S.players = S.players.filter((p) => p.bot || Date.now() - (lastSeen[p.id] || 0) < 60000);
      if (S.players.length !== before) update();
    }
    const conn = S.players.map((p) => (host.isConnected(p) ? 1 : 0)).join('');
    if (conn !== lastConn) { lastConn = conn; render(); }
  }, 250);
  setInterval(broadcast, 2500);

  S.players.forEach((p) => (lastSeen[p.id] = Date.now()));
  connect();
  render(true);

  // Pressing OK/Enter on the TV remote unlocks sound in browsers that need a tap first.
  document.addEventListener('keydown', () => Sound.unlock());
  document.addEventListener('click', () => Sound.unlock());
})();
