// TICKING BOMB: a category appears. Whoever holds the bomb must type an answer that
// fits (and hasn't been said) to pass it on. The fuse is hidden. When it blows,
// the holder loses a life. Last one standing wins. Bogus answers? Yell at them.
(function () {
  const { esc, norm, shuffle } = PG;
  const LIVES = 3;
  const CATEGORIES = [
    'Things you would find in a bathroom', 'Pizza toppings', 'Excuses for being late', 'Things that are sticky',
    'Words that rhyme with "cake"', 'Famous people named Chris', 'Things you should not say on a first date',
    'Beers or beer brands', 'Cocktails', 'Things in a junk drawer', 'Body parts', 'Fast food chains',
    'Things that smell bad', 'Breakfast foods', 'Pickup lines (just the topic)', 'Things you yell at a TV',
    'Cereal brands', 'Car brands', 'Things you would bring to a desert island', 'Dog breeds',
    'Reasons to break up with someone', 'Things that are red', 'Countries', 'Words that start with "P"',
    'Things you lie about', 'Board games', 'Things at a wedding', 'Disney characters', 'Halloween costumes',
    'Things in a hospital', 'Sports', 'Things you do in the shower', 'Animals that can kill you',
    'Things with wheels', 'Ice cream flavors', 'Things that are hot', 'Superheroes', 'Fruits',
  ];

  function create(host) {
    const gs = { cats: K.pick(CATEGORIES, 12, 'bomb'), round: 0 };
    host.players.forEach((p) => (p.score = LIVES));
    start(host, gs);
    return gs;
  }
  const alive = (host) => host.players.filter((p) => p.score > 0);

  function start(host, gs) {
    const live = alive(host);
    gs.used = []; gs.said = []; gs.err = {}; gs.gains = {};
    gs.holder = shuffle(live.map((p) => p.id))[0];
    gs.fuse = null;
    K.phase(host, gs, 'ready', 4000); host.sound('phase');
  }
  function passTo(host, gs) {
    const live = alive(host).filter((p) => p.id !== gs.holder && host.isConnected(p));
    const pool = live.length ? live : alive(host).filter((p) => p.id !== gs.holder);
    if (pool.length) gs.holder = shuffle(pool.map((p) => p.id))[0];
  }

  function tick(host, gs, now) {
    if (gs.phase === 'ready' && K.late(gs, now)) {
      gs.fuse = now + (20000 + Math.random() * 30000) / (host.speed || 1); // hidden: 20 to 50 seconds
      K.phase(host, gs, 'live', null); host.update();
    } else if (gs.phase === 'live') {
      // A disconnected holder can't play: pass for them.
      const h = K.player(host, gs.holder);
      if (h && !host.isConnected(h)) { passTo(host, gs); host.update(); }
      if (now >= gs.fuse) {
        const p = K.player(host, gs.holder);
        if (p) p.score = Math.max(0, p.score - 1);
        gs.boom = gs.holder;
        K.phase(host, gs, 'boom', 6000); host.sound('fooled'); host.update();
      } else if (Math.floor((gs.fuse - now) / 1000) !== gs.lastBeep) {
        gs.lastBeep = Math.floor((gs.fuse - now) / 1000);
        host.sound('tick');
      }
    } else if (gs.phase === 'boom' && K.late(gs, now)) {
      if (alive(host).length <= 1 || gs.round >= gs.cats.length - 1) { K.phase(host, gs, 'final', null); host.sound('win'); }
      else { gs.round++; start(host, gs); }
      host.update();
    }
  }

  function action(host, gs, pid, a) {
    if (gs.phase !== 'live' || a.t !== 'answer' || pid !== gs.holder) return;
    const text = String(a.text || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const n = norm(text);
    const bump = (msg) => { const e = gs.err[pid] || { n: 0 }; gs.err[pid] = { msg, n: e.n + 1 }; };
    if (n.length < 2) return bump('Too short!');
    if (gs.used.includes(n)) return bump('Already said! Think of another!');
    gs.used.push(n);
    gs.said.unshift({ id: pid, text });
    gs.said = gs.said.slice(0, 6);
    delete gs.err[pid];
    passTo(host, gs);
    host.sound('submit');
  }

  function livesHtml(n) { return '❤️'.repeat(n) + '🖤'.repeat(Math.max(0, LIVES - n)); }

  function renderTV(host, gs) {
    const head = K.head('TICKING BOMB', 'Category ' + (gs.round + 1));
    const players = '<div class="chips">' + host.players.map((p) => host.playerChip(p, '<span class="lives">' + livesHtml(p.score) + '</span>')).join('') + '</div>';
    if (gs.phase === 'ready') return K.screen('write', head + '<div class="intro-sub">Next category:</div>' + K.big(gs.cats[gs.round]) + '<div class="bomb pop">💣</div>' + K.instr('Type an answer that fits to pass the bomb. Don\'t repeat answers.') + players);
    if (gs.phase === 'live') {
      const h = K.player(host, gs.holder);
      const said = gs.said.map((s, i) => '<div class="said" style="opacity:' + (1 - i * 0.14) + '">' + esc(s.text) + '</div>').join('');
      return K.screen('write bomb-live', head + K.big(gs.cats[gs.round]) +
        '<div class="bomb shake">💣</div><div class="holder">' + (h ? host.playerChip(h) : '') + ' has the bomb!</div><div class="said-list">' + said + '</div>' + players);
    }
    if (gs.phase === 'boom') {
      const p = K.player(host, gs.boom);
      return K.screen('reveal', head + '<div class="boom pop">💥 BOOM 💥</div><div class="accused">' + (p ? host.playerChip(p) : '') + '</div>' + K.instr(p && p.score === 0 ? '<b>' + esc(p.name) + '</b> is OUT!' : 'Lost a life!') + players);
    }
    const sorted = host.players.slice().sort((a, b) => b.score - a.score);
    return K.screen('final', head + '<div class="winner pop"><div class="crown">👑</div>' + esc(sorted[0].name) + ' survives!</div>' + players + K.instr(esc(host.players[0].name) + ' (VIP): play again or pick another game on your phone.'));
  }

  function playerView(host, gs, pid) {
    const me = K.player(host, pid);
    if (gs.phase === 'final') return K.finalView(host, pid);
    if (me && me.score <= 0) return K.wait("You're out! 💀 Heckle the others.", '', );
    if (gs.phase === 'live') {
      if (pid === gs.holder) {
        const e = gs.err[pid];
        return { s: 'write', act: 'answer', prompt: '💣 ' + gs.cats[gs.round], id: 'bomb' + gs.round + '-' + gs.used.length, ph: 'Quick! Type an answer', max: 40, btn: 'Pass it!', err: e ? e.msg : '', errN: e ? e.n : 0 };
      }
      const h = K.player(host, gs.holder);
      return { s: 'wait', emoji: '😰', msg: (h ? h.name : 'Someone') + ' has the bomb…', sub: 'Get ready. It could come to you next. Category: ' + gs.cats[gs.round] };
    }
    if (gs.phase === 'boom') return K.wait(gs.boom === pid ? '💥 It blew up on you!' : 'Phew!');
    return K.wait('Category: ' + gs.cats[gs.round], 'Get ready…');
  }

  PG.registerGame({ id: 'bomb', title: 'Ticking Bomb', tagline: 'Name something in the category before the bomb goes off.', minPlayers: 3, create, action, tick, renderTV, playerView, renderPhone: K.renderPhone });
})();
