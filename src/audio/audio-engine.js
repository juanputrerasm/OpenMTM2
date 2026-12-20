/*
  Sound in the browser: one Web Audio graph for the game, with master, effects and music
  volumes on separate channels, a sample cache fed by the asset worker (`SOUND\*.WAV`, or an `.OGG` or `.MP3` that replaces one
  (worker/sound-file.js), with their `.KLP` loop points), looping and one-shot voices, and positioned voices for the other trucks and the world.

  Positions are game feet; the scene mirrors z, so a position's z is negated for the listener.
  The audio context starts suspended until the page has had a click or key, and `resume` is
  safe to call as often as wanted.
*/
import { ECHO_MAX_DELAY_S, UNDERWATER_MASTER, attenuation, cullVoices, loopSeconds } from "../game/sound-model.js";

/** The effects sit under the music by this much, so the many voices of a race do not bury it. */
const EFFECTS_TRIM = 0.5;
const MUSIC_TRIM = 1.4;
/** A one-shot later than this after it was asked for is stale (its sample was not loaded yet). */
const STALE_ONE_SHOT_S = 0.25;
const MAX_SAME_ONE_SHOT = 3, MIN_REPEAT_S = 0.08;

export function createAudio(assets, volumes = {}) {
  const AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!AudioContextClass) return createSilentAudio();
  const ctx = new AudioContextClass();
  const master = ctx.createGain(), effects = ctx.createGain(), music = ctx.createGain(), commentary = ctx.createGain();
  /*
    Effects and music are separate channels. The effects' compressor keeps many loud voices from clipping, and squeezes
    only them: a crash or a pile of trucks no longer pulls the music down with them, as one compressor over the whole
    mix did. The music and the voice reach the master past it; the last stage only catches the sum's peaks.
  */
  const effectsLimiter = ctx.createDynamicsCompressor();
  effectsLimiter.threshold.value = -12; effectsLimiter.knee.value = 10; effectsLimiter.ratio.value = 6; effectsLimiter.attack.value = 0.003; effectsLimiter.release.value = 0.25;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2; limiter.knee.value = 2; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
  effects.connect(effectsLimiter);
  effectsLimiter.connect(master);
  music.connect(master);
  commentary.connect(master);
  master.connect(limiter);
  // A tap on the mix for the DANCE code's oscilloscope: made the first time it is asked for.
  let scope = null;
  const waveform = (out) => {
    if (!scope) { scope = ctx.createAnalyser(); scope.fftSize = 1024; master.connect(scope); }
    scope.getByteTimeDomainData(out);
    return out;
  };
  limiter.connect(ctx.destination);
  /*
    Community Patch 3's "Commentary from Center" (`[Sound] centreCommentary`, on by default): on a surround output the
    announcer comes from the centre speaker. A mono signal mixed into a 5.1 output goes to its centre channel (Web Audio's
    "speakers" up-mix), so the voice is folded to mono and sent there, at the master's level, beside the stereo mix,
    which keeps to the front left and right. A stereo output keeps it as before: unpositioned, so centred anyway.
  */
  const centre = ctx.createGain();
  centre.channelCount = 1; centre.channelCountMode = "explicit"; centre.channelInterpretation = "speakers";
  let centred = false;
  function routeCommentary(on) {
    const want = !!on && (ctx.destination.maxChannelCount ?? 2) >= 6;
    if (want === centred) return;
    try { commentary.disconnect(); } catch { /* not connected */ }
    if (want) {
      try { ctx.destination.channelCount = 6; ctx.destination.channelInterpretation = "speakers"; } catch { /* left as it is */ }
      commentary.connect(centre);
      centre.connect(ctx.destination);
    } else {
      try { centre.disconnect(); } catch { /* not connected */ }
      commentary.connect(master);
    }
    centred = want;
  }
  const buffers = new Map();
  let active = 0;
  let ducked = false, currentVolumes = {};
  // The mixer (game/sound-model.js): positioned voices fade with distance over the audible range, and only the loudest 16
  // effects sound. The music and the voice are not among them: no number of effects takes their place.
  const live = new Set();
  // Once the race feeds the listener every frame, `mix` alone sets each voice's gain; a direct write would undo its fades.
  let mixing = false;
  const shots = new Map();
  // What was started lately, for finding a sound that plays more than it should: `recentPlays()` and `playCounts()` below.
  const playLog = [], counts = new Map();
  let range = 1000;
  const listenerFeet = [0, 0, 0];
  /*
    Nothing is written to the graph's parameters while the context is not running: before the page's first click or key,
    or when the browser suspends or interrupts it. No such write is used up then. Chrome keeps each one as an event at the
    stopped clock, and a race writes every voice's place, pitch and level and the listener's every frame, so the lists
    grow without end and every write takes longer than the last: a race on Cape Hatteras went from 165 to 57 frames a
    second over seven minutes, and hitched on a slower machine. A voice keeps what it was last asked for meanwhile
    (`held`), and it is written once the context runs again; the mixer and the listener write afresh on the next frame.
  */
  const running = () => ctx.state === "running";
  const held = new Set();
  ctx.addEventListener?.("statechange", () => {
    if (!running()) return;
    for (const sync of held) sync();
    held.clear();
  });
  const levelOf = (rec) => {
    if (!rec.position) return rec.base;
    const d = Math.hypot(rec.position[0] - listenerFeet[0], rec.position[1] - listenerFeet[1], rec.position[2] - listenerFeet[2]);
    // A voice's hearing (a Community Patch 4 waterfall's, 1..2: CP4_EXE_ANALYSIS.md 12.7) stretches the fade,
    // 1 - sqrt(d) / (sqrt(range) * hearing), and the sound still ends at the range.
    const hearing = rec.hearing ?? 1;
    return d >= range ? 0 : rec.base * attenuation(d, range * hearing * hearing);
  };
  function mix() {
    if (!running()) return;
    const recs =[...live].filter((rec) => !rec.stopped);
    const levels = recs.map(levelOf);
    const keep = cullVoices(levels, undefined, recs.map((rec) => rec.kept));
    const now = ctx.currentTime;
    recs.forEach((rec, i) => {
      rec.kept = keep[i];
      rec.volume.gain.setTargetAtTime(keep[i] ? levels[i] : 0, now, 0.04);
    });
  }

  /**
   * The decoded sample (and its loop region in seconds, or null) for a name; null when the install lacks it. An OGG or
   * MP3 that replaces the WAV (worker/sound-file.js) and that this browser cannot decode gives way to the game's WAV.
   */
  function sample(name) {
    const key = String(name).toUpperCase().replace(/^.*[\\/]/, "").replace(/\.(WAV|MP3|OGG)$/, "");
    if (!buffers.has(key)) {
      const decode = async (data) => {
        const buffer = await ctx.decodeAudioData(data.bytes);
        // A header-only WAV (Shenandoah's SHENANDO.WAV has an empty data chunk) decodes to no frames: there is no
        // sound to play or loop, so treat it as missing.
        if (!buffer || buffer.length === 0 || !(buffer.duration > 0)) return null;
        return { buffer, loop: loopSeconds(data.klp, buffer.duration, data.sourceRate, buffer.sampleRate) };
      };
      buffers.set(key, assets.call("sound", { name: key }).then(async (data) => {
        if (!data) return null;
        try {
          const primary = await decode(data);
          if (primary || data.format === "wav") return primary;
        } catch (error) {
          if (data.format === "wav") throw error;
        }
        const wav = await assets.call("sound", { name: key, only: "WAV" });
        return wav ? decode(wav) : null;
      }).catch(() => null));
    }
    return buffers.get(key);
  }

  let effectsPaused = false, underwater = false;
  function setVolumes(v) {
    currentVolumes = v;
    const level = (x, fallback) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : fallback);
    master.gain.value = v.muted ? 0 : level(v.master, 1) * (underwater ? UNDERWATER_MASTER : 1);
    centre.gain.value = master.gain.value;
    routeCommentary(v.centreCommentary !== false);
    const effectsLevel = level(v.effects, 1), musicLevel = level(v.music, 0.6);
    // Paused: every sound stops but the music (`setEffectsPaused`).
    effects.gain.value = effectsPaused ? 0 : effectsLevel * EFFECTS_TRIM * (ducked ? 0.35 : 1);
    music.gain.value = Math.min(1.5, musicLevel * MUSIC_TRIM) * (ducked ? 0.25 : 1);
    commentary.gain.value = effectsPaused ? 0 : effectsLevel;
  }
  /** The race is paused or goes on: while paused the effects and the voices are silent and the music plays on. */
  function setEffectsPaused(on) {
    effectsPaused = !!on;
    setVolumes(currentVolumes);
  }
  function setDucking(on) {
    ducked = !!on;
    setVolumes(currentVolumes);
  }
  /** The listener goes under water or comes up: the master level drops to UNDERWATER_MASTER and back (0x41bbd0). */
  function setUnderwater(on) {
    if (underwater === !!on) return;
    underwater = !!on;
    setVolumes(currentVolumes);
  }
  setVolumes(volumes);

  /**
   * Start a sample. Options: `gain`, `rate`, `loop` (use its loop points), `position` ([x, y, z]
   * feet; unpositioned when absent), `bus` ("effects", "music" or "commentary"), `randomStart`, `hearing` (a positioned
   * voice heard further into the range, 1..2).
   * Resolves to a
   * voice `{ setGain, setRate, setPosition, stop }`, or null when the sample is missing.
   */
  async function play(name, { gain = 1, rate = 1, loop = false, position = null, bus = "effects", randomStart = false, hearing = 1, echo = null } = {}) {
    // A one-shot is not started again at once, nor more than three at a time (the mixer's own limit is 16 in all).
    const key = String(name).toUpperCase();
    const guarded = !loop && bus === "effects";
    if (guarded) {
      const now = ctx.currentTime;
      const mine = (shots.get(key) ?? []).filter((shot) => shot.end > now);
      shots.set(key, mine);
      if (mine.length >= MAX_SAME_ONE_SHOT || (mine.length && now - mine[mine.length - 1].start < MIN_REPEAT_S)) return null;
    }
    const asked = ctx.currentTime;
    const data = await sample(name);
    if (!data) return null;
    // A one-shot whose sample was still loading is dropped, not played late: the moment it belonged to has passed
    // (the sample is in memory for the next time).
    if (!loop && bus === "effects" && ctx.currentTime - asked > STALE_ONE_SHOT_S) return null;
    playLog.push({ t: +ctx.currentTime.toFixed(2), name: key, loop, positioned: !!position, bus });
    if (playLog.length > 80) playLog.shift();
    counts.set(key, (counts.get(key) ?? 0) + 1);
    const source = ctx.createBufferSource();
    source.buffer = data.buffer;
    source.playbackRate.value = rate;
    if (guarded) shots.get(key)?.push({ start: ctx.currentTime, end: ctx.currentTime + data.buffer.duration / rate });
    const volume = ctx.createGain();
    const rec = { name: key, loop, base: gain, position: position ? [...position] : null, hearing, volume, stopped: false, startedAt: ctx.currentTime, mixed: bus === "effects" };
    volume.gain.value = levelOf(rec);
    let panner = null;
    source.connect(volume);
    const out = bus === "music" ? music : bus === "commentary" ? commentary : effects;
    if (position) {
      panner = ctx.createPanner();
      panner.panningModel = "equalpower";
      // Only the direction: the distance fade is the mixer's own (above).
      panner.distanceModel = "linear";
      panner.refDistance = 1;
      panner.maxDistance = 1e9;
      panner.rolloffFactor = 0;
      panner.positionX.value = position[0];
      panner.positionY.value = position[1];
      panner.positionZ.value = -position[2];
      volume.connect(panner);
      panner.connect(bus === "music" ? music : bus === "commentary" ? commentary : effects);
    } else {
      volume.connect(bus === "music" ? music : bus === "commentary" ? commentary : effects);
    }
    let offset = 0;
    if (loop) {
      source.loop = true;
      if (data.loop) { source.loopStart = data.loop.start; source.loopEnd = data.loop.end; }
      if (randomStart) {
        // Inside the loop, as the game starts its engine samples (a start in the attack would replay it).
        const from = data.loop?.start ?? 0, to = data.loop?.end ?? data.buffer.duration;
        offset = from + Math.random() * (to - from);
      }
    }
    let stopped = false;
    active++;
    const done = new Promise((resolve) => { source.onended = () => { stopped = true; rec.stopped = true; live.delete(rec); active--; resolve(); }; });
    if (rec.mixed) live.add(rec);
    source.start(0, offset);
    // What the voice was last asked for, written now while the context runs, else once it runs again (`held`).
    let wantRate = rate;
    const sync = () => {
      if (stopped) return;
      source.playbackRate.value = wantRate;
      if (!mixing || !rec.mixed) volume.gain.value = levelOf(rec);
      if (panner && rec.position) {
        panner.positionX.value = rec.position[0]; panner.positionY.value = rec.position[1]; panner.positionZ.value = -rec.position[2];
      }
    };
    const write = (now) => { if (running()) now(); else held.add(sync); };
    /*
      The echo (game/sound-model.js `echoTaps`; MONSTER_EXE_ANALYSIS.md 12, "Echo under cover"): each tap the voice
      again, delayed, at its share of the voice's level, the result held to 1 as the game's mixer holds it. Its nodes
      are made the first time a tap is asked for and kept, silent, while none is.
    */
    const taps = [];
    const setEcho = (list) => {
      const want = list ?? [];
      if (!want.length && !taps.length) return;
      const level = levelOf(rec);
      for (let i = 0; i < Math.max(want.length, taps.length); i++) {
        const tap = want[i];
        if (!taps[i]) {
          if (!tap) continue;
          const delay = ctx.createDelay(ECHO_MAX_DELAY_S), share = ctx.createGain();
          volume.connect(delay);
          delay.connect(share);
          share.connect(panner ?? out);
          taps[i] = { delay, share };
        }
        const on = tap && tap.gain > 0 && tap.delayS <= ECHO_MAX_DELAY_S;
        if (on) taps[i].delay.delayTime.value = tap.delayS;
        taps[i].share.gain.value = on ? (level > 0 ? Math.min(tap.gain, 1 / level) : tap.gain) : 0;
      }
    };
    if (echo?.length) setEcho(echo);
    return {
      done,
      get stopped() { return stopped; },
      setGain: (g) => { rec.base = g; if (!mixing || !rec.mixed) write(() => { volume.gain.value = levelOf(rec); }); },
      setRate: (r) => { wantRate = r; write(() => { source.playbackRate.value = r; }); },
      setPosition: (p) => {
        if (!panner) return;
        rec.position = [p[0], p[1], p[2]];
        write(() => { panner.positionX.value = p[0]; panner.positionY.value = p[1]; panner.positionZ.value = -p[2]; });
      },
      setEcho: (list) => { if (!stopped) write(() => setEcho(list)); },
      stop: () => { if (!stopped) { try { source.stop(); } catch { /* already stopped */ } } stopped = true; rec.stopped = true; live.delete(rec); held.delete(sync); },
    };
  }

  /**
   * Play a buffer made here (the announcer's phrase, its clips joined end to end, as the game assembles them; the
   * jukebox's music) once on a bus, unpositioned, from `offset` seconds in. Returns a voice `{ done, stopped, stop }`.
   */
  function playBuffer(buffer, { gain = 1, bus = "commentary", offset = 0 } = {}) {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const volume = ctx.createGain();
    volume.gain.value = gain;
    source.connect(volume);
    volume.connect(bus === "music" ? music : bus === "commentary" ? commentary : effects);
    let stopped = false;
    active++;
    const done = new Promise((resolve) => { source.onended = () => { if (!stopped) active--; stopped = true; resolve(); }; });
    source.start(0, Math.max(0, Math.min(offset, buffer.duration)));
    return {
      done,
      get stopped() { return stopped; },
      stop: () => { if (!stopped) { try { source.stop(); } catch { /* done */ } active--; } stopped = true; },
    };
  }

  /** A tracker module's rendered PCM looped as music (or as the bus given); resolves like `play`. */
  async function playMod(name, { gain = 1, bus = "music" } = {}) {
    const data = await assets.call("mod", { name }).catch(() => null);
    if (!data || !data.left?.length || !data.right?.length || !(data.sampleRate > 0)) return null;
    const buffer = ctx.createBuffer(2, data.left.length, data.sampleRate);
    buffer.copyToChannel(data.left, 0);
    buffer.copyToChannel(data.right, 1);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = data.loopStartFrame / data.sampleRate;
    source.loopEnd = buffer.duration;
    const volume = ctx.createGain();
    volume.gain.value = gain;
    source.connect(volume);
    volume.connect(bus === "music" ? music : effects);
    source.start();
    active++;
    let stopped = false;
    return { get stopped() { return stopped; }, setGain: (g) => { volume.gain.value = g; }, stop: () => { if (!stopped) { try { source.stop(); } catch { /* done */ } active--; } stopped = true; } };
  }

  /** Place the listener: the camera's position in the scene and its forward and up directions. */
  function setListener(position, forward, up) {
    mixing = true;
    listenerFeet[0] = position.x; listenerFeet[1] = position.y; listenerFeet[2] = -position.z;
    mix();
    const l = ctx.listener;
    if (l.positionX && running()) {
      l.positionX.value = position.x; l.positionY.value = position.y; l.positionZ.value = position.z;
      l.forwardX.value = forward.x; l.forwardY.value = forward.y; l.forwardZ.value = forward.z;
      l.upX.value = up.x; l.upY.value = up.y; l.upZ.value = up.z;
    }
  }

  const api = {
    /** Load samples ahead of their first use, so a one-shot plays the moment it is asked for. */
    preload(names) { for (const name of names) if (name) sample(name); },
    /** Forget every decoded sample, so the next play reads it from the worker again (the POD manager). */
    clearSamples() { buffers.clear(); },
    context: ctx, sample, play, playBuffer, playMod, setVolumes, setDucking, setListener,
    /** The mix as it sounds now: `out` (a Uint8Array of up to 1024) filled with samples, 128 the silence. */
    waveform,
    /** The audible range in feet, which the weather sets (`soundRange`). */
    setRange(feet) { range = feet; },
    /** For tests and debugging: the context state, the samples asked for and the voices playing. */
    stats: () => ({ state: ctx.state, samples: buffers.size, sampleNames: [...buffers.keys()], voices: active }),
    /** For debugging: the last 80 sounds started, and how many times each name has been started. */
    recentPlays: () => [...playLog],
    playCounts: () => Object.fromEntries([...counts].sort((a, b) => b[1] - a[1])),
    /** For debugging: every effect voice with its base gain, its mixed level and whether the mixer keeps it. */
    voiceReport() {
      const recs = [...live].filter((r) => !r.stopped), levels = recs.map(levelOf), keep = cullVoices(levels, undefined, recs.map((r) => r.kept));
      return recs.map((r, i) => ({ name: r.name, loop: r.loop, ageSeconds: +(ctx.currentTime - r.startedAt).toFixed(1), base: +r.base.toFixed(2), positioned: !!r.position, level: +levels[i].toFixed(3), mixed: keep[i] }));
    },
    resume: () => (ctx.state === "suspended" ? ctx.resume().catch(() => {}) : Promise.resolve()),
    suspend: () => ctx.suspend().catch(() => {}),
    setEffectsPaused,
    setUnderwater,
    dispose: () => ctx.close().catch(() => {}),
    /**
     * The same mixer for one user, such as a race: `stopAll()` stops every sound it started, loops and one-shots alike,
     * and any still loading, so nothing it started plays on in the menus after it.
     */
    scoped() {
      const started = new Set();
      let closed = false;
      const track = (promise) => {
        started.add(promise);
        promise.then((voice) => {
          if (closed) voice?.stop();
          else voice?.done?.then(() => started.delete(promise));
        });
        return promise;
      };
      return {
        ...api,
        play: (name, options) => (closed ? Promise.resolve(null) : track(play(name, options))),
        playMod: (name, options) => (closed ? Promise.resolve(null) : track(playMod(name, options))),
        stopAll() {
          closed = true;
          for (const promise of started) promise.then((voice) => voice?.stop());
          started.clear();
        },
      };
    },
  };
  return api;
}

/** The same interface with no output, for browsers without Web Audio and for tests. */
export function createSilentAudio() {
  const voice = { done: Promise.resolve(), stopped: true, setGain() {}, setRate() {}, setPosition() {}, setEcho() {}, stop() {} };
  return {
    context: null, stats: () => ({ state: "none", samples: 0, sampleNames: [], voices: 0 }), sample: async () => null, preload() {}, clearSamples() {}, play: async () => voice, playBuffer: () => voice, playMod: async () => voice, setVolumes() {}, setListener() {}, setRange() {},
    setDucking() {}, setEffectsPaused() {}, setUnderwater() {}, waveform: (out) => out.fill(128), resume: async () => {}, suspend: async () => {}, dispose: async () => {},
    scoped() { return { ...this, stopAll() {} }; },
  };
}
