// Generated from openmtm2-server 0.4.6 protocol/room-messages.js. Do not edit; run its tools/vendor.mjs.
/*
  The online room protocol, version 1 (docs/PROTOCOL.md): what OpenMTM2 and the room server
  (openmtm2d) say to each other over one WebSocket.

  - Text frames hold one JSON object each, with a `type`. A request may carry an `id`; its answer
    is `{ type: "result", id, ... }` or `{ type: "error", id, code, message }`.
  - Binary frames hold truck state (`encodeState` / `decodeState`), 68 bytes, little-endian, or, in a relay room,
    an opaque relay frame (`encodeRelay` / `decodeRelay`) whose first byte is RELAY_TAG (0xC3).

  `checkClient(message)` validates a client's message against the tables below and returns
  `{ ok: true, message }` (unknown fields dropped) or `{ ok: false, code, message }`. The server
  uses it on every frame; a client may use it to test itself.
  Browser and Node; no dependencies.
*/

export const ROOM_PROTOCOL = 1;
/** The WebSocket path on a room server. */
export const ROOM_PATH = "/play";

/** Sizes the server enforces. */
export const LIMITS = Object.freeze({
  playerName: 24, roomName: 40, password: 32, chat: 160, truck: 40, sit: 20, trackName: 80, mode: 32,
  maxPlayers: 16, computers: 15, laps: 99, textFrame: 8192, code: 6, rules: 2048,
});

/** Error codes in `{ type: "error", code }`. */
export const ERROR = Object.freeze({
  BAD_REQUEST: "bad-request", PROTOCOL: "protocol", HELLO_FIRST: "hello-first", NOT_FOUND: "not-found", FULL: "full",
  PASSWORD: "password", NOT_OWNER: "not-owner", STATE: "state", NOT_IN_ROOM: "not-in-room", RATE: "rate-limited",
  LIMIT: "limit", SHUTDOWN: "shutting-down", CAPABILITY: "capability",
});

/** Capabilities a client may declare in `hello.caps`, and the server in its `features`. */
export const CAPS = Object.freeze({
  /** The opaque relay channel (docs/PROTOCOL.md "Relay rooms"), for Community Patch 3 and 4's own game packets. */
  CP3_RELAY: "cp3-relay/1",
  /**
   * The room protocol's own races (state frames, the server's barriers and results, extension modes), declared by
   * OpenMTM2. A client that declares the relay without it (Community Patch 4) races only in relay rooms.
   */
  ROOM_RACE: "room-race/1",
});

/** The server's feature for drag weekends: `settings.weekend`, `start.racers`, a computer truck's `owner`, `profile.lane` and the `pass` and `progress` race events. */
export const WEEKEND_FEATURE = "dragWeekend/1";

/** Whether a client races only over the relay (declared `cp3-relay/1` and not `room-race/1`): relay rooms only. */
export const relayOnly = (caps) => caps.has(CAPS.CP3_RELAY) && !caps.has(CAPS.ROOM_RACE);
/** How many capabilities `hello.caps` may hold, and how long each may be. */
export const CAPS_MAX = 16, CAP_LENGTH = 32;
const CAP_PATTERN = /^[a-z0-9./-]{1,32}$/;

/** WebSocket close codes the server uses (besides 1000 and 1001). */
export const CLOSE = Object.freeze({ PROTOCOL: 4000, BANNED: 4003, KICKED: 4004, RATE: 4008, TOO_MANY: 4009, IDLE: 4010 });

/** Room states. */
export const ROOM_STATE = Object.freeze({ LOBBY: "lobby", LOADING: "loading", RACING: "racing" });

/** Race events a client may send in `{ type: "race", e }`, relayed to the room as `{ type: "race", from, e }`. */
export const RACE_EVENTS = Object.freeze(["positions", "go", "split", "damage", "lights", "horn", "yeehaw", "gone", "mode", "modeTruck", "wheels", "progress", "pass"]);

/** Room codes: six characters from an alphabet without look-alikes. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function roomCode(random = Math.random) {
  let s = "";
  for (let i = 0; i < LIMITS.code; i++) s += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)];
  return s;
}
export const isRoomCode = (s) => typeof s === "string" && s.length === LIMITS.code && [...s].every((c) => CODE_ALPHABET.includes(c));

// ---- Validation ----
// A field spec is [type, ...args, "?"] where a trailing "?" makes it optional.

const str = (min, max, opt) => ["str", min, max, opt];
const int = (min, max, opt) => ["int", min, max, opt];
const num = (min, max, opt) => ["num", min, max, opt];
const bool = (opt) => ["bool", opt];
const obj = (fields, opt) => ["obj", fields, opt];
const list = (item, max, opt) => ["list", item, max, opt];
const any = (opt) => ["any", opt];
/** Any JSON object, kept whole (its size is bounded by the frame's). */
const freeObj = (opt) => ["freeobj", opt];
/** A flat object of rules: names of letters, digits, dots, underscores and hyphens, values text, number or boolean only, LIMITS.rules bytes as JSON at most. */
const rulesObj = (opt) => ["rules", opt];
/** A capability name: 1 to 32 of a to z, 0 to 9, dot, slash, hyphen. */
const cap = () => ["cap"];
const OPT = true;

const TRACK = obj({ sit: str(1, LIMITS.sit), name: str(0, LIMITS.trackName, OPT), crc: int(-1, 0xffffffff) }, OPT);

/** Every message a client may send, by type. */
export const CLIENT_MESSAGES = Object.freeze({
  hello: { protocol: int(1, 0xffff), name: str(1, LIMITS.playerName), client: str(0, 40, OPT), caps: list(cap(), CAPS_MAX, OPT) },
  list: {},
  // `relay`: a relay room (docs/PROTOCOL.md "Relay rooms"); by default when the creator declared CAPS.CP3_RELAY.
  create: { name: str(1, LIMITS.roomName), password: str(0, LIMITS.password, OPT), maxPlayers: int(2, LIMITS.maxPlayers, OPT), public: bool(OPT), classic: bool(OPT), relay: bool(OPT) },
  join: { room: str(1, 16), password: str(0, LIMITS.password, OPT) },
  leave: {},
  profile: {
    truck: str(0, LIMITS.truck, OPT), skill: int(0, 2, OPT), location: int(0, 99, OPT), ready: bool(OPT), team: int(0, 15, OPT), lane: int(-1, 1, OPT),
    latency: int(0, 60000, OPT), content: obj({ sit: str(1, LIMITS.sit), crc: int(-1, 0xffffffff) }, OPT),
    // The checksum of the POD that holds `truck`, as the track's (CRC-32/MPEG-2 over the whole archive); -1 unknown.
    truckCrc: int(-1, 0xffffffff, OPT),
  },
  // `to` one member (private); `team` the sender's teammates, as its race decides them (a team line; `to` wins over it).
  chat: { text: str(1, LIMITS.chat), to: int(1, 0x7fffffff, OPT), team: list(int(1, 0x7fffffff), LIMITS.maxPlayers, OPT) },
  settings: {
    track: TRACK, laps: int(1, LIMITS.laps, OPT), weather: int(-1, 15, OPT), mode: str(0, LIMITS.mode, OPT),
    computers: int(0, LIMITS.computers, OPT), damage: bool(OPT), collisions: bool(OPT),
    // OpenMTM2's Wheels damage, the owner's rule for the room: on or off, and the seconds before the wheels go back on (0 never).
    wheels: bool(OPT), wheelsRepairS: int(0, 600, OPT),
    // OpenMTM2's host rules (0.4.0): the physics model, the computer trucks' behaviour, the extension's settings and
    // the other game rules, as one flat object the server keeps whole and hands to every member (`rulesObj`).
    rules: rulesObj(OPT),
    // OpenMTM2's drag weekend (docs/PROTOCOL.md "Drag weekends"): the owner's, kept whole; `{}` is none.
    weekend: freeObj(OPT),
  },
  kick: { member: int(1, 0x7fffffff) },
  start: { weather: int(0, 15), computers: list(obj({ name: str(1, LIMITS.playerName), truck: str(0, LIMITS.truck), truckCrc: int(-1, 0xffffffff, OPT), owner: int(1, 0x7fffffff, OPT) }), LIMITS.computers, OPT),
    // A drag weekend's round: the members who race, in the order of their vehicle numbers; the others stay in the room.
    racers: list(int(1, 0x7fffffff), LIMITS.maxPlayers, OPT) },
  loaded: {},
  // A relay room's owner ends its race: the room is back in the lobby (relay rooms run their own results).
  finish: {},
  race: { e: any() },
  result: { laps: int(0, 10000), total: num(0, 1e7), best: num(-1e7, 1e7), lapsLed: int(0, 10000, OPT) },
  ping: { t: num(-1e15, 1e15) },
});

function checkValue(spec, v, path) {
  const [kind] = spec;
  const opt = spec[spec.length - 1] === true;
  if (v === undefined || v === null) return opt ? { ok: true, value: undefined } : { ok: false, why: `${path} is missing` };
  switch (kind) {
    case "str": {
      if (typeof v !== "string") return { ok: false, why: `${path} must be text` };
      const t = v.normalize("NFC").replace(/[\u0000-\u001f\u007f]/g, "").trim();
      if (t.length < spec[1] || t.length > spec[2]) return { ok: false, why: `${path} must be ${spec[1]} to ${spec[2]} characters` };
      return { ok: true, value: t };
    }
    case "int":
      if (!Number.isInteger(v) || v < spec[1] || v > spec[2]) return { ok: false, why: `${path} must be a whole number from ${spec[1]} to ${spec[2]}` };
      return { ok: true, value: v };
    case "num":
      if (typeof v !== "number" || !Number.isFinite(v) || v < spec[1] || v > spec[2]) return { ok: false, why: `${path} must be a number` };
      return { ok: true, value: v };
    case "bool":
      if (typeof v !== "boolean") return { ok: false, why: `${path} must be true or false` };
      return { ok: true, value: v };
    case "obj": {
      if (typeof v !== "object" || Array.isArray(v)) return { ok: false, why: `${path} must be an object` };
      const out = {};
      for (const [k, s] of Object.entries(spec[1])) {
        const r = checkValue(s, v[k], `${path}.${k}`);
        if (!r.ok) return r;
        if (r.value !== undefined) out[k] = r.value;
      }
      return { ok: true, value: out };
    }
    case "list": {
      if (!Array.isArray(v) || v.length > spec[2]) return { ok: false, why: `${path} must be a list of at most ${spec[2]}` };
      const out = [];
      for (let i = 0; i < v.length; i++) {
        const r = checkValue(spec[1], v[i], `${path}[${i}]`);
        if (!r.ok) return r;
        out.push(r.value);
      }
      return { ok: true, value: out };
    }
    case "any":
      return { ok: true, value: v };
    case "cap":
      if (typeof v !== "string" || !CAP_PATTERN.test(v)) return { ok: false, why: `${path} must be 1 to ${CAP_LENGTH} of a-z, 0-9, ".", "/", "-"` };
      return { ok: true, value: v };
    case "rules": {
      if (typeof v !== "object" || Array.isArray(v)) return { ok: false, why: `${path} must be an object` };
      const out = {};
      for (const [k, x] of Object.entries(v)) {
        if (!/^[A-Za-z0-9_.-]{1,48}$/.test(k)) return { ok: false, why: `${path}.${k} is not a rule name` };
        if (typeof x === "number" ? !Number.isFinite(x) : typeof x !== "boolean" && typeof x !== "string") return { ok: false, why: `${path}.${k} must be text, a number or true/false` };
        out[k] = typeof x === "string" ? x.slice(0, 64) : x;
      }
      if (JSON.stringify(out).length > LIMITS.rules) return { ok: false, why: `${path} is too long` };
      return { ok: true, value: out };
    }
    case "freeobj":
      if (typeof v !== "object" || Array.isArray(v)) return { ok: false, why: `${path} must be an object` };
      return { ok: true, value: v };
    default:
      return { ok: false, why: `${path}: unknown spec` };
  }
}

/** Validate one message from a client (already parsed JSON). */
export function checkClient(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return { ok: false, code: ERROR.BAD_REQUEST, message: "A message is a JSON object." };
  // The type must be text: Object.hasOwn turns a list such as ["race"] into "race", which would skip the race check.
  const fields = typeof m.type === "string" && Object.hasOwn(CLIENT_MESSAGES, m.type) ? CLIENT_MESSAGES[m.type] : null;
  if (!fields) return { ok: false, code: ERROR.BAD_REQUEST, message: `Unknown message type ${String(m.type).slice(0, 20)}.` };
  if (m.id !== undefined && !(Number.isInteger(m.id) && m.id >= 0 && m.id <= 0x7fffffff)) return { ok: false, code: ERROR.BAD_REQUEST, message: "id must be a whole number." };
  const r = checkValue(["obj", fields], m, m.type);
  if (!r.ok) return { ok: false, code: ERROR.BAD_REQUEST, message: r.why };
  if (m.type === "race") {
    const e = checkRaceEvent(m.e);
    if (!e.ok) return { ok: false, code: ERROR.BAD_REQUEST, message: e.why };
    r.value.e = e.value;
  }
  return { ok: true, message: { type: m.type, ...(m.id !== undefined ? { id: m.id } : {}), ...r.value } };
}

const RACE_EVENT_FIELDS = {
  positions: { positions: list(["list", num(-1e7, 1e7), 3, true], LIMITS.maxPlayers + 1) },
  go: {},
  split: { vehicle: int(1, LIMITS.maxPlayers), next: int(0, 1000), split: num(0, 1e6) },
  // `parts` and `hanging`: a destructible truck's (MTM2.2's .TR2) parts that are off, and that hang, as bit masks.
  damage: { vehicle: int(1, LIMITS.maxPlayers), code: int(0, 0xffffffff), parts: int(0, 0xffff, OPT), hanging: int(0, 0xffff, OPT) },
  lights: { vehicle: int(1, LIMITS.maxPlayers), lamps: int(0, 0xffffffff) },
  horn: { vehicle: int(1, LIMITS.maxPlayers) },
  yeehaw: { vehicle: int(1, LIMITS.maxPlayers) },
  gone: { vehicle: int(1, LIMITS.maxPlayers) },
  // A drag lane as the machine that drives its truck judges it (OpenMTM2 docs/MULTIPLAYER.md "Drag weekends").
  progress: { vehicle: int(1, LIMITS.maxPlayers), segments: int(0, 1000), total: num(0, 1e6) },
  // What a truck made of its pass: its elapsed time or the code it is out with, its lane, and in qualifying the pace truck's time.
  pass: { vehicle: int(1, LIMITS.maxPlayers), et: num(0, 1e4, OPT), code: int(1, 1000, OPT), lane: int(0, 1, OPT), pace: num(0, 1e4, OPT) },
  // An extension mode's state, from the room owner (docs/PROTOCOL.md "Extension modes"); its shape is the mode's.
  mode: { data: freeObj() },
  // An extension mode's state for the trucks one client drives (its player's, and the owner's computer trucks), sent
  // as that player's vehicle: in a mode where each client judges its own trucks (Combat).
  modeTruck: { vehicle: int(1, LIMITS.maxPlayers), data: freeObj() },
  // OpenMTM2's Wheels damage: a truck's wheels as the machine that drives it judges them. `lost` and `axles` are bit
  // masks (wheels 0 to 3; axles 0 front, 1 rear), `wear` what is left of each wheel (0 to 1), `repairs` and `pits` counts.
  wheels: {
    vehicle: int(1, LIMITS.maxPlayers), lost: int(0, 15), axles: int(0, 3), wear: list(num(0, 1), 4, OPT),
    repairs: int(0, 1e6, OPT), pits: int(0, 1e6, OPT),
  },
};
/** Validate one race event (the `e` of a `race` message). */
export function checkRaceEvent(e) {
  if (!e || typeof e !== "object" || !RACE_EVENTS.includes(e.kind)) return { ok: false, why: "race.e.kind is not a race event" };
  const r = checkValue(["obj", RACE_EVENT_FIELDS[e.kind]], e, `race.e(${e.kind})`);
  if (!r.ok) return r;
  if (e.kind === "positions" && r.value.positions.some((p) => p && p.length !== 3)) return { ok: false, why: "positions are [x, y, z]" };
  return { ok: true, value: { kind: e.kind, ...r.value } };
}

// ---- Truck state, binary ----

/** The state frame's kind byte, and its size. */
export const STATE_FRAME = 1;
export const STATE_SIZE = 68;
/** The most state frames a client may send per second for each truck it owns. */
export const STATE_MAX_HZ = 30;

/**
 * One truck's state as 68 bytes (docs/PROTOCOL.md "Truck state"):
 *
 *   0 u8 kind (1)   1 u8 vehicle   2 u16 seq   4 u32 sender clock (ms, wraps)
 *   8 f32 x3 position (ft)   20 f32 x3 body velocity (ft/s)   32 f32 x3 angles (rad: theta, phi, psi as packet 0x02; psi the heading)
 *   44 f32 steer (rad)   48 f32 throttle   52 f32 rear brake   56 f32 front brake (0 to 1)
 *   60 s8 gear (1 P, 2 R, 3 N, 4 and up forward)   61 u8 flags (bit 0 automatic gearbox)   62 u16 reserved (0)   64 f32 score (Summit)
 */
export function encodeState(s) {
  const bytes = new Uint8Array(STATE_SIZE);
  const v = new DataView(bytes.buffer);
  v.setUint8(0, STATE_FRAME);
  v.setUint8(1, s.vehicle & 0xff);
  v.setUint16(2, (s.seq ?? 0) & 0xffff, true);
  v.setUint32(4, Math.trunc(s.time ?? 0) >>> 0, true);
  const f3 = (at, a) => { for (let i = 0; i < 3; i++) v.setFloat32(at + 4 * i, Number(a?.[i] ?? 0), true); };
  f3(8, s.pos);
  f3(20, s.bvel);
  f3(32, s.euler);
  v.setFloat32(44, s.steer ?? 0, true);
  v.setFloat32(48, s.throttle ?? 0, true);
  v.setFloat32(52, s.brakeRear ?? 0, true);
  v.setFloat32(56, s.brakeFront ?? 0, true);
  v.setInt8(60, Math.max(-128, Math.min(127, Math.trunc(s.gear ?? 0))));
  v.setUint8(61, s.autoShift ? 1 : 0);
  v.setUint16(62, 0, true);
  v.setFloat32(64, s.score ?? 0, true);
  return bytes;
}

/** The fields of a state frame, or null when it is not one. Non-finite numbers make it invalid. */
export function decodeState(bytes) {
  if (!bytes || bytes.byteLength !== STATE_SIZE) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint8(0) !== STATE_FRAME) return null;
  const f = (at) => v.getFloat32(at, true);
  const f3 = (at) => [f(at), f(at + 4), f(at + 8)];
  const s = {
    vehicle: v.getUint8(1), seq: v.getUint16(2, true), time: v.getUint32(4, true),
    pos: f3(8), bvel: f3(20), euler: f3(32), steer: f(44), throttle: f(48), brakeRear: f(52), brakeFront: f(56),
    gear: v.getInt8(60), autoShift: !!(v.getUint8(61) & 1), score: f(64),
  };
  const nums = [...s.pos, ...s.bvel, ...s.euler, s.steer, s.throttle, s.brakeRear, s.brakeFront, s.score];
  return nums.every(Number.isFinite) ? s : null;
}

/** Whether sequence number `a` is newer than `b` (u16, wrapping). */
export const seqNewer = (a, b) => ((a - b) & 0xffff) !== 0 && ((a - b) & 0xffff) < 0x8000;

// ---- Relay frames, binary (relay rooms only) ----

/** A relay frame's first byte; a state frame's is STATE_FRAME (1). */
export const RELAY_TAG = 0xc3;
/** A relay frame's header: tag, flags, a u16 member id. */
export const RELAY_HEADER = 4;
/** The most payload bytes one relay frame may carry. */
export const RELAY_MAX_PAYLOAD = 1200;
/** Flags bit 0: the sender meant the frame to be delivered reliably. */
export const RELAY_RELIABLE = 1;
/** The most payload bytes a reliable relay frame may carry: udpnet's own reliable limit (OUTREL_MAXLEN), so one game packet never needs two layouts. */
export const RELAY_MAX_RELIABLE = 1024;
/**
 * The relay's rate per connection, in bytes of whole frames (header included): sustained per second, and the burst.
 * 48 KB/s leaves headroom over a CP4 host's 25 position packets a second for its own truck and 7 computer trucks
 * (8 x 25 x 120 bytes, about 24 KB/s), as CP4's developers asked.
 */
export const RELAY_RATE = Object.freeze({ bytesPerSecond: 49152, burst: 65536 });

/** The most payload bytes a relay frame with these flags may carry. */
export const relayMaxPayload = (flags) => (flags & RELAY_RELIABLE ? RELAY_MAX_RELIABLE : RELAY_MAX_PAYLOAD);

/**
 * A relay frame:
 *
 *   0 u8 tag (0xC3)   1 u8 flags (the client's own; the server passes them on)   2 u16 member   4 payload (0 to 1200 bytes)
 *
 * Flags bit 0 (RELAY_RELIABLE) marks a frame its sender meant to be reliable; such a frame carries at most 1024 bytes.
 *
 * From a client, `member` is the member it is for, 0 for every other member of the room. From the server, it is
 * the member who sent it, which the server writes over whatever the sender put there.
 */
export function encodeRelay({ flags = 0, member = 0, payload = new Uint8Array(0) } = {}) {
  const body = payload instanceof Uint8Array ? payload : new Uint8Array(payload);
  const max = relayMaxPayload(flags);
  if (body.byteLength > max) throw new RangeError(`A ${flags & RELAY_RELIABLE ? "reliable " : ""}relay payload is at most ${max} bytes.`);
  const bytes = new Uint8Array(RELAY_HEADER + body.byteLength);
  bytes[0] = RELAY_TAG;
  bytes[1] = flags & 0xff;
  bytes[2] = member & 0xff;
  bytes[3] = (member >>> 8) & 0xff;
  bytes.set(body, RELAY_HEADER);
  return bytes;
}

/** `{ flags, member, payload }` (the payload a view into `bytes`), or null when it is not a valid relay frame. */
export function decodeRelay(bytes) {
  if (!bytes || bytes.byteLength < RELAY_HEADER || bytes[0] !== RELAY_TAG || bytes.byteLength > RELAY_HEADER + relayMaxPayload(bytes[1])) return null;
  return { flags: bytes[1], member: bytes[2] | (bytes[3] << 8), payload: bytes.subarray(RELAY_HEADER) };
}
