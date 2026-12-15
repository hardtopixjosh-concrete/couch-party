// HOT TAKES: a spicy opinion appears. Everyone secretly agrees or disagrees,
// then guesses what percent of the room agrees. Closest guesses score most.
(function () {
  const { esc } = PG;
  const ROUNDS = 6;
  const TAKES = [
    'Pineapple belongs on pizza.',
    "It's fine to recline your seat on a plane.",
    'Texting back instantly is a red flag.',
    "Going through your partner's phone is sometimes justified.",
    'Brunch is just an overpriced late breakfast.',
    'You should split the bill on a first date.',
    "It's OK to leave a party without saying goodbye.",
    'Dogs are better than kids.',
    'Cereal is a soup.',
    'Showering at night is better than showering in the morning.',
    "It's acceptable to bring a date to a wedding you just met them for.",
    'Sleeping with socks on is psychotic.',
    'You should tell your friend if you see their partner on a dating app.',
    'Staying friends with an ex is a bad idea.',
    'Voice memos are worse than phone calls.',
    "It's rude to bring your own snacks to a dinner party.",
    'Gifting money is lazy.',
    'Dating someone 10+ years older is totally fine.',
    'Karaoke is fun even when you are terrible at it.',
    'It is OK to regift.',
    'A hot dog is a sandwich.',
    'Paying for a gym you never go to still counts as self care.',
    'Ghosting is better than an awkward breakup text.',
    'Everyone secretly loves reality TV.',
    'Having a "work spouse" is a form of cheating.',
    "Spoiling a movie's ending after one week is fair game.",
    'Separate bedrooms would save most marriages.',
    'Couples should share social media passwords.',
    "If you're 10 minutes late, you should call, not text.",
    'Pajamas count as an outfit for a grocery run.',
  ];
  const STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  function create(host) {
    const gs = { takes: K.pick(TAKES, ROUNDS, 'hottakes'), round: 0 };
    start(host, gs);
    return gs;
  }
  function start(host, gs) { gs.side = {}; gs.guess = {}; gs.gains = {}; K.phase(host, gs, 'side', 20000); host.sound('phase'); }

  function tick(host, gs, now) {
    if (gs.phase === 'side' && (K.late(gs, now) || K.allIn(host, gs.side))) { K.phase(host, gs, 'guess', 20000); host.update(); }
    else if (gs.phase === 'guess' && (K.late(gs, now) || K.allIn(host, gs.guess))) {
      const voters = Object.keys(gs.side);
      const yes = voters.filter((id) => gs.side[id] === 'agree').length;
      gs.pct = voters.length ? Math.round((yes / voters.length) * 100) : 0;
      Object.keys(gs.guess).forEach((id) => K.gain(gs, id, Math.max(0, 1000 - Math.abs(gs.guess[id] - gs.pct) * 20)));
      K.phase(host, gs, 'reveal', 9000); host.sound('truth'); host.update();
    } else if (gs.phase === 'reveal' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, ROUNDS, () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'side' && a.t === 'side' && gs.side[pid] == null && (a.v === 'agree' || a.v === 'disagree')) { gs.side[pid] = a.v; host.sound('submit'); }
    else if (gs.phase === 'guess' && a.t === 'guess' && gs.guess[pid] == null && STEPS.includes(+a.v)) { gs.guess[pid] = +a.v; host.sound('submit'); }
  }

  function renderTV(host, gs) {
    const label = 'Take ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('HOT TAKES', label, '#ffb547');
    const take = K.big('🔥 ' + gs.takes[gs.round]);
    if (gs.phase === 'side') return K.screen('write', head + K.timer(gs) + take + K.instr('<b>Agree</b> or <b>disagree</b>? Answer secretly on your phone.') + K.chips(host, null, (p) => K.done(gs.side[p.id] != null)));
    if (gs.phase === 'guess') return K.screen('write', head + K.timer(gs) + take + K.instr('Now guess: what <b>percent of this room</b> agrees?') + K.chips(host, null, (p) => K.done(gs.guess[p.id] != null)));
    if (gs.phase === 'reveal') {
      const ag = host.players.filter((p) => gs.side[p.id] === 'agree').map((p) => p.id);
      const dis = host.players.filter((p) => gs.side[p.id] === 'disagree').map((p) => p.id);
      return K.screen('reveal', head + K.big(gs.takes[gs.round], 'small') +
        `<div class="pct pop">${gs.pct}% agree</div>
         <div class="sides"><div class="side agree"><div class="side-h">AGREE</div>${K.chips(host, ag)}</div>
         <div class="side disagree"><div class="side-h">DISAGREE</div>${K.chips(host, dis)}</div></div>` +
        K.instr('Closest guesses: ' + host.players.filter((p) => gs.guess[p.id] != null).sort((a, b) => Math.abs(gs.guess[a.id] - gs.pct) - Math.abs(gs.guess[b.id] - gs.pct)).slice(0, 3).map((p) => '<b>' + esc(p.name) + '</b> (' + gs.guess[p.id] + '%)').join(', ')));
    }
    if (gs.phase === 'scores') return K.scoresTV(host, gs, 'HOT TAKES', label);
    return K.finalTV(host, gs, 'HOT TAKES', 'Game over');
  }

  function playerView(host, gs, pid) {
    const t = gs.takes[gs.round];
    if (gs.phase === 'side') {
      if (gs.side[pid] != null) return K.wait('Locked in. Nobody will see your answer… until the reveal.');
      return { s: 'choose', act: 'side', prompt: t, deadline: gs.deadline, choices: [{ v: 'agree', label: '👍 Agree' }, { v: 'disagree', label: '👎 Disagree' }] };
    }
    if (gs.phase === 'guess') {
      if (gs.guess[pid] != null) return K.wait('You guessed ' + gs.guess[pid] + '%.');
      return { s: 'choose', act: 'guess', grid: true, prompt: 'What % of the room agrees?', deadline: gs.deadline, choices: STEPS.map((n) => ({ v: n, label: n + '%' })) };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    if (gs.phase === 'reveal' && gs.guess[pid] != null) return K.wait('Actual: ' + gs.pct + '%. You guessed ' + gs.guess[pid] + '%.');
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'hottakes', title: 'Hot Takes', tagline: 'Pick a side, then guess how many friends agree.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
