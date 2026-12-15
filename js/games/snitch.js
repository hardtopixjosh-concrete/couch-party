// THE SNITCH: everyone answers the same question, except one secret snitch who gets a
// slightly different one. Answers go on the TV next to names, everyone argues, then votes.
// Catch the snitch: +500 each. Snitch escapes: +1500 to the snitch.
(function () {
  const { esc, shuffle } = PG;
  const ROUNDS = 4;
  // [everyone's question, the snitch's question]. Answers should overlap enough to bluff.
  const PAIRS = [
    ['How many hours of sleep do you need to function?', 'How many drinks does it take to get you tipsy?'],
    ['How many cups of coffee do you drink a day?', 'How many exes do you still follow on social media?'],
    ['How many times a week do you go to the gym?', 'How many times a week do you eat fast food?'],
    ['What age did you move out of your parents\' house?', 'What age did you have your first kiss?'],
    ['How many unread emails do you have (roughly)?', 'How much money would it take for you to shave your head?'],
    ['How many pairs of shoes do you own?', 'How many people have you dated?'],
    ['How many minutes early do you show up to things?', 'How many minutes can you hold your breath for?'],
    ['How many apps are on your phone\'s home screen?', 'How many hours of TV do you watch a week?'],
    ['Name a fun place for a first date.', 'Name a place you would NOT want to be stuck in an elevator.'],
    ['Name something you would bring to a picnic.', 'Name something you would bring to a sleepover.'],
    ['What is the best pizza topping?', 'What is the worst pizza topping?'],
    ['Name a good movie to watch on a first date.', 'Name a movie that made you cry.'],
    ['What is the best snack for a road trip?', 'What snack would you hide from your roommate?'],
    ['Name a celebrity you would want at your party.', 'Name a celebrity you would want to fight.'],
    ['What is something you would buy at a gas station?', 'What is something you would buy at 3 AM?'],
    ['Name an animal you would want as a pet.', 'Name an animal you could beat in a fight.'],
    ['Where would you go on your dream vacation?', 'Where would you hide from the police?'],
    ['How much would you spend on a first date?', 'How much would you pay to see your partner\'s full search history?'],
    ['What would you name a boat?', 'What would you name your future child?'],
    ['What is the best thing to drink at a party?', 'What is the worst thing to spill on a carpet?'],
  ];

  function create(host) {
    const gs = { pairs: K.pick(PAIRS, ROUNDS, 'snitch'), round: 0 };
    start(host, gs);
    return gs;
  }
  function start(host, gs) {
    gs.snitch = shuffle(host.players.map((p) => p.id))[0];
    gs.answers = {}; gs.votes = {}; gs.gains = {};
    K.phase(host, gs, 'write', 45000); host.sound('phase');
  }
  const myQ = (gs, pid) => gs.pairs[gs.round][pid === gs.snitch ? 1 : 0];

  function tick(host, gs, now) {
    if (gs.phase === 'write' && (K.late(gs, now) || K.allIn(host, gs.answers))) { K.phase(host, gs, 'vote', 60000); host.sound('phase'); host.update(); }
    else if (gs.phase === 'vote' && (K.late(gs, now) || K.allIn(host, gs.votes))) {
      const tally = {};
      Object.values(gs.votes).forEach((id) => (tally[id] = (tally[id] || 0) + 1));
      const max = Math.max(0, ...Object.values(tally));
      gs.caught = max > 0 && tally[gs.snitch] === max;
      gs.tally = tally;
      if (gs.caught) Object.keys(gs.votes).forEach((v) => { if (gs.votes[v] === gs.snitch) K.gain(gs, v, 500); });
      else K.gain(gs, gs.snitch, 1500);
      K.phase(host, gs, 'reveal', 9000); host.sound(gs.caught ? 'truth' : 'fooled'); host.update();
    } else if (gs.phase === 'reveal' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, ROUNDS, () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'write' && a.t === 'write') { if (K.takeText(gs, gs.answers, pid, a, 40)) host.sound('submit'); }
    else if (gs.phase === 'vote' && a.t === 'vote' && gs.votes[pid] == null && a.v !== pid && K.player(host, a.v)) { gs.votes[pid] = a.v; host.sound('submit'); }
  }

  function answerGrid(host, gs, withTally) {
    return '<div class="ans-list">' + host.players.map((p, i) => `<div class="ans-row pop" style="animation-delay:${i * 0.15}s">
      <div class="ans-by">${host.playerChip(p)}</div><div class="ans-text">${gs.answers[p.id] != null ? esc(gs.answers[p.id]) : '<i>(no answer)</i>'}</div>
      ${withTally ? '<span class="ans-votes">' + (gs.tally[p.id] || 0) + ((gs.tally[p.id] || 0) === 1 ? ' vote' : ' votes') + '</span>' : ''}</div>`).join('') + '</div>';
  }

  function renderTV(host, gs) {
    const label = 'Round ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('THE SNITCH', label, '#7d8bff');
    if (gs.phase === 'write') return K.screen('write', head + K.timer(gs) + '<div class="intro-sub">Everyone got a question on their phone.<br><b>One of you got a different one.</b></div>' + K.instr('Answer it. If you\'re the snitch, blend in.') + K.chips(host, null, (p) => K.done(gs.answers[p.id] != null)));
    if (gs.phase === 'vote') return K.screen('vote', head + K.timer(gs) + K.big('The question was: ' + gs.pairs[gs.round][0], 'small') + answerGrid(host, gs, false) + K.instr('Argue it out, then vote for the <b>snitch</b> on your phone.'));
    if (gs.phase === 'reveal') {
      const s = K.player(host, gs.snitch);
      return K.screen('reveal', head + answerGrid(host, gs, true) + '<div class="verdict-wrap"><div class="who-label">The snitch was</div>' + (s ? host.playerChip(s) : '') +
        '<div class="who-label">Their question: "' + esc(gs.pairs[gs.round][1]) + '"</div><div class="verdict ' + (gs.caught ? 'truth' : 'fake') + '">' + (gs.caught ? 'CAUGHT!' : 'GOT AWAY WITH IT! +1500') + '</div></div>');
    }
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'THE SNITCH', label);
    return K.finalTV(host, gs, 'THE SNITCH', 'Game over');
  }

  function playerView(host, gs, pid) {
    if (gs.phase === 'write') {
      if (gs.answers[pid] != null) return K.wait('Answer locked. Act natural.');
      return { s: 'write', act: 'write', prompt: myQ(gs, pid), deadline: gs.deadline, id: 'sn' + gs.round, ph: 'Short answer', max: 40, btn: 'Lock it in' };
    }
    if (gs.phase === 'vote') {
      if (gs.votes[pid] != null) return K.wait('Vote cast. Keep arguing!', pid === gs.snitch ? 'Psst, you were the snitch. Your question: ' + gs.pairs[gs.round][1] : '');
      return { s: 'choose', act: 'vote', prompt: pid === gs.snitch ? "You're the SNITCH. Vote for someone else to blend in." : 'Who is the snitch?', deadline: gs.deadline, choices: K.others(host, pid).map((p) => ({ v: p.id, label: p.icon + ' ' + p.name, note: gs.answers[p.id] || '' })) };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'snitch', title: 'The Snitch', tagline: 'One player got a different question. Find them.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
