// Shared helpers and the game registry used by both the TV and the phones.
(function () {
  const COLORS = ['#ff5d73', '#ffb547', '#ffe14d', '#5ee38f', '#4dd8ff', '#7d8bff', '#d77dff', '#ff8ad8'];
  const ICONS = ['🦊', '🐙', '🦄', '🐸', '🐧', '🦖', '🐝', '🦉'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  const NUMS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fifteen: '15', twenty: '20', hundred: '100' };
  // Loose form of an answer, used to catch players who type the real answer or a duplicate.
  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !['a', 'an', 'the', 'of', 'its', 'their', 'his', 'her'].includes(w))
      .map((w) => NUMS[w] || w)
      .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
      .join(' ')
      .trim();
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function uid() {
    return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
  function roomCode() {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
    return c;
  }

  // Games register themselves here. See js/games/README.md for the interface.
  const Games = { list: [], byId: {} };
  function registerGame(g) { Games.list.push(g); Games.byId[g.id] = g; }

  window.PG = { COLORS, ICONS, esc, norm, shuffle, uid, roomCode, Games, registerGame };
})();
