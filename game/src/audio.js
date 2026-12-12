// Synthesized sound, no audio files: a soft ambient pad under the maze and
// small voiced effects — shard chimes, key clicks, door groans, Warden
// stings, thorn snaps and the gate's opening chord. Everything is oscillators
// and filtered noise through one master gain; M mutes.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let padNodes = null;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    startAmbientPad();
    return true;
  }

  // Two detuned triangle waves through a slow-breathing lowpass: the sound
  // of a hedge maze at night.
  function startAmbientPad() {
    const gain = ctx.createGain();
    gain.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 190;
    lfo.connect(lfoGain).connect(filter.frequency);
    for (const freq of [110, 164.8, 220.5]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.connect(filter);
      osc.start();
    }
    filter.connect(gain).connect(master);
    lfo.start();
    padNodes = { gain, filter };
  }

  function tone(freq, { type = 'sine', dur = 0.25, vol = 0.2, slideTo = null, delay = 0 } = {}) {
    if (!ctx) return;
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

  function noiseBurst({ dur = 0.18, vol = 0.16, freq = 900, delay = 0 } = {}) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    source.connect(filter).connect(gain).connect(master);
    source.start(t0);
  }

  const VOICES = {
    step: () => noiseBurst({ dur: 0.05, vol: 0.025, freq: 420 }),
    shard: () => { tone(1318, { dur: 0.5, vol: 0.16 }); tone(1975, { dur: 0.65, vol: 0.12, delay: 0.07 }); },
    key: () => { tone(2093, { type: 'square', dur: 0.09, vol: 0.05 }); tone(1568, { type: 'square', dur: 0.14, vol: 0.05, delay: 0.08 }); },
    flask: () => tone(523, { dur: 0.35, vol: 0.13, slideTo: 784 }),
    door: () => { noiseBurst({ dur: 0.5, vol: 0.12, freq: 240 }); tone(98, { type: 'sawtooth', dur: 0.55, vol: 0.07, slideTo: 73 }); },
    locked: () => { tone(196, { type: 'square', dur: 0.1, vol: 0.06 }); tone(185, { type: 'square', dur: 0.12, vol: 0.06, delay: 0.11 }); },
    sealed: () => tone(262, { type: 'triangle', dur: 0.4, vol: 0.12, slideTo: 233 }),
    thorn: () => noiseBurst({ dur: 0.14, vol: 0.14, freq: 2400 }),
    alert: () => tone(880, { type: 'sawtooth', dur: 0.3, vol: 0.07, slideTo: 1175 }),
    hit: () => { tone(220, { type: 'sawtooth', dur: 0.45, vol: 0.16, slideTo: 82 }); noiseBurst({ dur: 0.3, vol: 0.12, freq: 600 }); },
    unseal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, { dur: 0.8, vol: 0.13, delay: i * 0.11 })),
    gate: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', dur: 1.1, vol: 0.14, delay: i * 0.13 })),
    descend: () => tone(330, { type: 'triangle', dur: 0.7, vol: 0.13, slideTo: 165 }),
    start: () => { tone(440, { type: 'triangle', dur: 0.4, vol: 0.12 }); tone(659, { type: 'triangle', dur: 0.55, vol: 0.12, delay: 0.12 }); },
  };

  return {
    unlock() { ensureContext(); },
    play(eventName) {
      if (!ctx || muted) return;
      VOICES[eventName]?.();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() { return muted; },
    get padNodes() { return padNodes; },
  };
}
