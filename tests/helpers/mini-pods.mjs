// Small real archives that together hold what the game needs to run (src/install/game-content.js).
import { writePod1 } from "../../src/vendor/openphotex/pod/write.js";

const pod = (...names) => writePod1("", names.map((name) => ({ name, data: new Uint8Array([1, 2, 3, 4]) })));

export const MINI_STARTUP = pod("DATA\\SUN.TXT", "MODELS\\GARAGE.BIN");
export const MINI_SOUND = pod("SOUND\\ACCEL3B.WAV");
export const MINI_TRUCKS = pod("TRUCK\\BIGFOOT.TRK", "MODELS\\AXLE3.BIN");
export const MINI_OTHER = pod("DATA\\OTHER.TXT");
