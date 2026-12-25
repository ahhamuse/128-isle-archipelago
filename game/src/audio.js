// audio.js — a tiny synthesized soundscape: waves, gulls, chimes, beacon fire.
// No audio files; everything is WebAudio oscillators and filtered noise.

export function makeAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startWaves();
    return true;
  }

  function startWaves() {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.028;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(master);
    src.start();
    lfo.start();
  }

  function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (muted || !ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; },
    get muted() { return muted; },
    swing() { tone(620, 0.14, 'triangle', 0.07, 180); },
    bonk() { tone(190, 0.16, 'square', 0.1, 90); tone(880, 0.22, 'sine', 0.12, null, 0.03); },
    hurt() { tone(320, 0.24, 'sawtooth', 0.1, 140); },
    shard() { tone(1175, 0.3, 'sine', 0.13); tone(1760, 0.42, 'sine', 0.1, null, 0.07); },
    chest() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.34, 'triangle', 0.13, null, i * 0.08)); },
    beacon() {
      [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.9, 'sine', 0.14, null, i * 0.13));
      tone(196, 1.6, 'triangle', 0.12);
    },
    chart() { tone(784, 0.3, 'triangle', 0.1); tone(988, 0.4, 'triangle', 0.1, null, 0.1); },
    splash() { tone(300, 0.2, 'sine', 0.06, 120); },
    sail() { tone(440, 0.4, 'triangle', 0.09, 660); },
    gull() { tone(1350, 0.28, 'sine', 0.035, 950); },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 1.1, 'triangle', 0.13, null, i * 0.16)); },
  };
}
