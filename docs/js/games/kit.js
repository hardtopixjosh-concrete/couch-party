// Shared building blocks for games: phases, timers, TV layouts, scoreboards,
// and a generic phone renderer driven by small "view" objects.
//
// Phone views a game can return from playerView():
//   { s: 'wait', msg, sub }                              -> message screen
//   { s: 'write', prompt, deadline, id, ph, err, errN, act } -> text box, sends { t: act, text }
//   { s: 'choose', prompt, deadline, act, choices: [{ v, label, note, off }], grid } -> buttons, send { t: act, v }
//   { s: 'final', rank, n }                              -> end screen with VIP buttons
(function () {
  const { esc, shuffle } = PG;

  const K = {
    phase(host, gs, name, ms) { gs.phase = name; gs.deadline = ms ? host.now() + ms / (host.speed || 1) : null; gs.phaseAt = host.now(); },
    late(gs, now) { return !!gs.deadline && now >= gs.deadline; },
    allIn(host, obj, ids) {
      ids = ids || host.players.map((p) => p.id);
      return ids.every((id) => obj[id] != null || !host.isConnected(host.players.find((p) => p.id === id) || {}));
    },
    player(host, id) { return host.players.find((p) => p.id === id); },
    others(host, id) { return host.players.filter((p) => p.id !== id); },

    // Pick n items from a list, avoiding ones used in recent games on this TV.
    pick(list, n, key) {
      const k = 'pg-used-' + key;
      let used = [];
      try { used = JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { /* ignore */ }
      let fresh = list.map((_, i) => i).filter((i) => !used.includes(i));
      if (fresh.length < n) { used = []; fresh = list.map((_, i) => i); }
      const picks = shuffle(fresh).slice(0, n);
      localStorage.setItem(k, JSON.stringify(used.concat(picks)));
      return picks.map((i) => list[i]);
    },
    fill(text, name) { return String(text).replace(/\{name\}/g, name); },

    // ---------- TV pieces ----------
    head(title, label, color) {
      return '<div class="fo-head"><span class="fo-logo" style="color:' + (color || '#ff5d73') + '">' + esc(title) + '</span><span class="fo-round">' + esc(label || '') + '</span></div>';
    },
    timer(gs) { return gs.deadline ? '<div class="timer" data-deadline="' + gs.deadline + '"></div>' : ''; },
    big(text, cls) { return '<div class="question ' + (cls || '') + '">' + esc(text).split('____').join('<span class="blank">______</span>') + '</div>'; },
    instr(html) { return '<div class="instr">' + html + '</div>'; },
    chips(host, ids, mark) {
      const ps = (ids || host.players.map((p) => p.id)).map((id) => K.player(host, id)).filter(Boolean);
      return '<div class="chips">' + ps.map((p) => host.playerChip(p, mark ? mark(p) : '')).join('') + '</div>';
    },
    done(ok) { return ok ? '<span class="done">✓</span>' : ''; },
    screen(cls, inner) { return '<div class="fo ' + (cls || '') + '">' + inner + '</div>'; },
    cards(items, cls) {
      return '<div class="opts n' + items.length + ' ' + (cls || '') + '">' + items.map((t, i) => '<div class="opt pop" style="animation-delay:' + (i * 0.1) + 's">' + t + '</div>').join('') + '</div>';
    },

    applyGains(host, gs) {
      host.players.forEach((p) => (p.score += (gs.gains && gs.gains[p.id]) || 0));
    },
    gain(gs, id, n) { gs.gains = gs.gains || {}; gs.gains[id] = (gs.gains[id] || 0) + n; },

    board(host, gs, showGains, scoreLabel) {
      const sorted = host.players.slice().sort((a, b) => b.score - a.score);
      const top = Math.max(1, ...sorted.map((p) => p.score));
      return '<div class="board">' + sorted.map((p, i) => `
        <div class="srow pop" style="animation-delay:${i * 0.08}s">
          <span class="rank">${i + 1}</span>${host.playerChip(p)}
          <div class="bar"><div class="fill" style="width:${Math.max(3, (Math.max(0, p.score) / top) * 100)}%;background:${p.color}"></div></div>
          <span class="score">${scoreLabel ? scoreLabel(p) : p.score}</span>
          <span class="gain">${showGains && gs.gains && gs.gains[p.id] ? (gs.gains[p.id] > 0 ? '+' : '') + gs.gains[p.id] : ''}</span>
        </div>`).join('') + '</div>';
    },
    scoresTV(host, gs, title, label) {
      return K.screen('scores', K.head(title, label) + K.timer(gs) + '<div class="title">Scores</div>' + K.board(host, gs, true));
    },
    finalTV(host, gs, title, label) {
      const sorted = host.players.slice().sort((a, b) => b.score - a.score);
      const w = sorted[0];
      const tied = sorted.filter((p) => p.score === w.score).length > 1;
      return K.screen('final', K.head(title, label) +
        `<div class="winner pop"><div class="crown">👑</div>${tied ? "It's a tie!" : esc(w.name) + ' wins!'}</div>` +
        K.board(host, gs, false, label === 'lives' ? (p) => p.score : null) +
        K.instr(esc(host.players[0].name) + ' (VIP): play again or pick another game on your phone.'));
    },
    finalView(host, pid) {
      const sorted = host.players.slice().sort((a, b) => b.score - a.score);
      return { s: 'final', rank: sorted.findIndex((p) => p.id === pid) + 1, n: sorted.length };
    },

    // Standard ending of a round: show scores, then next round or the final screen.
    toScores(host, gs, ms) { K.applyGains(host, gs); K.phase(host, gs, 'scores', ms || 7000); },
    scoresTick(host, gs, now, rounds, nextRound) {
      if (gs.phase !== 'scores' || !K.late(gs, now)) return false;
      if (gs.round < rounds - 1) { gs.round++; gs.gains = {}; nextRound(); }
      else { K.phase(host, gs, 'final', null); host.sound('win'); }
      host.update();
      return true;
    },

    // ---------- Phone ----------
    wait(msg, sub) { return { s: 'wait', msg, sub }; },
    renderPhone(v, ctx) {
      const e = ctx.esc;
      const timer = v.deadline ? `<div class="p-timer"><span data-deadline="${v.deadline}"></span>s</div>` : '';
      const prompt = v.prompt ? '<div class="p-question">' + e(v.prompt).split('____').join('<span class="blank">_____</span>') + '</div>' : '';
      if (v.s === 'write') {
        return `${timer}${prompt}
          <form data-submit="${v.act || 'write'}" class="p-form">
            <input id="w-${e(v.id || 'x')}" data-keep maxlength="${v.max || 80}" autocomplete="off" placeholder="${e(v.ph || 'Type here…')}" enterkeyhint="send">
            <button class="big-btn" type="submit">${e(v.btn || 'Submit')}</button>
          </form>
          ${v.err ? '<div class="error" data-n="' + (v.errN || 0) + '">' + e(v.err) + '</div>' : ''}`;
      }
      if (v.s === 'choose') {
        return `${timer}${prompt}<div class="p-opts ${v.grid ? 'grid' : ''}">` + v.choices.map((c) => c.off
          ? `<button class="p-opt mine" disabled>${e(c.label)}${c.note ? '<small>' + e(c.note) + '</small>' : ''}</button>`
          : `<button class="p-opt" data-act='${JSON.stringify({ t: v.act, v: c.v }).replace(/'/g, '&#39;')}'>${e(c.label)}${c.note ? '<small>' + e(c.note) + '</small>' : ''}</button>`).join('') + '</div>';
      }
      if (v.s === 'final') {
        const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎈';
        return `<div class="center-msg"><div class="big-emoji">${medal}</div>You finished #${v.rank} of ${v.n}</div>
          ${ctx.isVip ? '<div class="vip-box"><button class="big-btn" data-lobby="again">Play again</button><button class="big-btn alt" data-lobby="lobby">Pick another game</button></div>' : '<div class="sub center">Waiting for the VIP to pick what\'s next.</div>'}`;
      }
      return `<div class="center-msg"><div class="big-emoji">${v.emoji || '📺'}</div>${e(v.msg || 'Look at the TV!')}${v.sub ? '<div class="sub">' + e(v.sub) + '</div>' : ''}</div>`;
    },
    // Validate and store a written answer. Returns true when accepted.
    takeText(gs, store, pid, a, max) {
      if (store[pid] != null) return false;
      const text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, max || 80);
      if (!text) return false;
      store[pid] = text;
      return true;
    },
  };
  window.K = K;
})();
