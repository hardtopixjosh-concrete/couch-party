// CAMEL RACES (Josh's design). Six camels, four 30-second races, 100 starting chips.
// Bet secretly, see who backed whom, then one chance to double down before the leader
// crosses the cutoff halfway through the final lap. Winning tickets pay 2x the stake.
(function () {
  const { esc, shuffle } = PG;
  const RACES = 4;
  const START_CHIPS = 100;
  const MIN_BET = 10;
  const RACE_SECONDS = 30;     // winner crosses the line at about this time
  const LAPS = 2;
  const CUTOFF = 1.5;          // in laps: halfway around the final lap
  const CAMELS = [
    { n: 1, name: 'Sir Spits-a-Lot', color: '#ff4d5e', ink: '#fff' },
    { n: 2, name: 'Sandwich', color: '#3d8bff', ink: '#fff' },
    { n: 3, name: 'Rent’s Due', color: '#33c26b', ink: '#fff' },
    { n: 4, name: 'Drama Queen', color: '#a35cff', ink: '#fff' },
    { n: 5, name: 'Dune Buggy', color: '#ff9330', ink: '#1b0f3b' },
    { n: 6, name: 'Wrong Way Gary', color: '#ffd93d', ink: '#1b0f3b' },
  ];
  const T = { meet: 7000, bet: 45000, reveal: 4500, countdown: 3000, after: 2500, photo: 7500, result: 9000 };

  // ---------------- Race simulation ----------------
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const isTurn = (s) => (s > 0.14 && s < 0.36) || (s > 0.64 && s < 0.86);

  // Returns { dt, frames: [[progress x6] per step], finish: [simTime x6], scale }
  function simulate(seed) {
    const r = rng(seed);
    const dt = 0.05;
    const v0 = LAPS / RACE_SECONDS;
    const cs = CAMELS.map(() => ({
      base: 0.92 + r() * 0.16,
      burst: 0.75 + r() * 0.55, burstLen: 1 + r() * 3,
      turn: 0.9 + r() * 0.18,
      surgeAt: 4 + r() * 22, surgeLen: 2 + r() * 4, surgePow: 1.08 + r() * 0.3,
      tireAt: 10 + r() * 20, tire: 0.9 + r() * 0.1,
      wobP: r() * 6.28, wobF: 0.15 + r() * 0.35,
      fallAt: -1, fallLen: 0,
    }));
    // Falls are uncommon: about 1 race in 3 has one, rarely two.
    const falls = r() < 0.33 ? (r() < 0.2 ? 2 : 1) : 0;
    shuffle([0, 1, 2, 3, 4, 5]).slice(0, falls).forEach((i) => { cs[i].fallAt = 3 + r() * 22; cs[i].fallLen = 1.2 + r() * 1.8; });
    // Sometimes one camel just has it today, or sits last then rockets.
    if (r() < 0.25) cs[Math.floor(r() * 6)].base += 0.06;
    if (r() < 0.25) { const c = cs[Math.floor(r() * 6)]; c.base -= 0.05; c.surgeAt = 15 + r() * 6; c.surgeLen = 6 + r() * 3; c.surgePow = 1.35; }

    const pos = cs.map(() => 0);
    const finish = cs.map(() => null);
    const frames = [];
    let t = 0;
    while (t < 70 && finish.some((f) => f == null)) {
      frames.push(pos.slice());
      cs.forEach((c, i) => {
        if (finish[i] != null) return;
        let v = v0 * c.base;
        if (t < c.burstLen) v *= c.burst;
        if (isTurn(pos[i] % 1)) v *= c.turn;
        if (t >= c.surgeAt && t < c.surgeAt + c.surgeLen) v *= c.surgePow;
        if (t > c.tireAt) v *= c.tire;
        v *= 1 + 0.07 * Math.sin(c.wobP + t * c.wobF * 6.283);
        if (c.fallAt >= 0 && t >= c.fallAt) {
          if (t < c.fallAt + c.fallLen) v = 0;
          else if (t < c.fallAt + c.fallLen + 2) v *= 0.75;
        }
        const nxt = pos[i] + v * dt;
        if (nxt >= LAPS) { finish[i] = t + (LAPS - pos[i]) / Math.max(v, 1e-6); pos[i] = LAPS; }
        else pos[i] = nxt;
      });
      t += dt;
    }
    frames.push(pos.slice());
    const tw = Math.min(...finish.map((f) => (f == null ? 999 : f)));
    const fallTimes = cs.map((c) => (c.fallAt >= 0 ? c.fallAt : null));
    return { dt, frames, finish, scale: RACE_SECONDS / tw, falls: fallTimes };
  }
  // Progress of every camel at real elapsed ms since the gun.
  function at(sim, ms) {
    const st = (ms / 1000) / sim.scale;
    const f = st / sim.dt;
    const i = Math.max(0, Math.min(sim.frames.length - 1, Math.floor(f)));
    const j = Math.min(sim.frames.length - 1, i + 1);
    const k = Math.min(1, Math.max(0, f - i));
    return sim.frames[i].map((p, c) => p + (sim.frames[j][c] - p) * k);
  }
  const realMs = (sim, simT) => simT * sim.scale * 1000;

  // ---------------- Chips and rules ----------------
  const racesLeftAfter = (gs) => RACES - 1 - gs.race;
  function maxBet(host, gs, pid) {
    const p = K.player(host, pid);
    const chips = p ? p.score : 0;
    return gs.race === RACES - 1 ? chips : Math.max(0, chips - MIN_BET * racesLeftAfter(gs));
  }
  function canDouble(host, gs, pid) {
    const b = gs.bets[pid];
    const p = K.player(host, pid);
    if (!b || b.dd || !p || !gs.ddOpen) return false;
    const reserve = gs.race === RACES - 1 ? 0 : MIN_BET * racesLeftAfter(gs);
    return p.score - b.amt * 2 >= reserve;
  }
  const stake = (b) => (b ? b.amt * (b.dd ? 2 : 1) : 0);

  // ---------------- Game flow ----------------
  function create(host) {
    host.players.forEach((p) => (p.score = START_CHIPS));
    const gs = { race: 0, hist: {}, results: [] };
    host.players.forEach((p) => (gs.hist[p.id] = []));
    K.phase(host, gs, 'meet', T.meet);
    gs.bets = {}; gs.toasts = [];
    host.sound('start');
    return gs;
  }
  function toBet(host, gs) {
    gs.bets = {}; gs.toasts = []; gs.ddOpen = false; gs.winner = null; gs.sim = null; gs.photo = false;
    K.phase(host, gs, 'bet', T.bet); host.sound('phase');
  }
  function startRace(host, gs) {
    gs.seed = Math.floor(Math.random() * 2 ** 31);
    gs.sim = simulate(gs.seed);
    const order = gs.sim.finish.map((f, i) => [f, i]).sort((a, b) => a[0] - b[0]);
    gs.winner = order[0][1];
    gs.winMs = realMs(gs.sim, order[0][0]);
    gs.photo = (order[1][0] - order[0][0]) * gs.sim.scale < 0.25;
    gs.gunAt = host.now();
    gs.ddOpen = true;
    K.phase(host, gs, 'race', null);
    host.sound('start');
  }
  function settle(host, gs) {
    const net = {};
    host.players.forEach((p) => {
      const b = gs.bets[p.id];
      let n = 0;
      if (b) n = b.camel === gs.winner ? stake(b) : -stake(b);
      p.score += n;
      net[p.id] = b ? n : null;
      (gs.hist[p.id] = gs.hist[p.id] || [])[gs.race] = b ? n : 0;
    });
    gs.net = net;
    gs.results[gs.race] = gs.winner;
  }

  function tick(host, gs, now) {
    if (gs.phase === 'meet' && K.late(gs, now)) { toBet(host, gs); host.update(); }
    else if (gs.phase === 'bet' && (K.late(gs, now) || K.allIn(host, gs.bets))) { K.phase(host, gs, 'reveal', T.reveal); host.sound('fooled'); host.update(); }
    else if (gs.phase === 'reveal' && K.late(gs, now)) { K.phase(host, gs, 'countdown', T.countdown); host.update(); }
    else if (gs.phase === 'countdown' && K.late(gs, now)) { startRace(host, gs); host.update(); }
    else if (gs.phase === 'race') {
      const ms = (now - gs.gunAt) * host.speed;
      if (gs.ddOpen && Math.max(...at(gs.sim, ms)) >= CUTOFF) { gs.ddOpen = false; host.sound('phase'); host.update(); }
      if (ms >= gs.winMs + T.after) {
        settle(host, gs);
        if (gs.photo) K.phase(host, gs, 'photo', T.photo); else { K.phase(host, gs, 'result', T.result); host.sound('truth'); }
        host.update();
      }
    } else if (gs.phase === 'photo' && K.late(gs, now)) { K.phase(host, gs, 'result', T.result); host.sound('truth'); host.update(); }
    else if (gs.phase === 'result' && K.late(gs, now)) {
      if (gs.race < RACES - 1) { gs.race++; toBet(host, gs); } else { K.phase(host, gs, 'final', null); host.sound('win'); }
      host.update();
    }
    // Drop old double-down toasts.
    if (gs.toasts && gs.toasts.length && now - gs.toasts[0].at > 5000) { gs.toasts.shift(); }
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'bet' && a.t === 'bet' && !gs.bets[pid]) {
      const camel = +a.camel - 1;
      const amt = Math.floor(+a.amt);
      if (!(camel >= 0 && camel < 6) || !(amt >= MIN_BET) || amt > maxBet(host, gs, pid)) return;
      gs.bets[pid] = { camel, amt, dd: false };
      host.sound('submit');
    } else if (gs.phase === 'race' && a.t === 'dd' && canDouble(host, gs, pid)) {
      gs.bets[pid].dd = true;
      const p = K.player(host, pid);
      gs.toasts.push({ at: host.now(), text: (p ? p.name : 'Someone') + ' doubled down on ' + CAMELS[gs.bets[pid].camel].name + '!', color: CAMELS[gs.bets[pid].camel].color });
      host.sound('fooled');
    }
  }

  function botAct(host, gs, pid) {
    if (gs.phase === 'bet' && !gs.bets[pid]) {
      const max = maxBet(host, gs, pid);
      const amt = Math.min(max, MIN_BET * (1 + Math.floor(Math.random() * 3)));
      return { t: 'bet', camel: 1 + Math.floor(Math.random() * 6), amt: Math.max(MIN_BET, amt) };
    }
    if (gs.phase === 'race' && canDouble(host, gs, pid) && Math.random() < 0.025) return { t: 'dd' };
    return null;
  }

  // ---------------- TV ----------------
  let cur = null; // the game state the race canvas draws from
  const camelTag = (c, big) => `<span class="cm-tag${big ? ' big' : ''}" style="background:${c.color};color:${c.ink}">${c.n}</span>`;

  function bettors(host, gs, i) {
    return host.players.filter((p) => gs.bets[p.id] && gs.bets[p.id].camel === i)
      .map((p) => `<div class="cm-bettor" style="--c:${p.color}">${p.icon} ${esc(p.name)} · ${stake(gs.bets[p.id])}</div>`).join('') || '<div class="cm-bettor none">—</div>';
  }
  function lineup(host, gs, showBets) {
    return '<div class="cm-lineup">' + CAMELS.map((c, i) => `
      <div class="cm-card pop" style="--cc:${c.color};animation-delay:${i * 0.08}s">
        <div class="cm-emoji">🐪</div>${camelTag(c, true)}
        <div class="cm-name">${esc(c.name)}</div>
        ${gs.results.length ? '<div class="cm-wins">' + gs.results.filter((w) => w === i).length + ' win' + (gs.results.filter((w) => w === i).length === 1 ? '' : 's') + '</div>' : ''}
        ${showBets ? '<div class="cm-bets">' + bettors(host, gs, i) + '</div>' : ''}
      </div>`).join('') + '</div>';
  }
  const chipsRow = (host) => '<div class="chips">' + host.players.map((p) => host.playerChip(p, '<span class="coins">🪙' + p.score + '</span>')).join('') + '</div>';

  function renderTV(host, gs) {
    cur = gs;
    const head = K.head('CAMEL RACES', gs.phase === 'final' ? 'Final results' : 'Race ' + (gs.race + 1) + ' of ' + RACES, '#ffb547');
    if (gs.phase === 'meet') return K.screen('camels', head + '<div class="title">Meet the camels</div>' + lineup(host, gs, false) + K.instr('Everyone starts with <b>🪙' + START_CHIPS + '</b>. Four races. Most chips wins.'));
    if (gs.phase === 'bet') {
      const n = Object.keys(gs.bets).length;
      return K.screen('camels', head + K.timer(gs) + '<div class="title">Place your secret bets</div>' + lineup(host, gs, false) +
        '<div class="cm-ready">' + n + ' of ' + host.players.length + ' bets placed</div>' + chipsRow(host));
    }
    if (gs.phase === 'reveal') return K.screen('camels', head + '<div class="title">Who bet on whom</div>' + lineup(host, gs, true));
    if (gs.phase === 'countdown') {
      return K.screen('camels', head + lineup(host, gs, true) + '<div class="cm-count"><span data-deadline="' + gs.deadline + '"></span></div>');
    }
    if (gs.phase === 'race' || gs.phase === 'photo') {
      return K.screen('camels race', head + `<div class="cm-race">
        <canvas id="cm-track" width="1380" height="880"></canvas>
        <div class="cm-side"><div class="cm-side-h">Running order</div><div id="cm-order"></div><div id="cm-toasts"></div></div>
      </div>`);
    }
    if (gs.phase === 'result') {
      const c = CAMELS[gs.winner];
      const backers = host.players.filter((p) => gs.bets[p.id] && gs.bets[p.id].camel === gs.winner);
      const rows = host.players.slice().sort((a, b) => (gs.net[b.id] || 0) - (gs.net[a.id] || 0)).map((p) => {
        const b = gs.bets[p.id];
        const n = gs.net[p.id];
        return `<tr><td>${host.playerChip(p)}</td><td>${b ? camelTag(CAMELS[b.camel]) + ' ' + esc(CAMELS[b.camel].name) + (b.dd ? ' <b>×2</b>' : '') : '<i>no bet</i>'}</td>
          <td>${b ? stake(b) : '—'}</td><td class="${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${n == null ? '—' : (n > 0 ? '+' : '') + n}</td><td>🪙${p.score}</td></tr>`;
      }).join('');
      return K.screen('camels', head + `<div class="cm-winner pop" style="--cc:${c.color}"><span class="cm-emoji">🐪</span>${camelTag(c, true)} ${esc(c.name).toUpperCase()} WINS!</div>
        <div class="intro-sub cm-sub">${backers.length ? 'Backed by ' + backers.map((p) => esc(p.name)).join(', ') : 'Absolutely nobody bet on ' + esc(c.name) + '.'}</div>
        <table class="cm-table"><tr><th>Player</th><th>Bet</th><th>Wagered</th><th>Result</th><th>Chips</th></tr>${rows}</table>`);
    }
    // Final table
    const sorted = host.players.slice().sort((a, b) => b.score - a.score);
    const rows = sorted.map((p, i) => `<tr><td>${i + 1}</td><td>${host.playerChip(p)}</td>` +
      [0, 1, 2, 3].map((r) => { const n = (gs.hist[p.id] || [])[r]; return `<td class="${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${n == null ? '—' : (n > 0 ? '+' : '') + n}</td>`; }).join('') +
      `<td><b>🪙${p.score}</b></td></tr>`).join('');
    const winners = '<tr><td></td><td><i>Winner</i></td>' + [0, 1, 2, 3].map((r) => '<td>' + (gs.results[r] != null ? camelTag(CAMELS[gs.results[r]]) : '') + '</td>').join('') + '<td></td></tr>';
    return K.screen('camels final', head + `<div class="winner pop"><div class="crown">👑</div>${esc(sorted[0].name)} wins with 🪙${sorted[0].score}!</div>
      <table class="cm-table final"><tr><th>Place</th><th>Player</th><th>Race 1</th><th>Race 2</th><th>Race 3</th><th>Race 4</th><th>Final chips</th></tr>${rows}${winners}</table>` +
      K.instr(esc(host.players[0].name) + ' (VIP): play again on your phone.'));
  }

  // ---- Race canvas (TV only), drawn every animation frame ----
  const W = 1380, H = 880, CX = 690, CY = 440, HALF = 280, R_IN = 170, LANE = 32;
  function trackPoint(s, lane) {
    // s in [0,1): starts at the middle of the bottom straight, running right.
    const r = R_IN + (lane + 0.5) * LANE;
    const L = HALF * 2, P = 2 * L + 2 * Math.PI * (R_IN + 3 * LANE);
    let d = (((s % 1) + 1) % 1) * P;
    const arc = Math.PI * (R_IN + 3 * LANE);
    if (d < HALF) return [CX + d, CY + r, 0];
    d -= HALF;
    if (d < arc) { const a = Math.PI / 2 - (d / arc) * Math.PI; return [CX + HALF + Math.cos(a) * r, CY + Math.sin(a) * r, 1]; }
    d -= arc;
    if (d < L) return [CX + HALF - d, CY - r, 2];
    d -= L;
    if (d < arc) { const a = -Math.PI / 2 - (d / arc) * Math.PI; return [CX - HALF + Math.cos(a) * r, CY + Math.sin(a) * r, 3]; }
    d -= arc;
    return [CX - HALF + d, CY + r, 0];
  }
  function drawTrack(ctx) {
    ctx.clearRect(0, 0, W, H);
    const outer = R_IN + 6 * LANE;
    ctx.fillStyle = '#c9925a';
    roundStadium(ctx, outer + 14); ctx.fill();
    ctx.fillStyle = '#4a8f3c';
    roundStadium(ctx, R_IN - 8); ctx.fill();
    ctx.strokeStyle = '#ffffff44'; ctx.lineWidth = 2;
    for (let l = 1; l < 6; l++) { roundStadium(ctx, R_IN + l * LANE); ctx.stroke(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
    roundStadium(ctx, R_IN); ctx.stroke(); roundStadium(ctx, outer); ctx.stroke();
    // Finish line (checkered) at bottom middle
    for (let l = 0; l < 6 * 2; l++) for (let k = 0; k < 2; k++) {
      ctx.fillStyle = (l + k) % 2 ? '#111' : '#fff';
      ctx.fillRect(CX - 8 + k * 8, CY + R_IN + l * (LANE / 2), 8, LANE / 2);
    }
    // Double-down cutoff at the top middle
    ctx.strokeStyle = '#ff3b3b'; ctx.lineWidth = 6; ctx.setLineDash([12, 8]);
    ctx.beginPath(); ctx.moveTo(CX, CY - R_IN + 4); ctx.lineTo(CX, CY - outer - 4); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#ff3b3b'; ctx.font = 'bold 26px Fredoka, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('DOUBLE-DOWN CUTOFF', CX, CY - outer - 24);
    ctx.fillStyle = '#fff'; ctx.fillText('FINISH', CX, CY + outer + 44);
  }
  function roundStadium(ctx, r) {
    ctx.beginPath();
    ctx.moveTo(CX - HALF, CY - r); ctx.lineTo(CX + HALF, CY - r);
    ctx.arc(CX + HALF, CY, r, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(CX - HALF, CY + r);
    ctx.arc(CX - HALF, CY, r, Math.PI / 2, Math.PI * 1.5);
    ctx.closePath();
  }
  function frame() {
    requestAnimationFrame(frame);
    const gs = cur;
    const cv = document.getElementById('cm-track');
    if (!gs || !cv || !gs.sim || !window.Host) return;
    const host = window.Host;
    let ms; let label = '';
    if (gs.phase === 'race') ms = (host.now() - gs.gunAt) * host.speed;
    else if (gs.phase === 'photo') {
      // Slow-motion replay of the last 2 seconds before the winning nose, then freeze.
      const into = (host.now() - gs.phaseAt) * host.speed;
      ms = Math.min(gs.winMs, gs.winMs - 2000 + into / 3);
      label = ms >= gs.winMs ? 'PHOTO FINISH!' : 'PHOTO FINISH · REPLAY';
    } else return;
    const ctx = cv.getContext('2d');
    drawTrack(ctx);
    const prog = at(gs.sim, ms);
    const simT = (ms / 1000) / gs.sim.scale;
    // Draw back-to-front so the leader is on top.
    const idx = [0, 1, 2, 3, 4, 5].sort((a, b) => prog[a] - prog[b]);
    idx.forEach((i) => {
      const c = CAMELS[i];
      const [x, y, seg] = trackPoint(prog[i], i);
      const fallen = gs.sim.falls[i] != null && simT >= gs.sim.falls[i] && simT < gs.sim.falls[i] + 2 && prog[i] < LAPS;
      ctx.save(); ctx.translate(x, y);
      ctx.font = '58px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.save();
      if (seg === 0 || seg === 1) ctx.scale(-1, 1); // face the running direction
      if (fallen) ctx.rotate(Math.PI / 2);
      ctx.fillText('🐪', 0, -10); ctx.restore();
      ctx.beginPath(); ctx.arc(0, 20, 17, 0, Math.PI * 2); ctx.fillStyle = c.color; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = c.ink; ctx.font = 'bold 22px Fredoka, sans-serif'; ctx.fillText(String(c.n), 0, 21);
      if (fallen) { ctx.fillStyle = '#fff'; ctx.font = 'bold 22px Fredoka, sans-serif'; ctx.fillText('OOF!', 0, -44); }
      ctx.restore();
    });
    // Center info
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    const lead = Math.max(...prog);
    ctx.font = 'bold 40px Fredoka, sans-serif';
    ctx.fillText(label || (lead >= LAPS ? 'FINISHED!' : 'LAP ' + Math.min(LAPS, Math.floor(lead) + 1) + ' OF ' + LAPS), CX, CY - 10);
    ctx.font = '28px Fredoka, sans-serif';
    ctx.fillStyle = gs.ddOpen ? '#ffe14d' : '#ff8a8a';
    if (!label) ctx.fillText(gs.ddOpen ? 'Double down is OPEN' : 'Betting closed', CX, CY + 36);
    // Running order and toasts
    const ord = [0, 1, 2, 3, 4, 5].sort((a, b) => prog[b] - prog[a]);
    const oEl = document.getElementById('cm-order');
    if (oEl) {
      const html = ord.map((i, k) => `<div class="cm-row" style="--cc:${CAMELS[i].color}"><b>${k + 1}</b>${camelTag(CAMELS[i])}<span>${esc(CAMELS[i].name)}</span></div>`).join('');
      if (oEl._h !== html) { oEl.innerHTML = html; oEl._h = html; }
    }
    const tEl = document.getElementById('cm-toasts');
    if (tEl) {
      const html = (gs.toasts || []).map((t) => `<div class="cm-toast pop" style="--cc:${t.color}">${esc(t.text).toUpperCase()}</div>`).join('');
      if (tEl._h !== html) { tEl.innerHTML = html; tEl._h = html; }
    }
  }
  if (document.body.classList.contains('tv')) requestAnimationFrame(frame);

  // ---------------- Phone ----------------
  function playerView(host, gs, pid) {
    const p = K.player(host, pid);
    const chips = p ? p.score : 0;
    if (gs.phase === 'meet') return K.wait('Meet the camels on the TV. Pick a favorite. 🐪');
    if (gs.phase === 'bet') {
      const b = gs.bets[pid];
      if (b) return { s: 'wait', emoji: '🔒', msg: b.amt + ' chips on ' + CAMELS[b.camel].name + '. Win and get ' + b.amt * 2 + ' back.', sub: 'Waiting for the others…' };
      const reserve = gs.race === RACES - 1 ? 0 : MIN_BET * racesLeftAfter(gs);
      return { s: 'bet', chips, max: maxBet(host, gs, pid), reserve, race: gs.race + 1, last: gs.race === RACES - 1, deadline: gs.deadline };
    }
    if (gs.phase === 'reveal' || gs.phase === 'countdown') return K.wait('Bets are in! Watch the TV. 3… 2… 1…');
    if (gs.phase === 'race') {
      const b = gs.bets[pid];
      if (!b) return K.wait('No bet this race. Just enjoy the chaos.');
      return { s: 'race', camel: b.camel + 1, amt: b.amt, dd: b.dd, open: gs.ddOpen, can: canDouble(host, gs, pid) };
    }
    if (gs.phase === 'photo') return K.wait('PHOTO FINISH! 📸');
    if (gs.phase === 'result') {
      const n = gs.net[pid];
      return { s: 'wait', emoji: n > 0 ? '🤑' : n < 0 ? '😭' : '🐪', msg: CAMELS[gs.winner].name + ' wins!', sub: (n == null ? 'You sat this one out.' : (n > 0 ? 'You won +' + n : 'You lost ' + -n) + ' chips.') + ' You have 🪙' + chips + '.' };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  function renderPhone(v, ctx) {
    const e = ctx.esc;
    if (v.s === 'bet') {
      const opts = CAMELS.map((c) => `<label class="cm-pick" style="--cc:${c.color};--ink:${c.ink}"><input type="radio" name="camel" value="${c.n}" onchange="PGCamel.preview(this.form)"><span><b>${c.n}</b> ${e(c.name)}</span></label>`).join('');
      return `<div class="p-timer"><span data-deadline="${v.deadline}"></span>s</div>
        <div class="p-sub">Race ${v.race} of ${RACES} · You have 🪙${v.chips}</div>
        <form data-json="bet" class="cm-form" oninput="PGCamel.preview(this)">
          <div class="cm-picks">${opts}</div>
          <div class="cm-amt"><button type="button" onclick="PGCamel.step(this.form,-10)">−10</button>
            <input type="number" name="amt" id="cm-amt" min="${MIN_BET}" max="${v.max}" step="5" value="${Math.min(MIN_BET, v.max)}" inputmode="numeric">
            <button type="button" onclick="PGCamel.step(this.form,10)">+10</button></div>
          <div class="cm-max">Max bet ${v.max}${v.last ? ' (all in allowed on the last race)' : ' · keeps 🪙' + v.reserve + ' for the next races'}</div>
          <div class="cm-preview" data-chips="${v.chips}" data-reserve="${v.reserve}" data-max="${v.max}">Pick a camel.</div>
          <button class="big-btn" type="submit" disabled>Lock in</button>
        </form>`;
    }
    if (v.s === 'race') {
      const c = CAMELS[v.camel - 1];
      const head = `<div class="cm-mine" style="--cc:${c.color};--ink:${c.ink}"><b>${c.n}</b> ${e(c.name)}<small>🪙${v.amt * (v.dd ? 2 : 1)} riding</small></div>`;
      if (v.dd) return head + '<div class="center-msg">🔥 Doubled down! 🔥<div class="sub">Win and get ' + v.amt * 4 + ' back.</div></div>';
      if (!v.open) return head + '<button class="big-btn cm-dd" disabled>Betting closed</button>';
      if (!v.can) return head + '<button class="big-btn cm-dd" disabled>Not enough chips to double down</button>';
      return head + `<button class="big-btn cm-dd" data-act='${JSON.stringify({ t: 'dd' })}'>Double Down · Add ${v.amt} Chips</button>`;
    }
    return K.renderPhone(v, ctx);
  }

  // Phone helpers for the bet form (live confirmation text).
  window.PGCamel = {
    step(form, d) { const i = form.querySelector('[name=amt]'); i.value = Math.max(+i.min, Math.min(+i.max, (+i.value || 0) + d)); PGCamel.preview(form); },
    preview(form) {
      const pv = form.querySelector('.cm-preview');
      const pick = form.querySelector('[name=camel]:checked');
      const amtEl = form.querySelector('[name=amt]');
      const amt = Math.floor(+amtEl.value || 0);
      const max = +pv.dataset.max, chips = +pv.dataset.chips, reserve = +pv.dataset.reserve;
      const btn = form.querySelector('button[type=submit]');
      let ok = !!pick && amt >= MIN_BET && amt <= max;
      if (!pick) pv.textContent = 'Pick a camel.';
      else if (amt < MIN_BET) pv.textContent = 'Minimum bet is ' + MIN_BET + '.';
      else if (amt > max) pv.textContent = 'Max bet is ' + max + '.';
      else {
        const name = CAMELS[+pick.value - 1].name;
        const ddOk = chips - amt * 2 >= reserve;
        pv.innerHTML = '<b>' + amt + ' chips on ' + esc(name) + '.</b> Win and get ' + amt * 2 + ' back.<br><small>' + (ddOk ? '✅ Leaves enough to double down (+' + amt + ').' : '⚠️ Not enough left to double down.') + '</small>';
      }
      btn.disabled = !ok;
    },
  };

  PG.registerGame({
    id: 'camels', title: 'Camel Races', tagline: 'Bet on six ridiculous camels. Double down before the cutoff.',
    minPlayers: 2, scoreUnit: 'chips', create, action, tick, renderTV, playerView, renderPhone, botAct,
  });
})();
