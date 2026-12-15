// RECEIPTS: "Who is most likely to…?" Everyone votes for a player. The most-voted
// player gets 15 seconds to defend themselves OUT LOUD, then the room decides if they
// were convincing. Voting with the majority scores; a convincing defense scores big.
(function () {
  const { esc } = PG;
  const ROUNDS = 5;
  const PROMPTS = [
    'Who is most likely to drunk-text their ex tonight?',
    'Who is most likely to get kicked out of a bar?',
    'Who is most likely to cry at a commercial?',
    'Who is most likely to have a secret second phone?',
    'Who is most likely to fake an emergency to leave a date?',
    'Who is most likely to be on a reality dating show?',
    'Who is most likely to survive the longest in a zombie apocalypse?',
    'Who is most likely to be the first one asleep at this party?',
    'Who is most likely to start an argument with a stranger online?',
    'Who is most likely to get married in Vegas by accident?',
    'Who has the most chaotic search history?',
    'Who is most likely to stalk a date’s ex on social media before date one?',
    'Who is most likely to get arrested for something stupid?',
    'Who is most likely to lie about their age?',
    'Who is most likely to forget a close friend’s birthday?',
    'Who is most likely to ghost this group chat?',
    'Who is most likely to become famous for the wrong reason?',
    'Who is most likely to sleep through a fire alarm?',
    'Who is most likely to have a celebrity crush that is a cartoon?',
    'Who would be the worst roommate?',
    'Who is most likely to eat food that fell on the floor?',
    'Who is most likely to join a cult (and recruit the rest of us)?',
    'Who is most likely to show up to a funeral overdressed?',
    'Who is most likely to send a screenshot of the chat to the person being talked about?',
  ];

  function create(host) {
    const gs = { prompts: K.pick(PROMPTS, ROUNDS, 'receipts'), round: 0 };
    start(host, gs);
    return gs;
  }
  function start(host, gs) { gs.votes = {}; gs.verdict = {}; gs.gains = {}; gs.accused = null; K.phase(host, gs, 'vote', 25000); host.sound('phase'); }

  function tick(host, gs, now) {
    if (gs.phase === 'vote' && (K.late(gs, now) || K.allIn(host, gs.votes))) {
      const tally = {};
      Object.values(gs.votes).forEach((id) => (tally[id] = (tally[id] || 0) + 1));
      gs.tally = tally;
      const best = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0];
      gs.accused = best || null;
      if (gs.accused) Object.keys(gs.votes).forEach((v) => { if (gs.votes[v] === gs.accused) K.gain(gs, v, 300); });
      K.phase(host, gs, 'tally', 6000); host.sound('fooled'); host.update();
    } else if (gs.phase === 'tally' && K.late(gs, now)) {
      if (!gs.accused) { K.toScores(host, gs); }
      else K.phase(host, gs, 'defend', 15000);
      host.update();
    } else if (gs.phase === 'defend' && K.late(gs, now)) { K.phase(host, gs, 'judge', 12000); host.sound('phase'); host.update(); }
    else if (gs.phase === 'judge' && (K.late(gs, now) || K.allIn(host, gs.verdict, host.players.filter((p) => p.id !== gs.accused).map((p) => p.id)))) {
      const yes = Object.values(gs.verdict).filter((v) => v === 'yes').length;
      const no = Object.values(gs.verdict).filter((v) => v === 'no').length;
      gs.convinced = yes > no;
      if (gs.convinced) K.gain(gs, gs.accused, 1000);
      K.phase(host, gs, 'verdict', 6000); host.sound(gs.convinced ? 'truth' : 'nobody'); host.update();
    } else if (gs.phase === 'verdict' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, ROUNDS, () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'vote' && a.t === 'vote' && gs.votes[pid] == null && K.player(host, a.v)) { gs.votes[pid] = a.v; host.sound('submit'); }
    else if (gs.phase === 'judge' && a.t === 'judge' && pid !== gs.accused && gs.verdict[pid] == null && (a.v === 'yes' || a.v === 'no')) { gs.verdict[pid] = a.v; host.sound('submit'); }
  }

  function renderTV(host, gs) {
    const label = 'Round ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('RECEIPTS', label, '#5ee38f');
    const q = gs.prompts[gs.round];
    const acc = gs.accused && K.player(host, gs.accused);
    if (gs.phase === 'vote') return K.screen('write', head + K.timer(gs) + K.big(q) + K.instr('Vote on your phone. Yes, you can vote for yourself.') + K.chips(host, null, (p) => K.done(gs.votes[p.id] != null)));
    if (gs.phase === 'tally') {
      const rows = host.players.filter((p) => gs.tally[p.id]).sort((a, b) => gs.tally[b.id] - gs.tally[a.id])
        .map((p) => `<div class="srow pop">${host.playerChip(p)}<div class="bar"><div class="fill" style="width:${(gs.tally[p.id] / host.players.length) * 100}%;background:${p.color}"></div></div><span class="score">${gs.tally[p.id]}</span></div>`).join('');
      return K.screen('reveal', head + K.big(q, 'small') + '<div class="board">' + rows + '</div>');
    }
    if (gs.phase === 'defend') return K.screen('reveal', head + K.big(q, 'small') + '<div class="accused pop">' + host.playerChip(acc) + '</div><div class="defend">DEFEND YOURSELF!</div>' + K.instr('Out loud. Go.') + '<div class="timer center" data-deadline="' + gs.deadline + '"></div>');
    if (gs.phase === 'judge') return K.screen('write', head + K.timer(gs) + '<div class="accused">' + host.playerChip(acc) + '</div>' + K.instr('Was that defense <b>convincing</b>? Vote on your phone.') + K.chips(host, host.players.filter((p) => p.id !== gs.accused).map((p) => p.id), (p) => K.done(gs.verdict[p.id] != null)));
    if (gs.phase === 'verdict') return K.screen('reveal', head + '<div class="accused">' + host.playerChip(acc) + '</div><div class="verdict ' + (gs.convinced ? 'truth' : 'fake') + ' pop">' + (gs.convinced ? 'NOT GUILTY! +1000' : 'NOBODY BOUGHT IT') + '</div>');
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'RECEIPTS', label);
    return K.finalTV(host, gs, 'RECEIPTS', 'Game over');
  }

  function playerView(host, gs, pid) {
    if (gs.phase === 'vote') {
      if (gs.votes[pid] != null) return K.wait('Vote cast. No take-backs.');
      return { s: 'choose', act: 'vote', prompt: gs.prompts[gs.round], deadline: gs.deadline, choices: host.players.map((p) => ({ v: p.id, label: p.icon + ' ' + p.name + (p.id === pid ? ' (me)' : '') })) };
    }
    if (gs.phase === 'defend') return pid === gs.accused ? K.wait('Defend yourself OUT LOUD! 15 seconds!', '', ) : K.wait('Listen to their excuse…');
    if (gs.phase === 'judge') {
      if (pid === gs.accused) return K.wait('The jury is deciding your fate…');
      if (gs.verdict[pid] != null) return K.wait('Judgment passed.');
      return { s: 'choose', act: 'judge', prompt: 'Was that convincing?', deadline: gs.deadline, choices: [{ v: 'yes', label: '😇 Convincing' }, { v: 'no', label: '🙄 Not buying it' }] };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'receipts', title: 'Receipts', tagline: '"Most likely to…" votes. Then defend yourself out loud.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
