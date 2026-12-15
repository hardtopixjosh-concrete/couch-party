// HOT TAKES: a spicy opinion appears. Everyone secretly agrees or disagrees,
// then guesses HOW MANY players agree. Exact guess +1000, off by one +400.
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
      gs.count = yes; gs.total = voters.length;
      Object.keys(gs.guess).forEach((id) => { const off = Math.abs(gs.guess[id] - yes); K.gain(gs, id, off === 0 ? 1000 : off === 1 ? 400 : 0); });
      K.phase(host, gs, 'reveal', 9000); host.sound('truth'); host.update();
    } else if (gs.phase === 'reveal' && K.late(gs, now)) { K.toScores(host, gs); host.update(); }
    else K.scoresTick(host, gs, now, ROUNDS, () => start(host, gs));
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'side' && a.t === 'side' && gs.side[pid] == null && (a.v === 'agree' || a.v === 'disagree')) { gs.side[pid] = a.v; host.sound('submit'); }
    else if (gs.phase === 'guess' && a.t === 'guess' && gs.guess[pid] == null && Number.isInteger(+a.v) && +a.v >= 0 && +a.v <= host.players.length) { gs.guess[pid] = +a.v; host.sound('submit'); }
  }

  function renderTV(host, gs) {
    const label = 'Take ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('HOT TAKES', label, '#ffb547');
    const take = K.big('🔥 ' + gs.takes[gs.round]);
    if (gs.phase === 'side') return K.screen('write', head + K.timer(gs) + take + K.instr('<b>Agree</b> or <b>disagree</b>? Answer secretly on your phone.') + K.chips(host, null, (p) => K.done(gs.side[p.id] != null)));
    if (gs.phase === 'guess') return K.screen('write', head + K.timer(gs) + take + K.instr('Now guess: <b>how many of the ' + host.players.length + ' players</b> agree?') + K.chips(host, null, (p) => K.done(gs.guess[p.id] != null)));
    if (gs.phase === 'reveal') {
      const ag = host.players.filter((p) => gs.side[p.id] === 'agree').map((p) => p.id);
      const dis = host.players.filter((p) => gs.side[p.id] === 'disagree').map((p) => p.id);
      return K.screen('reveal', head + K.big(gs.takes[gs.round], 'small') +
        `<div class="pct pop">${gs.count} of ${gs.total} agree</div>
         <div class="sides"><div class="side agree"><div class="side-h">AGREE</div>${K.chips(host, ag)}</div>
         <div class="side disagree"><div class="side-h">DISAGREE</div>${K.chips(host, dis)}</div></div>` +
        K.instr('Nailed it: ' + (host.players.filter((p) => gs.guess[p.id] === gs.count).map((p) => '<b>' + esc(p.name) + '</b>').join(', ') || 'nobody!')));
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
      if (gs.guess[pid] != null) return K.wait('You guessed ' + gs.guess[pid] + ' of ' + host.players.length + '.');
      const n = host.players.length;
      return { s: 'choose', act: 'guess', grid: true, prompt: 'How many of the ' + n + ' players agree?', deadline: gs.deadline, choices: Array.from({ length: n + 1 }, (_, i) => ({ v: i, label: String(i) })) };
    }
    if (gs.phase === 'final') return K.finalView(host, pid);
    if (gs.phase === 'reveal' && gs.guess[pid] != null) return K.wait(gs.count + ' of ' + gs.total + ' agree. You guessed ' + gs.guess[pid] + '.');
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'hottakes', title: 'Hot Takes', tagline: 'Pick a side, then guess how many players agree with you.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
