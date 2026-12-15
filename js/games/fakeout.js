// FAKE OUT: everyone writes a fake answer to a strange-but-true fact,
// then everyone tries to pick the real answer out of the lineup.
//   +500 for each player your fake fools
//   +1000 for finding the truth
// The last question is the Final Fake, worth double.
(function () {
  const { esc, norm, shuffle } = PG;
  const QUESTIONS = window.FAKEOUT_QUESTIONS;
  const USED_KEY = 'pg-fakeout-used';
  const ROUNDS = 5;
  const T = { intro: 5000, write: 75000, vote: 35000, step: 5200, scores: 8000 };
  const FOOL_PTS = 500, TRUTH_PTS = 1000;

  function pickQuestions() {
    let used = [];
    try { used = JSON.parse(localStorage.getItem(USED_KEY) || '[]'); } catch (e) { /* ignore */ }
    let fresh = QUESTIONS.map((_, i) => i).filter((i) => !used.includes(i));
    if (fresh.length < ROUNDS) { used = []; fresh = QUESTIONS.map((_, i) => i); }
    const picks = shuffle(fresh).slice(0, ROUNDS);
    localStorage.setItem(USED_KEY, JSON.stringify(used.concat(picks)));
    return picks;
  }

  function mult(gs) { return gs.round === ROUNDS - 1 ? 2 : 1; }
  function Q(gs) { return QUESTIONS[gs.qs[gs.round]]; }
  function truthForms(q) { return [q.a].concat(q.alt || []).map(norm); }

  function create(host) {
    const gs = { qs: pickQuestions(), round: 0 };
    toIntro(host, gs);
    return gs;
  }

  function setPhase(host, gs, phase, ms) {
    gs.phase = phase;
    gs.deadline = ms ? host.now() + ms : null;
  }

  function toIntro(host, gs) {
    gs.fakes = {}; gs.errors = {}; gs.votes = {}; gs.options = []; gs.gains = {};
    setPhase(host, gs, 'intro', T.intro);
    host.sound('phase');
  }

  function toWrite(host, gs) { setPhase(host, gs, 'write', T.write); host.sound('phase'); }

  function toVote(host, gs) {
    const q = Q(gs);
    const opts = [{ text: q.a, kind: 'truth', by: [] }];
    const seen = new Set(truthForms(q));
    host.players.forEach((p) => {
      let text = gs.fakes[p.id];
      if (!text) return;
      const n = norm(text);
      const same = opts.find((o) => o.kind === 'fake' && norm(o.text) === n);
      if (same) { same.by.push(p.id); return; }
      seen.add(n);
      opts.push({ text, kind: 'fake', by: [p.id] });
    });
    // Fill up with the house's own fakes so there is always a decent lineup.
    const want = Math.max(5, Math.min(host.players.length + 1, 9));
    shuffle(q.d).forEach((d) => {
      if (opts.length < want && !seen.has(norm(d))) { seen.add(norm(d)); opts.push({ text: d, kind: 'house', by: [] }); }
    });
    gs.options = shuffle(opts).map((o) => Object.assign(o, { text: o.text.toUpperCase() }));
    gs.votes = {};
    setPhase(host, gs, 'vote', T.vote);
  }

  function toReveal(host, gs) {
    const gains = {};
    host.players.forEach((p) => (gains[p.id] = 0));
    const m = mult(gs);
    gs.options.forEach((o, i) => {
      const voters = Object.keys(gs.votes).filter((pid) => gs.votes[pid] === i);
      o.voters = voters;
      if (o.kind === 'truth') voters.forEach((v) => (gains[v] += TRUTH_PTS * m));
      if (o.kind === 'fake') o.by.forEach((a) => (gains[a] += FOOL_PTS * m * voters.length));
    });
    gs.gains = gains;
    // Reveal fakes that fooled someone (least popular first), then the truth.
    const order = gs.options.map((o, i) => i).filter((i) => gs.options[i].kind !== 'truth' && gs.options[i].voters.length);
    order.sort((a, b) => gs.options[a].voters.length - gs.options[b].voters.length);
    order.push(gs.options.findIndex((o) => o.kind === 'truth'));
    gs.steps = order;
    gs.step = 0;
    setPhase(host, gs, 'reveal', T.step);
    revealSound(host, gs);
  }

  function revealSound(host, gs) {
    const o = gs.options[gs.steps[gs.step]];
    setTimeout(() => host.sound(o.kind === 'truth' ? (o.voters.length ? 'truth' : 'nobody') : 'fooled'), 2200);
  }

  function toScores(host, gs) {
    host.players.forEach((p) => (p.score += gs.gains[p.id] || 0));
    setPhase(host, gs, 'scores', T.scores);
  }

  function tick(host, gs, now) {
    const allIn = (obj) => host.players.every((p) => obj[p.id] != null || !host.isConnected(p));
    const late = gs.deadline && now >= gs.deadline;
    if (gs.phase === 'intro' && late) { toWrite(host, gs); host.update(); }
    else if (gs.phase === 'write' && (late || allIn(gs.fakes))) { toVote(host, gs); host.update(); }
    else if (gs.phase === 'vote' && (late || allIn(gs.votes))) { toReveal(host, gs); host.update(); }
    else if (gs.phase === 'reveal' && late) {
      if (gs.step < gs.steps.length - 1) { gs.step++; gs.deadline = now + T.step; revealSound(host, gs); }
      else toScores(host, gs);
      host.update();
    } else if (gs.phase === 'scores' && late) {
      if (gs.round < ROUNDS - 1) { gs.round++; toIntro(host, gs); }
      else { setPhase(host, gs, 'final', null); host.sound('win'); }
      host.update();
    }
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'write' && a.t === 'fake' && gs.fakes[pid] == null) {
      const text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 45);
      if (!text) return;
      const n = norm(text);
      const err = (msg) => { const e = gs.errors[pid] || { n: 0 }; gs.errors[pid] = { msg, n: e.n + 1 }; };
      if (!n) return err('Use some letters or numbers.');
      if (truthForms(Q(gs)).some((t) => t === n || (t.length > 3 && n === t))) return err("That's actually the real answer! Write a FAKE one.");
      if (Object.values(gs.fakes).some((f) => norm(f) === n)) return err('Great minds! Someone already wrote that. Try another.');
      gs.fakes[pid] = text;
      delete gs.errors[pid];
      host.sound('submit');
    } else if (gs.phase === 'vote' && a.t === 'vote' && gs.votes[pid] == null) {
      const i = +a.i;
      const o = gs.options[i];
      if (!o || o.by.includes(pid)) return;
      gs.votes[pid] = i;
      host.sound('submit');
    }
  }

  // ---------------- TV ----------------
  function qHtml(q, small) {
    const parts = esc(q.q).split('____');
    return '<div class="question' + (small ? ' small' : '') + '">' + parts.join('<span class="blank">______</span>') + '</div>';
  }
  function timer(gs) { return gs.deadline ? '<div class="timer" data-deadline="' + gs.deadline + '"></div>' : ''; }
  function byName(host, id) { return host.players.find((p) => p.id === id); }

  function renderTV(host, gs) {
    const q = Q(gs);
    const roundLabel = gs.round === ROUNDS - 1 ? 'FINAL FAKE' : 'Round ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = '<div class="fo-head"><span class="fo-logo">FAKE OUT</span><span class="fo-round">' + roundLabel + '</span></div>';

    if (gs.phase === 'intro') {
      const first = gs.round === 0;
      return `<div class="fo intro">${head}
        <div class="intro-big pop">${gs.round === ROUNDS - 1 ? 'The Final Fake' : 'Round ' + (gs.round + 1)}</div>
        ${gs.round === ROUNDS - 1 ? '<div class="intro-sub">Everything is worth <b>double</b>!</div>' : ''}
        ${first ? `<div class="howto">
            <div><span>1</span>A weird but <b>true</b> fact appears with a blank.</div>
            <div><span>2</span>Write a <b>fake</b> answer on your phone that sounds real.</div>
            <div><span>3</span>Find the truth among the fakes. <b>+${TRUTH_PTS}</b></div>
            <div><span>4</span>Earn <b>+${FOOL_PTS}</b> for every player your fake fools.</div>
          </div>` : ''}
      </div>`;
    }

    if (gs.phase === 'write') {
      const chips = host.players.map((p) => host.playerChip(p, gs.fakes[p.id] != null ? '<span class="done">✓</span>' : '<span class="dots">✎</span>')).join('');
      return `<div class="fo write">${head}${timer(gs)}
        ${qHtml(q)}
        <div class="instr">Write a <b>fake</b> answer on your phone. Make it believable!</div>
        <div class="chips">${chips}</div></div>`;
    }

    if (gs.phase === 'vote') {
      const opts = gs.options.map((o, i) => `<div class="opt pop" style="animation-delay:${i * 0.12}s">${esc(o.text)}</div>`).join('');
      const chips = host.players.map((p) => host.playerChip(p, gs.votes[p.id] != null ? '<span class="done">✓</span>' : '')).join('');
      return `<div class="fo vote">${head}${timer(gs)}
        ${qHtml(q, true)}
        <div class="instr">Which one is the <b>truth</b>? Vote on your phone.</div>
        <div class="opts n${gs.options.length}">${opts}</div>
        <div class="chips">${chips}</div></div>`;
    }

    if (gs.phase === 'reveal') {
      const o = gs.options[gs.steps[gs.step]];
      const m = mult(gs);
      const voters = o.voters.map((id) => byName(host, id)).filter(Boolean).map((p) => host.playerChip(p)).join('');
      let verdict;
      if (o.kind === 'truth') {
        verdict = `<div class="verdict truth">✔ THE TRUTH!</div>
          <div class="pts">${o.voters.length ? 'Each finder gets +' + TRUTH_PTS * m : 'Nobody found it!'}</div>`;
      } else if (o.kind === 'house') {
        verdict = '<div class="verdict fake">✘ A FAKE by the game itself</div><div class="pts">No points, just shame.</div>';
      } else {
        const authors = o.by.map((id) => byName(host, id)).filter(Boolean);
        verdict = `<div class="verdict fake">✘ FAKE! Written by</div>
          <div class="authors">${authors.map((p) => host.playerChip(p)).join('')}</div>
          <div class="pts">+${FOOL_PTS * m * o.voters.length} for fooling ${o.voters.length} player${o.voters.length === 1 ? '' : 's'}</div>`;
      }
      return `<div class="fo reveal">${head}
        ${qHtml(q, true)}
        <div class="reveal-card pop">${esc(o.text)}</div>
        <div class="who">${o.voters.length ? '<div class="who-label">Picked by</div><div class="chips">' + voters + '</div>' : '<div class="who-label">Nobody picked this one</div>'}</div>
        <div class="verdict-wrap">${verdict}</div>
      </div>`;
    }

    if (gs.phase === 'scores' || gs.phase === 'final') {
      const sorted = host.players.slice().sort((a, b) => b.score - a.score);
      const top = Math.max(1, sorted[0] ? sorted[0].score : 1);
      const rows = sorted.map((p, i) => `
        <div class="srow pop" style="animation-delay:${i * 0.1}s">
          <span class="rank">${i + 1}</span>${host.playerChip(p)}
          <div class="bar"><div class="fill" style="width:${Math.max(3, (p.score / top) * 100)}%;background:${p.color}"></div></div>
          <span class="score">${p.score}</span>
          ${gs.phase === 'scores' && gs.gains[p.id] ? '<span class="gain">+' + gs.gains[p.id] + '</span>' : '<span class="gain"></span>'}
        </div>`).join('');
      if (gs.phase === 'scores') {
        return `<div class="fo scores">${head}${timer(gs)}<div class="title">Scores</div><div class="board">${rows}</div></div>`;
      }
      const w = sorted[0];
      const tied = sorted.filter((p) => p.score === w.score);
      return `<div class="fo final">${head}
        <div class="winner pop"><div class="crown">👑</div>${tied.length > 1 ? 'It\'s a tie!' : esc(w.name) + ' wins!'}</div>
        <div class="board">${rows}</div>
        <div class="instr">${esc(host.players[0].name)} (VIP): play again or go back to the lobby on your phone.</div>
      </div>`;
    }
    return '';
  }

  // ---------------- Phone ----------------
  function playerView(host, gs, pid) {
    const q = Q(gs);
    if (gs.phase === 'write') {
      if (gs.fakes[pid] != null) return { s: 'wait', msg: 'Nice fake! Waiting for everyone else…', mine: gs.fakes[pid] };
      const e = gs.errors[pid];
      return { s: 'write', q: q.q, deadline: gs.deadline, err: e ? e.msg : '', errN: e ? e.n : 0, r: gs.round };
    }
    if (gs.phase === 'vote') {
      if (gs.votes[pid] != null) return { s: 'wait', msg: 'Vote locked in. Eyes on the TV!' };
      return {
        s: 'vote', q: q.q, deadline: gs.deadline, r: gs.round,
        options: gs.options.map((o, i) => ({ i, text: o.text, mine: o.by.includes(pid) })),
      };
    }
    if (gs.phase === 'reveal') return { s: 'wait', msg: 'Watch the TV to see who got fooled! 👀' };
    if (gs.phase === 'scores') {
      const g = gs.gains[pid] || 0;
      return { s: 'wait', msg: g ? 'You earned +' + g + ' this round!' : 'No points this round. Get them next time!' };
    }
    if (gs.phase === 'final') {
      const sorted = host.players.slice().sort((a, b) => b.score - a.score);
      const rank = sorted.findIndex((p) => p.id === pid) + 1;
      return { s: 'final', rank, n: sorted.length };
    }
    return { s: 'wait', msg: 'Look at the TV!' };
  }

  function renderPhone(v, ctx) {
    const { esc } = ctx;
    const qh = (t) => '<div class="p-question">' + esc(t).split('____').join('<span class="blank">_____</span>') + '</div>';
    if (v.s === 'write') {
      return `<div class="p-timer"><span data-deadline="${v.deadline}"></span>s</div>
        ${qh(v.q)}
        <form data-submit="fake" class="p-form">
          <input id="fake-${v.r}" data-keep maxlength="45" autocomplete="off" placeholder="Type a believable fake…" enterkeyhint="send">
          <button class="big-btn" type="submit">Submit fake</button>
        </form>
        ${v.err ? '<div class="error" data-n="' + v.errN + '">' + esc(v.err) + '</div>' : ''}`;
    }
    if (v.s === 'vote') {
      return `<div class="p-timer"><span data-deadline="${v.deadline}"></span>s</div>
        <div class="p-sub">Which one is the truth?</div>
        <div class="p-opts">${v.options.map((o) => o.mine
          ? `<button class="p-opt mine" disabled>${esc(o.text)}<small>your fake</small></button>`
          : `<button class="p-opt" data-act='${JSON.stringify({ t: 'vote', i: o.i })}'>${esc(o.text)}</button>`).join('')}</div>`;
    }
    if (v.s === 'final') {
      const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎈';
      return `<div class="center-msg"><div class="big-emoji">${medal}</div>You finished #${v.rank} of ${v.n}</div>
        ${ctx.isVip ? '<div class="vip-box"><button class="big-btn" data-lobby="again">Play again</button><button class="big-btn alt" data-lobby="lobby">Back to lobby</button></div>' : '<div class="sub center">Waiting for the VIP to pick what\'s next.</div>'}`;
    }
    return '<div class="center-msg"><div class="big-emoji">📺</div>' + esc(v.msg || 'Look at the TV!') + (v.mine ? '<div class="sub">Your fake: <b>' + esc(v.mine.toUpperCase()) + '</b></div>' : '') + '</div>';
  }

  PG.registerGame({
    id: 'fakeout',
    title: 'Fake Out',
    tagline: 'Bluff your friends with fake answers to weird true facts.',
    minPlayers: 3,
    maxPlayers: 8,
    create, action, tick, renderTV, playerView, renderPhone,
  });
})();
