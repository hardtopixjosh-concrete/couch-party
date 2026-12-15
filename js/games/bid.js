// BID YOUR DIGNITY: everyone starts with 1000 coins. A dare or confession appears.
// Everyone secretly bids. The top bidder pays and picks a victim. The victim does it
// for real (+200) or pays the same amount to send it back to the bidder.
// Most coins at the end wins.
(function () {
  const { esc, shuffle } = PG;
  const ROUNDS = 6;
  const START = 1000;
  const DARES = [
    'Show the group the last 5 photos in your camera roll.',
    'Read your most recent text message out loud, with feeling.',
    'Let the group read your last 3 search queries.',
    'Do an impression of someone in this room until somebody guesses who.',
    'Call someone in your contacts (group picks) and sing them happy birthday.',
    'Confess the most embarrassing thing you did this year.',
    'Speak in a terrible accent until the next round is over.',
    'Show everyone your phone\'s screen time report.',
    'Let the person on your left send a text of their choice to anyone in your contacts (nothing illegal).',
    'Tell the group the most recent lie you told.',
    'Do a 30-second stand-up comedy set. Nobody is allowed to laugh.',
    'Give an honest rating out of 10 for everyone\'s outfit tonight.',
    'Let the group pick your phone wallpaper for the next week.',
    'Do a dramatic reading of your last DM.',
    'Reveal who in this room you would call to help you hide a body, and why.',
    'Let someone post a story on your social media (the group must approve it).',
    'Tell the group your most embarrassing date story.',
    'Do 15 pushups or take a sip of your drink (your choice, but the group watches).',
    'Show the last person you stalked on social media.',
    'Talk like a news anchor for the next two rounds.',
    'Let the group go through your Spotify or music history for 30 seconds.',
    'Name the person in this room you would least want to be stuck on an island with.',
    'Serenade the person to your right for 20 seconds.',
    'Show the oldest photo of yourself on your phone.',
  ];
  const BIDS = [0, 50, 100, 200, 300, 500, 750];

  function create(host) {
    host.players.forEach((p) => (p.score = START));
    const gs = { dares: K.pick(DARES, ROUNDS, 'bid'), round: 0 };
    start(host, gs);
    return gs;
  }
  function start(host, gs) {
    gs.bids = {}; gs.gains = {}; gs.winner = null; gs.victim = null; gs.choice = null; gs.doer = null; gs.price = 0;
    K.phase(host, gs, 'bid', 20000); host.sound('phase');
  }
  const coins = (host, id) => (K.player(host, id) || { score: 0 }).score;

  function tick(host, gs, now) {
    if (gs.phase === 'bid' && (K.late(gs, now) || K.allIn(host, gs.bids))) {
      const max = Math.max(0, ...Object.values(gs.bids));
      if (max > 0) {
        const top = Object.keys(gs.bids).filter((id) => gs.bids[id] === max);
        gs.winner = shuffle(top)[0]; gs.price = max;
        const w = K.player(host, gs.winner); if (w) w.score -= max;
        K.phase(host, gs, 'pick', 15000);
      } else {
        // Nobody paid: the game picks a random victim for free.
        gs.victim = shuffle(host.players.map((p) => p.id))[0];
        K.phase(host, gs, 'decide', 15000);
      }
      host.sound('phase'); host.update();
    } else if (gs.phase === 'pick' && (K.late(gs, now) || gs.victim)) {
      if (!gs.victim) gs.victim = shuffle(K.others(host, gs.winner).map((p) => p.id))[0];
      K.phase(host, gs, 'decide', 15000); host.update();
    } else if (gs.phase === 'decide' && (K.late(gs, now) || gs.choice)) {
      const v = K.player(host, gs.victim);
      const dodgeCost = Math.max(gs.price, 100);
      if (gs.choice === 'dodge' && gs.winner && v && v.score >= dodgeCost) {
        v.score -= dodgeCost; gs.doer = gs.winner; host.sound('fooled');
      } else {
        gs.doer = gs.victim; if (v) v.score += 200; host.sound('truth');
      }
      K.phase(host, gs, 'perform', 30000); host.update();
    } else if (gs.phase === 'perform' && K.late(gs, now)) {
      if (gs.round < ROUNDS - 1) { gs.round++; start(host, gs); } else { K.phase(host, gs, 'final', null); host.sound('win'); }
      host.update();
    }
  }

  function action(host, gs, pid, a) {
    if (gs.phase === 'bid' && a.t === 'bid' && gs.bids[pid] == null && BIDS.includes(+a.v) && +a.v <= coins(host, pid)) { gs.bids[pid] = +a.v; host.sound('submit'); }
    else if (gs.phase === 'pick' && a.t === 'pick' && pid === gs.winner && !gs.victim && a.v !== pid && K.player(host, a.v)) gs.victim = a.v;
    else if (gs.phase === 'decide' && a.t === 'decide' && pid === gs.victim && !gs.choice && (a.v === 'do' || a.v === 'dodge')) gs.choice = a.v;
  }

  function renderTV(host, gs) {
    const label = 'Round ' + (gs.round + 1) + ' of ' + ROUNDS;
    const head = K.head('BID YOUR DIGNITY', label, '#d77dff');
    const dare = '<div class="caller">🎟️ Up for auction:</div>' + K.big(gs.dares[gs.round]);
    const purse = '<div class="chips">' + host.players.map((p) => host.playerChip(p, '<span class="coins">🪙' + p.score + '</span>')).join('') + '</div>';
    const W = K.player(host, gs.winner), V = K.player(host, gs.victim), Dd = K.player(host, gs.doer);
    if (gs.phase === 'bid') return K.screen('write', head + K.timer(gs) + dare + K.instr('Bid secretly for the power to make someone do this. Bid 0 and risk getting picked for free.') + K.chips(host, null, (p) => K.done(gs.bids[p.id] != null)));
    if (gs.phase === 'pick') return K.screen('reveal', head + K.timer(gs) + K.big(gs.dares[gs.round], 'small') + '<div class="accused pop">' + host.playerChip(W) + '</div>' + K.instr('won the auction for <b>🪙' + gs.price + '</b> and is choosing a victim…'));
    if (gs.phase === 'decide') return K.screen('reveal', head + K.timer(gs) + K.big(gs.dares[gs.round], 'small') + '<div class="accused pop">' + host.playerChip(V) + '</div>' + K.instr(W ? 'was picked by <b>' + esc(W.name) + '</b>. Do it for <b>+🪙200</b>, or pay <b>🪙' + Math.max(gs.price, 100) + '</b> to send it back?' : 'was picked by the game. Nobody bid! Do it for <b>+🪙200</b>.'));
    if (gs.phase === 'perform') return K.screen('reveal', head + K.timer(gs) + '<div class="accused pop">' + host.playerChip(Dd) + '</div><div class="defend">' + (gs.doer === gs.victim ? 'MUST DO IT' : 'GOT IT SENT BACK!') + '</div>' + K.big(gs.dares[gs.round]) + purse);
    const sorted = host.players.slice().sort((a, b) => b.score - a.score);
    return K.screen('final', head + '<div class="winner pop"><div class="crown">👑</div>' + esc(sorted[0].name) + ' kept the most dignity!</div>' + K.board(host, gs, false) + K.instr(esc(host.players[0].name) + ' (VIP): play again or pick another game on your phone.'));
  }

  function playerView(host, gs, pid) {
    const my = coins(host, pid);
    if (gs.phase === 'bid') {
      if (gs.bids[pid] != null) return K.wait('Bid placed: 🪙' + gs.bids[pid]);
      return { s: 'choose', act: 'bid', grid: true, prompt: 'You have 🪙' + my + '. Bid for control of: ' + gs.dares[gs.round], deadline: gs.deadline, choices: BIDS.map((b) => ({ v: b, label: '🪙' + b, off: b > my })) };
    }
    if (gs.phase === 'pick') {
      if (pid !== gs.winner) return K.wait('Waiting for the auction winner to pick a victim… 😬');
      return { s: 'choose', act: 'pick', prompt: 'Who has to do it?', deadline: gs.deadline, choices: K.others(host, pid).map((p) => ({ v: p.id, label: p.icon + ' ' + p.name })) };
    }
    if (gs.phase === 'decide') {
      if (pid !== gs.victim) return K.wait('Will they do it or pay up?');
      const cost = Math.max(gs.price, 100);
      const ch = [{ v: 'do', label: '😤 Do it (+🪙200)' }];
      if (gs.winner) ch.push({ v: 'dodge', label: '💸 Pay 🪙' + cost + ' to send it back', off: my < cost, note: my < cost ? "You can't afford it" : '' });
      return { s: 'choose', act: 'decide', prompt: gs.dares[gs.round], deadline: gs.deadline, choices: ch };
    }
    if (gs.phase === 'perform') return K.wait(pid === gs.doer ? "It's on you. Do it now! 🎤" : 'Watch and judge.', gs.dares[gs.round]);
    if (gs.phase === 'final') return K.finalView(host, pid);
    return K.wait('Eyes on the TV!');
  }

  PG.registerGame({ id: 'bid', title: 'Bid Your Dignity', tagline: 'Bid coins to make your friends do dares. Or pay to dodge.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
