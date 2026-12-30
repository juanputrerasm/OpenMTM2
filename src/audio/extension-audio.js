/*
  The sounds imported mutators make for a race's trucks (docs/EXTENSIONS.md, "Imported extensions": `effects`). The
  simulation worker sends them with a reply that moved on (worker/imported-mutators.js `effects`): loops, each kept for as long
  as the script asks for it, and sounds played once. The player's truck is heard unpositioned, the others where they are, and
  none past `AUDIBLE_FT`, as their own sounds are (audio/truck-audio.js).
*/
import { AUDIBLE_FT } from "./truck-audio.js";

export function createExtensionAudio(audio, { count, player = 0 }) {
  /** For each truck its loops by name, `{ voice, gain, rate, ended }`, `voice` once it has started. */
  const loops = Array.from({ length: count }, () => new Map());
  let muted = false, disposed = false;
  function end(i, name) {
    const loop = loops[i].get(name);
    if (!loop) return;
    loop.ended = true;
    loop.voice?.stop();
    loops[i].delete(name);
  }
  const endAll = () => loops.forEach((mine, i) => [...mine.keys()].forEach((name) => end(i, name)));
  return {
    /** What a reply's scripts ask for: a list by truck, null for one with none. `places` are where the trucks are heard, feet. */
    take(effects, places, listener) {
      if (muted || disposed) return;
      loops.forEach((mine, i) => {
        const near = i === player || (places[i] && Math.hypot(places[i][0] - listener[0], places[i][2] - listener[2]) < AUDIBLE_FT);
        const own = near ? effects[i] : null, wanted = new Set(own?.loops.map(([name]) => name));
        for (const name of [...mine.keys()]) if (!wanted.has(name)) end(i, name);
        const position = i === player ? null : places[i];
        for (const [name, gain, rate] of own?.loops ?? []) {
          const loop = mine.get(name);
          if (loop) {
            loop.gain = gain; loop.rate = rate;
            loop.voice?.setGain(gain);
            loop.voice?.setRate(rate);
            continue;
          }
          const made = { voice: null, gain, rate, ended: false };
          mine.set(name, made);
          audio.play(name, { loop: true, gain, rate, position }).then((voice) => {
            if (made.ended || disposed) { voice?.stop(); return; }
            made.voice = voice;
            voice?.setGain(made.gain);
            voice?.setRate(made.rate);
          });
        }
        for (const [name, gain, rate] of own?.shots ?? []) audio.play(name, { gain, rate, position });
      });
    },
    /** Once a frame: the loops go with their trucks. */
    follow(places) {
      loops.forEach((mine, i) => { if (i !== player && places[i]) for (const loop of mine.values()) loop.voice?.setPosition(places[i]); });
    },
    setMuted(on) { muted = !!on; if (muted) endAll(); },
    dispose() { disposed = true; endAll(); },
  };
}
