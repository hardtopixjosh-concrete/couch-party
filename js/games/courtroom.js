// COURTROOM: a player is accused of a ridiculous crime. One player writes the defense,
// another writes the prosecution. Everyone else is the jury. Lawyers earn +500 per juror
// who votes their way.
(function () {
  const { esc, shuffle } = PG;
  const CRIMES = [
    'stealing the last slice of pizza and blaming the dog',
    'liking their own Instagram post from a second account',
    'faking a phone call to avoid a coworker in the parking lot',
    'replying "k" to a three-paragraph text',
    'wearing the same underwear two days in a row (allegedly)',
    'getting kicked out of a trampoline park as an adult',
    'telling a waiter "you too" and then moving to another state to avoid them',
    'microwaving fish in the office kitchen. Twice.',
    'secretly unfollowing everyone in this room',
    'crying during a car commercial and lying about it',
    'singing in the shower loud enough for the neighbors to file a complaint',
    'eating a stranger\'s fries at a restaurant because "they left"',
    'falling asleep during their own birthday party',
    'starting a fight in the comment section of a cooking video',
    'putting an empty milk carton back in the fridge',
    'texting "we need to talk" and then not replying for six hours',
    'pretending to know a song at karaoke and mumbling the whole thing',
    'using a friend\'s streaming account for three years without asking',
    'taking a work call from the toilet',
    'spoiling the ending of a show "by accident" on purpose',
  ];

  function create(host) {
    const order = shuffle(host.players.map((p) => p.id));
    const n = Math.min(host.players.length, 5);
    const cases = [];
    for (let i = 0; i < n; i++) cases.push({ d: order[i % order.length], a: order[(i + 1) % order.length], p: order[(i + 2) % order.length] });
    const gs = { cases, crimes: K.pick(CRIMES, n, 'court'), round: 0 };
    start(host, gs);
    return gs;
  }
  const rounds = (gs) => gs.cases.length;
  const C = (gs) => gs.cases[gs.round];
  function jury(host, gs) { const c = C(gs); return host.players.filter((p) => p.id !== c.a && p.id !== c.p).map((p) => p.id); }
  function start(host, gs) { gs.args = {}; gs.votes = {}; gs.gains = {}; K.phase(host, gs, 'write', 60000); host.sound('phase'); }

  function tick(host, gs, now) {
    const c = C(gs);
    if (gs.phase === 'write' && (K.late(gs, now) || (gs.args.a != null && gs.args.p != null))) { K.phase(host, gs, 'vote', 30000); host.sound('phase'); host.update(); }
    else if (gs.phase === 'vote' && (K.late(gs, now) || K.allIn(host, gs.votes, jury(host, gs)))) {
      const g = Object.values(gs.votes).filter((v) => v === 'guilty').length;
      const ng = Object.values(gs.votes).filter((v) => v === 'innocent').length;
      gs.result = g > ng ? 'guilty' : ng > g ? 'innocent' : 'hung';
      K.gain(gs, c.p, g * 500); K.gain(gs, c.a, ng * 500);
      if (gs.result === 'innocent') K.gain(gs, c.d, 500);
      K.phase(host, gs, 'verdict', 8000); host.sound(gs.result === 'guilty' ? 'fooled' : 'truth'); host.update();
    } else if (gs.phase === 'verdict' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, rounds(gs), () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    const c = C(gs);
    if (gs.phase === 'write' && a.t === 'arg') {
      const role = pid === c.a ? 'a' : pid === c.p ? 'p' : null;
      if (role && K.takeText(gs, gs.args, role, a, 140)) host.sound('submit');
    } else if (gs.phase === 'vote' && a.t === 'vote' && jury(host, gs).includes(pid) && gs.votes[pid] == null && (a.v === 'guilty' || a.v === 'innocent')) { gs.votes[pid] = a.v; host.sound('submit'); }
  }

  function renderTV(host, gs) {
    const c = C(gs);
    const D = K.player(host, c.d) || host.players[0], A = K.player(host, c.a) || host.players[0], P = K.player(host, c.p) || host.players[0];
    const label = 'Case ' + (gs.round + 1) + ' of ' + rounds(gs);
    const head = K.head('COURTROOM', label, '#ffe14d');
    const charge = '<div class="caller">⚖️ The people vs. ' + esc(D.name) + '</div>' + K.big('Charged with ' + gs.crimes[gs.round] + '.');
    const roles = '<div class="sides"><div class="side agree"><div class="side-h">DEFENSE</div>' + host.playerChip(A) + '</div><div class="side"><div class="side-h">DEFENDANT</div>' + host.playerChip(D) + '</div><div class="side disagree"><div class="side-h">PROSECUTION</div>' + host.playerChip(P) + '</div></div>';
    if (gs.phase === 'write') return K.screen('write', head + K.timer(gs) + charge + roles + K.instr('Lawyers, write your argument on your phone. Everyone else: prepare to judge.'));
    if (gs.phase === 'vote' || gs.phase === 'verdict') {
      const args = `<div class="args"><div class="arg pop"><div class="side-h">DEFENSE</div>${esc(gs.args.a || '(The defense said nothing. Bold move.)')}</div>
        <div class="arg pop" style="animation-delay:.4s"><div class="side-h">PROSECUTION</div>${esc(gs.args.p || '(The prosecution forgot to show up.)')}</div></div>`;
      if (gs.phase === 'vote') return K.screen('vote', head + K.timer(gs) + charge + args + K.instr('Jury: <b>guilty</b> or <b>not guilty</b>? Vote on your phone.') + K.chips(host, jury(host, gs), (p) => K.done(gs.votes[p.id] != null)));
      const txt = { guilty: 'GUILTY! 🔨', innocent: 'NOT GUILTY! 🕊️', hung: 'HUNG JURY 🤷' }[gs.result];
      return K.screen('reveal', head + K.big(D.name + ' is…', 'small') + '<div class="verdict ' + (gs.result === 'guilty' ? 'fake' : 'truth') + ' pop big-verdict">' + txt + '</div>' + args);
    }
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'COURTROOM', label);
    return K.finalTV(host, gs, 'COURTROOM', 'Court adjourned');
  }

  function playerView(host, gs, pid) {
    const c = C(gs);
    const D = K.player(host, c.d);
    const crime = (D ? D.name : 'Someone') + ' is charged with ' + gs.crimes[gs.round] + '.';
    if (gs.phase === 'write') {
      const role = pid === c.a ? 'a' : pid === c.p ? 'p' : null;
      if (!role) return K.wait(pid === c.d ? "You're on trial! 😬 Your lawyer is writing your defense." : "You're on the jury. Wait for the arguments.");
      if (gs.args[role] != null) return K.wait('Argument filed with the court.');
      return { s: 'write', act: 'arg', prompt: crime + (role === 'a' ? ' You are the DEFENSE. Why are they innocent?' : ' You are the PROSECUTION. Why are they guilty?'), deadline: gs.deadline, id: 'ct' + gs.round, ph: role === 'a' ? 'My client is innocent because…' : 'The evidence is clear…', max: 140, btn: 'Present to the court' };
    }
    if (gs.phase === 'vote') {
      if (!jury(host, gs).includes(pid)) return K.wait('The jury is deciding…');
      if (gs.votes[pid] != null) return K.wait('Verdict submitted.');
      return { s: 'choose', act: 'vote', prompt: crime, deadline: gs.deadline, choices: [{ v: 'guilty', label: '🔨 Guilty' }, { v: 'innocent', label: '🕊️ Not guilty' }] };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'courtroom', title: 'Courtroom', tagline: 'Ridiculous crimes. Terrible lawyers. You are the jury.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
