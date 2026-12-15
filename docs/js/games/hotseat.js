// HOT SEAT: one player sits in the hot seat. Everyone else anonymously answers a
// question about them. The hot-seat player picks the most accurate answer (+1000 to its
// writer), then guesses who wrote it (+500 if right).
(function () {
  const { esc, shuffle } = PG;
  const PROMPTS = [
    "What's the most embarrassing thing in {name}'s search history?",
    "What would {name}'s dating profile bio say if it were brutally honest?",
    "What is {name} secretly terrible at?",
    "What would {name} be arrested for?",
    "What's {name}'s most likely cause of death?",
    "What does {name} do when nobody is watching?",
    "What would {name}'s autobiography be called?",
    "What's {name}'s toxic trait?",
    "What would {name} spend a surprise $10,000 on?",
    "What is {name} definitely lying about?",
    "What would {name}'s reality show be called?",
    "What's {name}'s most unhinged 2 AM thought?",
    "What would {name} be famous for?",
    "What would {name}'s last text message say?",
    "What's {name}'s worst possible pickup line?",
    "What would {name}'s mugshot caption be?",
    "What is {name} the main character of?",
    "What would {name} bring to a desert island?",
    "What is {name}'s red flag?",
    "What did {name} get detention for?",
    "What would {name}'s ex say about them?",
    "What's the real reason {name} was late last time?",
  ];

  function create(host) {
    const seats = shuffle(host.players.map((p) => p.id)).slice(0, Math.min(host.players.length, 5));
    const gs = { seats, prompts: K.pick(PROMPTS, seats.length, 'hotseat'), round: 0 };
    start(host, gs);
    return gs;
  }
  const rounds = (gs) => gs.seats.length;
  function seat(host, gs) { return K.player(host, gs.seats[gs.round]) || host.players[0]; }
  function prompt(host, gs) { return K.fill(gs.prompts[gs.round], seat(host, gs).name); }
  function writers(host, gs) { return host.players.filter((p) => p.id !== gs.seats[gs.round]).map((p) => p.id); }

  function start(host, gs) { gs.answers = {}; gs.pickId = null; gs.guessId = null; gs.gains = {}; gs.list = []; K.phase(host, gs, 'write', 60000); host.sound('phase'); }

  function tick(host, gs, now) {
    if (gs.phase === 'write' && (K.late(gs, now) || K.allIn(host, gs.answers, writers(host, gs)))) {
      gs.list = shuffle(Object.keys(gs.answers).map((id) => ({ id, text: gs.answers[id] })));
      K.phase(host, gs, gs.list.length ? 'pick' : 'result', gs.list.length ? 40000 : 5000); host.update();
    } else if (gs.phase === 'pick' && (K.late(gs, now) || gs.pickId)) {
      if (!gs.pickId) gs.pickId = gs.list[0].id;
      K.gain(gs, gs.pickId, 1000);
      K.phase(host, gs, 'guess', 25000); host.sound('phase'); host.update();
    } else if (gs.phase === 'guess' && (K.late(gs, now) || gs.guessId)) {
      gs.right = gs.guessId === gs.pickId;
      if (gs.right) K.gain(gs, gs.seats[gs.round], 500);
      K.phase(host, gs, 'result', 7000); host.sound(gs.right ? 'truth' : 'fooled'); host.update();
    } else if (gs.phase === 'result' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, rounds(gs), () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    const isSeat = pid === gs.seats[gs.round];
    if (gs.phase === 'write' && a.t === 'write' && !isSeat) { if (K.takeText(gs, gs.answers, pid, a, 80)) host.sound('submit'); }
    else if (gs.phase === 'pick' && a.t === 'pick' && isSeat && !gs.pickId && gs.answers[a.v] != null) { gs.pickId = a.v; }
    else if (gs.phase === 'guess' && a.t === 'guess' && isSeat && !gs.guessId && K.player(host, a.v)) { gs.guessId = a.v; }
  }

  function renderTV(host, gs) {
    const s = seat(host, gs);
    const label = 'Round ' + (gs.round + 1) + ' of ' + rounds(gs);
    const head = K.head('HOT SEAT', label, '#ff8ad8');
    const seatHtml = '<div class="accused">🔥 ' + host.playerChip(s) + ' 🔥</div>';
    const picked = gs.list.find((a) => a.id === gs.pickId);
    if (gs.phase === 'write') return K.screen('write', head + K.timer(gs) + seatHtml + K.big(prompt(host, gs)) + K.instr('Everyone except <b>' + esc(s.name) + '</b>: answer on your phone. It\'s anonymous… for now.') + K.chips(host, writers(host, gs), (p) => K.done(gs.answers[p.id] != null)));
    if (gs.phase === 'pick') return K.screen('vote', head + K.timer(gs) + K.big(prompt(host, gs), 'small') + K.instr('<b>' + esc(s.name) + '</b>, pick the answer that is <b>painfully accurate</b>.') + K.cards(gs.list.map((a) => esc(a.text))));
    if (gs.phase === 'guess') return K.screen('reveal', head + K.timer(gs) + K.big(prompt(host, gs), 'small') + '<div class="reveal-card pop">' + esc(picked.text) + '</div>' + K.instr('<b>' + esc(s.name) + '</b>, who wrote it?'));
    if (gs.phase === 'result') {
      if (!picked) return K.screen('reveal', head + K.instr('Nobody answered. ' + esc(s.name) + ' escapes… this time.'));
      const author = K.player(host, picked.id);
      const guessed = K.player(host, gs.guessId);
      return K.screen('reveal', head + '<div class="reveal-card">' + esc(picked.text) + '</div>' +
        '<div class="verdict-wrap" style="animation-delay:.3s"><div class="who-label">Written by</div>' + (author ? host.playerChip(author) : '') + '<div class="pts">+1000</div>' +
        '<div class="verdict ' + (gs.right ? 'truth' : 'fake') + '">' + (gs.right ? esc(s.name) + ' guessed it! +500' : esc(s.name) + ' guessed ' + (guessed ? esc(guessed.name) : 'nobody') + '. Wrong!') + '</div></div>');
    }
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'HOT SEAT', label);
    return K.finalTV(host, gs, 'HOT SEAT', 'Game over');
  }

  function playerView(host, gs, pid) {
    const isSeat = pid === gs.seats[gs.round];
    if (gs.phase === 'write') {
      if (isSeat) return K.wait("You're in the hot seat. 😬 Your friends are writing about you…", '', );
      if (gs.answers[pid] != null) return K.wait('Sent. They will never know it was you… probably.');
      return { s: 'write', act: 'write', prompt: prompt(host, gs), deadline: gs.deadline, id: 'hs' + gs.round, ph: 'Be honest. Be brutal.', max: 80 };
    }
    if (gs.phase === 'pick') {
      if (!isSeat) return K.wait('Waiting for the hot seat to pick…');
      return { s: 'choose', act: 'pick', prompt: 'Which one is most accurate?', deadline: gs.deadline, choices: gs.list.map((a) => ({ v: a.id, label: a.text })) };
    }
    if (gs.phase === 'guess') {
      if (!isSeat) return K.wait(gs.pickId === pid ? 'They picked YOURS! Keep a straight face.' : 'Keep a straight face…');
      return { s: 'choose', act: 'guess', prompt: 'Who wrote it?', deadline: gs.deadline, choices: K.others(host, pid).map((p) => ({ v: p.id, label: p.icon + ' ' + p.name })) };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'hotseat', title: 'Hot Seat', tagline: 'Anonymous roasts. Then guess who wrote the meanest one.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
