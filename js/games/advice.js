// WORST ADVICE HOTLINE: a caller has a problem, everyone writes terrible advice,
// everyone votes for the best worst advice. +500 per vote, last call counts double.
(function () {
  const { esc, shuffle } = PG;
  const ROUNDS = 4;
  const CALLS = [
    "My roommate keeps eating my leftovers. I labeled them. He ate the label.",
    "I accidentally liked my ex's photo from 2016 at 3 AM. What now?",
    "My boss scheduled a 'quick chat' for Friday at 4:45 PM.",
    "I told my date I love hiking. I have never hiked. The date is a hike. It's tomorrow.",
    "My mother-in-law is moving in 'for a few weeks.' She brought furniture.",
    "I've been calling my coworker the wrong name for two years. It's too late to fix it.",
    "My group chat found out I've been muting it since March.",
    "I locked myself out of my apartment wearing only a towel. My phone is inside.",
    "My neighbor's rooster starts screaming at 4 AM. I have a big meeting at 8.",
    "I matched with my dentist on a dating app. My cleaning is on Thursday.",
    "I said 'you too' when the waiter said 'enjoy your meal.' He hasn't stopped staring.",
    "My kid asked where babies come from at the grocery checkout. Loudly.",
    "I replied-all to the entire company with a message meant only for my work bestie.",
    "My smart speaker keeps ordering cat food. I don't have a cat.",
    "I have a wedding to attend and I'm sure I already slept with the groom. Or the bride. Possibly both.",
    "I've been pretending to speak French on my resume. My new job is in Paris.",
    "My friend's new tattoo is spelled wrong and she wants my honest opinion.",
    "I fell asleep on a video call and my camera was on. For 40 minutes.",
    "I promised I'd quit vaping. My partner just found my 'emergency' vape. And the backup.",
    "I left a voicemail meant for my therapist on my boss's phone.",
    "My Uber driver is my high school bully. He hasn't noticed. Yet.",
    "I was caught leaving a party without saying bye. Through a window.",
    "My parents just discovered TikTok and they're very good at it.",
    "I lied and said I'm allergic to cilantro. Now my partner's family made a special cilantro-free dinner just for me. Every holiday. For six years.",
  ];

  function create(host) {
    const gs = { calls: K.pick(CALLS, ROUNDS, 'advice'), round: 0 };
    start(host, gs);
    return gs;
  }
  function start(host, gs) {
    gs.answers = {}; gs.votes = {}; gs.gains = {}; gs.list = [];
    K.phase(host, gs, 'write', 70000);
    host.sound('phase');
  }
  const mult = (gs) => (gs.round === ROUNDS - 1 ? 2 : 1);

  function tick(host, gs, now) {
    if (gs.phase === 'write' && (K.late(gs, now) || K.allIn(host, gs.answers))) {
      gs.list = shuffle(Object.keys(gs.answers).map((id) => ({ id, text: gs.answers[id] })));
      if (gs.list.length < 2) { K.phase(host, gs, 'reveal', 5000); }
      else K.phase(host, gs, 'vote', 30000);
      host.update();
    } else if (gs.phase === 'vote' && (K.late(gs, now) || K.allIn(host, gs.votes))) {
      gs.list.forEach((a) => {
        a.votes = Object.keys(gs.votes).filter((v) => gs.votes[v] === a.id);
        K.gain(gs, a.id, a.votes.length * 500 * mult(gs));
      });
      gs.list.sort((a, b) => (b.votes || []).length - (a.votes || []).length);
      K.phase(host, gs, 'reveal', 9000);
      host.sound('truth');
      host.update();
    } else if (gs.phase === 'reveal' && K.late(gs, now)) {
      K.toScores(host, gs); host.update();
    } else K.scoresTick(host, gs, now, ROUNDS, () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'write' && a.t === 'write') { if (K.takeText(gs, gs.answers, pid, a, 90)) host.sound('submit'); }
    else if (gs.phase === 'vote' && a.t === 'vote' && gs.votes[pid] == null && a.v !== pid && gs.answers[a.v] != null) { gs.votes[pid] = a.v; host.sound('submit'); }
  }

  function renderTV(host, gs) {
    const label = gs.round === ROUNDS - 1 ? 'LAST CALL (double points)' : 'Call ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('WORST ADVICE HOTLINE', label, '#4dd8ff');
    const call = '<div class="caller">📞 Caller says:</div>' + K.big('"' + gs.calls[gs.round] + '"');
    if (gs.phase === 'write') return K.screen('write', head + K.timer(gs) + call + K.instr('Write the <b>worst possible advice</b> on your phone.') + K.chips(host, null, (p) => K.done(gs.answers[p.id] != null)));
    if (gs.phase === 'vote') return K.screen('vote', head + K.timer(gs) + K.big(gs.calls[gs.round], 'small') + K.instr('Vote for the <b>best worst advice</b>.') + K.cards(gs.list.map((a) => esc(a.text))) + K.chips(host, null, (p) => K.done(gs.votes[p.id] != null)));
    if (gs.phase === 'reveal') {
      const rows = gs.list.map((a, i) => {
        const p = K.player(host, a.id);
        return `<div class="ans-row pop" style="animation-delay:${i * 0.25}s"><div class="ans-text">${esc(a.text)}</div><div class="ans-by">${p ? host.playerChip(p) : ''}<span class="ans-votes">${(a.votes || []).length} vote${(a.votes || []).length === 1 ? '' : 's'}</span></div></div>`;
      }).join('');
      return K.screen('reveal', head + K.big(gs.calls[gs.round], 'small') + '<div class="ans-list">' + (rows || '<div class="instr">Nobody gave advice. The caller is on their own.</div>') + '</div>');
    }
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'WORST ADVICE HOTLINE', label);
    return K.finalTV(host, gs, 'WORST ADVICE HOTLINE', 'Game over');
  }

  function playerView(host, gs, pid) {
    if (gs.phase === 'write') {
      if (gs.answers[pid] != null) return K.wait('Advice sent. Hopefully nobody follows it.');
      return { s: 'write', act: 'write', prompt: 'Caller: "' + gs.calls[gs.round] + '"', deadline: gs.deadline, id: 'adv' + gs.round, ph: 'Your terrible advice…', max: 90, btn: 'Send advice' };
    }
    if (gs.phase === 'vote') {
      if (gs.votes[pid] != null) return K.wait('Vote locked in!');
      return { s: 'choose', act: 'vote', prompt: 'Best worst advice?', deadline: gs.deadline, choices: gs.list.map((a) => ({ v: a.id, label: a.text, off: a.id === pid, note: a.id === pid ? 'yours' : '' })) };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'advice', title: 'Worst Advice Hotline', tagline: 'Callers have problems. You have terrible advice.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
