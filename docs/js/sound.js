// Tiny synthesized sound effects (no audio files needed).
(function () {
  let ctx = null;
  function unlock() {
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { /* no audio */ }
  }
  function tone(freq, start, dur, type, vol) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, ctx.currentTime + start);
    g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, ctx.currentTime + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(ctx.currentTime + start);
    o.stop(ctx.currentTime + start + dur + 0.05);
  }
  const SOUNDS = {
    join: () => { tone(660, 0, 0.12, 'triangle'); tone(990, 0.1, 0.18, 'triangle'); },
    start: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.25, 'square', 0.12)),
    submit: () => tone(880, 0, 0.1, 'triangle', 0.15),
    phase: () => { tone(392, 0, 0.15, 'sawtooth', 0.08); tone(587, 0.12, 0.25, 'sawtooth', 0.08); },
    fooled: () => { tone(300, 0, 0.18, 'square', 0.1); tone(220, 0.16, 0.3, 'square', 0.1); },
    truth: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.3, 'triangle', 0.15)),
    nobody: () => tone(180, 0, 0.4, 'sawtooth', 0.08),
    win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.14, 0.35, 'square', 0.1)),
    tick: () => tone(1200, 0, 0.05, 'square', 0.05),
  };
  function play(name) {
    unlock();
    if (!ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
    try { SOUNDS[name](); } catch (e) { /* ignore */ }
  }
  window.Sound = { play, unlock };
})();
