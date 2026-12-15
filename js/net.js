// Networking: the TV registers its room code with the free public PeerJS broker,
// and each phone opens a direct WebRTC data connection to the TV. No account needed.
// The TV owns the game state and sends it to every phone; phones send actions to the TV.
// Add ?local=1 to the URL to use a same-browser BroadcastChannel instead (for testing).
(function () {
  const params = new URLSearchParams(location.search);
  const LOCAL = params.has('local');
  const PREFIX = 'couchparty-v1-';

  // openRoom(code, onMessage, onStatus, { host }) -> { send(event, payload), close() }
  // onStatus gets: 'SUBSCRIBED' (ready), 'ID_TAKEN' (host: code in use), 'NOT_FOUND' (phone: no such room),
  // 'connecting', or an error string.
  function openRoom(code, onMessage, onStatus, opts) {
    const isHost = !!(opts && opts.host);
    code = code.toUpperCase();
    if (LOCAL) {
      const bc = new BroadcastChannel('ffroom-' + code);
      bc.onmessage = (e) => onMessage(e.data.event, e.data.payload);
      setTimeout(() => onStatus && onStatus('SUBSCRIBED'), 0);
      return { send(event, payload) { bc.postMessage({ event, payload }); }, close() { bc.close(); } };
    }
    return isHost ? openHost(code, onMessage, onStatus) : openPlayer(code, onMessage, onStatus);
  }

  function openHost(code, onMessage, onStatus) {
    const conns = new Set();
    let closed = false;
    let peer = null;
    let tries = 0;
    function start() {
      peer = new Peer(PREFIX + code, { debug: 0 });
      peer.on('open', () => { tries = 0; onStatus('SUBSCRIBED'); });
      peer.on('connection', (c) => {
        c.on('open', () => conns.add(c));
        c.on('data', (d) => d && onMessage(d.event, d.payload));
        c.on('close', () => conns.delete(c));
        c.on('error', () => conns.delete(c));
      });
      peer.on('disconnected', () => { if (!closed) { onStatus('connecting'); setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 1500); } });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          // After a reload the old registration can linger for a few seconds.
          if (++tries <= 4) { peer.destroy(); setTimeout(start, 3000); onStatus('connecting'); }
          else onStatus('ID_TAKEN');
        } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
          onStatus(err.type);
        }
      });
    }
    start();
    return {
      send(event, payload) { conns.forEach((c) => { try { c.send({ event, payload }); } catch (e) { /* dropped */ } }); },
      close() { closed = true; peer && peer.destroy(); },
    };
  }

  function openPlayer(code, onMessage, onStatus) {
    let closed = false;
    let conn = null;
    const queue = [];
    const peer = new Peer({ debug: 0 });
    function connect() {
      if (closed || peer.destroyed) return;
      conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
      conn.on('open', () => {
        onStatus('SUBSCRIBED');
        while (queue.length) conn.send(queue.shift());
      });
      conn.on('data', (d) => d && onMessage(d.event, d.payload));
      conn.on('close', () => { if (!closed) { onStatus('connecting'); setTimeout(connect, 2000); } });
    }
    peer.on('open', connect);
    peer.on('disconnected', () => { if (!closed) setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 1500); });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') { onStatus('NOT_FOUND'); if (!closed) setTimeout(connect, 3000); }
      else onStatus(err.type);
    });
    return {
      send(event, payload) {
        const m = { event, payload };
        if (conn && conn.open) conn.send(m); else { queue.push(m); if (queue.length > 20) queue.shift(); }
      },
      close() { closed = true; peer.destroy(); },
    };
  }

  window.Net = { openRoom, LOCAL };
})();
