import { WORK_EXPERIENCE_LIST } from "../data/WorkExperienceList";

/** The rules of the raft run. No drawing or DOM here, so it can be simulated. */

export const PX_PER_METER = 10;
export const LIVES = 3;
export const FLIP_TIME = 0.55;
/** How far the river runs while it drops over a waterfall. */
export const FALL_RUN = 36;
const BANNER_GAP = 1800;
const RAFT_RADIUS = 13;
const RAFT_REACH = 14; // Bow and stern circles sit this far from the middle.
const LOG_RADIUS = 9;
const MAX_SIDEWAYS = 330;
const GRAVITY = 1500;
const JUMP = 520;
const FLIP_JUMP = 470;
const RAMP_JUMP = 790;
const TURBO_TIME = 3.5;
const SURGE_TIME = 4;
const BIRD_TIME = 7;
/** How high a bird flies above the water. */
export const BIRD_HEIGHT = 150;

export type Obstacle =
  | {
      kind: "rock";
      d: number;
      x: number;
      r: number;
      seed: number;
      /** A meteor that has just landed. */
      hot?: boolean;
    }
  | { kind: "log"; d: number; x: number; half: number; tilt: number }
  | { kind: "tentacle"; d: number; x: number; r: number; seed: number }
  /** Only in the sky, and only a danger to a bird. */
  | { kind: "cloud"; d: number; x: number; r: number };

export type ThingKind =
  | "duck"
  | "life"
  | "bubble"
  | "rocket"
  | "ramp"
  | "paint"
  | "feather"
  | "magnet"
  | "clock"
  | "whirl"
  | "surge";

/** Something on the water that isn't a plain obstacle. */
export interface Thing {
  kind: ThingKind;
  d: number;
  x: number;
  r: number;
}

export interface Meteor {
  d: number;
  x: number;
  r: number;
  seed: number;
}

/** Hovers at one spot along the river, sweeping its beam from bank to bank. */
export interface Ufo {
  d: number;
  phase: number;
  amp: number;
}

export interface Island {
  d0: number;
  d1: number;
  w: number;
}

/** Sine waves as [size, length, phase]. Different every run. */
export interface Shape {
  bends: [number, number, number][];
  widths: [number, number, number][];
}

export interface Fall {
  d: number;
  drop: number;
  /** A drop so deep it lands in another universe. */
  portal?: boolean;
  done?: boolean;
}

export type Cause = "water" | "meteor" | "ufo" | "whirl" | "kraken" | "sky";

export interface RunEvent {
  type:
    | "hit"
    | "pop"
    | "smash"
    | "landed"
    | "splashdown"
    | "today"
    | "gate"
    | "warn"
    | "jump"
    | "flip"
    | ThingKind;
  x: number;
  d: number;
  what?: string;
}

export interface Input {
  /** -1 for hard left to 1 for hard right. */
  steer: number;
  /** True only on the frame the jump was asked for. */
  jump: boolean;
  brake: boolean;
}

export interface Banner {
  d: number;
  label: string;
  company: string;
}

/** Oldest job first: the run goes downstream, the way the career went. */
export const BANNERS: Banner[] = [
  ...[...WORK_EXPERIENCE_LIST].reverse().map((job, i) => ({
    d: 700 + i * BANNER_GAP,
    label: `${job.company}, ${Math.floor(job.start)}`,
    company: job.company,
  })),
  {
    d: 700 + WORK_EXPERIENCE_LIST.length * BANNER_GAP,
    label: "Today. The river goes on",
    company: "today",
  },
];
export const LAST_BANNER = BANNERS[BANNERS.length - 1].d;

export interface Run {
  /** Distance travelled, in pixels. */
  d: number;
  x: number;
  vx: number;
  /** Height, and how fast it's changing. Water level falls at each waterfall. */
  alt: number;
  vy: number;
  airborne: boolean;
  canFlip: boolean;
  /** Seconds left in the current backflip. */
  flip: number;
  flips: number;
  lives: number;
  /** Seconds left during which hits don't count. */
  safe: number;
  /** Seconds since the last hit, for the spin. */
  sinceHit: number;
  over: boolean;
  obstacles: Obstacle[];
  nextRow: number;
  gap: number;
  random: () => number;
  /** Seconds played. Drives everything that moves by itself. */
  t: number;
  ducks: number;
  /** Paint cans collected. Each one recolors the raft. */
  paint: number;
  /** Seconds left as a bird. */
  bird: number;
  /** Seconds left pulling ducks in. */
  magnet: number;
  /** Seconds left in slow motion. */
  slow: number;
  shield: boolean;
  turbo: number;
  surge: number;
  cause: Cause;
  things: Thing[];
  meteors: Meteor[];
  ufos: Ufo[];
  falls: Fall[];
  islands: Island[];
  shape: Shape;
  /** True while the river is squeezed into a gorge. */
  narrow: boolean;
  /** How many portals the raft has fallen through. */
  universe: number;
  /** The stretch of river where up and down swap. */
  upside: { from: number; to: number };
  wild: number;
  nextEvent: number;
  eventCount: number;
  lastEvent: string;
  warnings: string[];
}

/** Gentle through the jobs, then it picks up. */
export function speedAt(d: number) {
  const calm = 205 + Math.min(d, LAST_BANNER) * 0.008;
  return Math.min(480, calm + Math.max(0, d - LAST_BANNER) * 0.03);
}

/** Width without any island. Narrow gorges and wide pools come and go. */
function baseHalf(run: Run, d: number) {
  let half = 165 + 45 * Math.min(1, Math.max(0, d / LAST_BANNER));
  for (const [size, length, phase] of run.shape.widths)
    half += size * Math.sin(d / length + phase);
  return Math.min(300, Math.max(100, half));
}

/** Half the width of the island at this point, or 0 where there is none. */
export function islandAt(run: Run, d: number) {
  for (const island of run.islands)
    if (d > island.d0 && d < island.d1)
      return (
        island.w *
        Math.pow(
          Math.sin((Math.PI * (d - island.d0)) / (island.d1 - island.d0)),
          0.7,
        )
      );
  return 0;
}

/** Half the river's width, bank to bank. It spreads to make room for islands. */
export function halfWidth(run: Run, d: number) {
  return baseHalf(run, d) + islandAt(run, d);
}

export function centerAt(run: Run, d: number) {
  let x = 0;
  for (const [size, length, phase] of run.shape.bends)
    x += size * Math.sin(d / length + phase);
  return x;
}

/** The water's height at a point along the river. */
export function level(run: Run, d: number) {
  let y = 0;
  for (const fall of run.falls) {
    const t = Math.min(1, Math.max(0, (d - fall.d) / FALL_RUN));
    y -= fall.drop * t * t * (3 - 2 * t);
  }
  return y;
}

export function score(run: Run) {
  return (
    Math.floor(run.d / PX_PER_METER) +
    run.ducks * 25 +
    run.flips * 150 +
    run.paint * 50
  );
}

export function newRun(random: () => number = Math.random): Run {
  const turn = () => random() * Math.PI * 2;
  const run: Run = {
    d: 0,
    x: 0,
    vx: 0,
    alt: 0,
    vy: 0,
    airborne: false,
    canFlip: true,
    flip: 0,
    flips: 0,
    lives: LIVES,
    safe: 0,
    sinceHit: 99,
    over: false,
    obstacles: [],
    nextRow: 1000,
    gap: 0,
    random,
    t: 0,
    ducks: 0,
    paint: 0,
    bird: 0,
    magnet: 0,
    slow: 0,
    // Everyone starts with a bubble.
    shield: true,
    turbo: 0,
    surge: 0,
    cause: "water",
    things: [],
    meteors: [],
    ufos: [],
    falls: [],
    islands: [],
    shape: {
      bends: [
        [110 + random() * 60, 380 + random() * 140, turn()],
        [50 + random() * 40, 190 + random() * 40, turn()],
      ],
      widths: [
        [60, 900 + random() * 500, turn()],
        [35, 370 + random() * 150, turn()],
      ],
    },
    narrow: false,
    universe: 0,
    upside: { from: 0, to: 0 },
    wild: 0,
    nextEvent: 1500,
    eventCount: 0,
    lastEvent: "",
    warnings: [],
  };
  run.x = centerAt(run, 0);
  return run;
}

export function ufoX(ufo: Ufo, run: Run) {
  return centerAt(run, ufo.d) + ufo.amp * Math.sin(run.t * 1.9 + ufo.phase);
}

const EVENTS = ["meteor", "falls", "fork", "ufo", "whirl", "surge", "kraken"];

/** A set piece on a clear stretch of river. The first seven come in order. */
function addEvent(run: Run, d: number) {
  const { random } = run;
  let kind = EVENTS[run.eventCount];
  while (!kind || (run.eventCount >= EVENTS.length && kind === run.lastEvent))
    kind = EVENTS[Math.floor(random() * EVENTS.length)];
  const wild = d > LAST_BANNER;
  if (wild) {
    // Past the last gate: gravity flips, then a portal, over and over.
    const turn = run.wild++ % 4;
    if (turn === 1) kind = "upside";
    else if (turn === 3) kind = "portal";
    else if (kind === "falls") kind = "meteor";
  }
  run.eventCount += 1;
  run.lastEvent = kind;
  let length = 120;

  /** Hazards that come one after another, on alternating sides. */
  const stagger = (count: number, add: (at: number, x: number) => void) => {
    const first = random() < 0.5 ? 1 : -1;
    for (let i = 0; i < count; i++) {
      const at = d + 90 + i * 150;
      const half = halfWidth(run, at);
      const side = i % 2 ? -first : first;
      const off = Math.min(half - 40, half * (0.35 + random() * 0.3));
      add(at, centerAt(run, at) + side * off);
    }
    length = 150 + count * 150;
  };

  if (kind === "meteor") {
    stagger(wild ? 4 : 3, (at, x) =>
      run.meteors.push({
        d: at,
        x,
        r: 27 + random() * 7,
        seed: random() * 100,
      }),
    );
  } else if (kind === "kraken") {
    stagger(wild ? 5 : 3, (at, x) =>
      run.obstacles.push({
        kind: "tentacle",
        d: at,
        x,
        r: 24 + random() * 6,
        seed: random() * 100,
      }),
    );
  } else if (kind === "fork") {
    // An island splits the river: ducks down one side, rocks and prizes
    // down the other.
    const d0 = d + 160;
    const d1 = d0 + 1100 + random() * 500;
    run.islands.push({ d0, d1, w: 75 + random() * 45 });
    const easy = random() < 0.5 ? 1 : -1;
    const lane = (at: number, side: number, off = 0) => {
      const island = islandAt(run, at);
      const channel = halfWidth(run, at) - island;
      return centerAt(run, at) + side * (island + channel * (0.5 + off));
    };
    for (let at = d0 + 200; at < d1 - 150; at += 110)
      run.things.push({ kind: "duck", d: at, x: lane(at, easy), r: 10 });
    let swing = 1;
    for (let at = d0 + 230; at < d1 - 300; at += 190) {
      run.obstacles.push({
        kind: "rock",
        d: at,
        x: lane(at, -easy, 0.2 * swing),
        r: 16 + random() * 5,
        seed: random() * 100,
      });
      swing = -swing;
    }
    run.things.push(
      {
        kind: run.lives < LIVES ? "life" : "bubble",
        d: d1 - 220,
        x: lane(d1 - 220, -easy),
        r: 14,
      },
      { kind: "rocket", d: d1 - 130, x: lane(d1 - 130, -easy), r: 14 },
    );
    length = d1 - d + 140;
  } else if (kind === "portal") {
    run.falls.push({ d: d + 220, drop: 2300 + random() * 400, portal: true });
    length = 2150;
  } else if (kind === "upside") {
    run.upside = { from: d + 60, to: d + 1700 };
    length = 100;
  } else if (kind === "falls") {
    run.falls.push({ d: d + 200, drop: 190 + random() * 150 });
    length = 680;
  } else if (kind === "ufo") {
    const count = wild ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const at = d + 220 + i * 170;
      run.ufos.push({
        d: at,
        phase: random() * Math.PI * 2,
        amp: halfWidth(run, at) - 48,
      });
    }
    length = 260 + count * 170;
  } else if (kind === "whirl") {
    const at = d + 220;
    const half = halfWidth(run, at);
    run.things.push({
      kind: "whirl",
      d: at,
      x: centerAt(run, at) + (random() < 0.5 ? -1 : 1) * half * 0.3,
      r: Math.min(100, half * 0.8),
    });
    length = 440;
  } else {
    run.things.push({
      kind: "surge",
      d: d + 40,
      x: centerAt(run, d + 40),
      r: 0,
    });
  }

  run.warnings.push(kind);
  run.nextRow = d + length;
  const calm = wild ? 650 : 1500 - Math.min(600, d * 0.04);
  run.nextEvent = run.nextRow + calm;
}

/** Ducks and power-ups in the open water between two rows. */
function addExtras(run: Run, d: number) {
  const { random } = run;
  const half = halfWidth(run, d) - 30;
  const x = (random() * 2 - 1) * half * 0.75;
  const roll = random();
  if (roll < 0.38) {
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const at = d + (i - (count - 1) / 2) * 34;
      run.things.push({ kind: "duck", d: at, x: centerAt(run, at) + x, r: 10 });
    }
  } else if (roll < 0.82) {
    const pick = random();
    const kind: ThingKind =
      pick < 0.17
        ? "bubble"
        : pick < 0.3
          ? "rocket"
          : pick < 0.42
            ? "ramp"
            : pick < 0.52
              ? "paint"
              : pick < 0.64
                ? "feather"
                : pick < 0.77
                  ? "magnet"
                  : pick < 0.88
                    ? "clock"
                    : run.lives < LIVES
                      ? "life"
                      : "bubble";
    run.things.push({
      kind,
      d,
      x: centerAt(run, d) + x,
      r: kind === "ramp" ? 22 : 14,
    });
  }
}

/** Adds a row of obstacles that always leaves a gap the raft can reach. */
function addRow(run: Run) {
  const { random } = run;
  const d = run.nextRow;
  const gate = BANNERS.some((b) => b.d > d - 150 && b.d < d + 800);
  if (d >= run.nextEvent && !gate) return addEvent(run, d);
  const v = speedAt(d);
  // The stretch through the jobs is the forgiving part.
  const easy = d < LAST_BANNER;
  const pause = (easy ? 1.28 : 1.2) - 0.42 * Math.min(1, d / LAST_BANNER);
  run.nextRow += Math.max(230, v * pause);
  if (BANNERS.some((b) => Math.abs(b.d - d) < 110)) return;
  addExtras(run, (d + run.nextRow) / 2);

  const half = halfWidth(run, d) - 6;
  const open = Math.max(easy ? 130 : 104, half * (easy ? 0.66 : 0.62));
  const reach = pause * 170;
  const limit = half - open / 2;
  const wanted = (random() * 2 - 1) * limit;
  run.gap = Math.max(
    -limit,
    Math.min(
      limit,
      Math.max(run.gap - reach, Math.min(run.gap + reach, wanted)),
    ),
  );

  const center = centerAt(run, d);
  const sides: [number, number][] = [
    [-half, run.gap - open / 2],
    [run.gap + open / 2, half],
  ];
  // Fill the roomier side for certain, the other one most of the time.
  sides.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  sides.forEach(([from, to], i) => {
    const space = to - from;
    if (space < 34 || (i > 0 && random() > 0.7)) return;
    if (space > 84 && random() < 0.38) {
      const log = Math.min(80, space / 2 - 4) * (0.75 + random() * 0.25);
      const x = from + log + random() * (space - 2 * log);
      run.obstacles.push({
        kind: "log",
        d,
        x: center + x,
        half: log,
        tilt: (random() - 0.5) * 0.5,
      });
    } else {
      const r = Math.min(space / 2, 17 + random() * 19);
      const x = from + r + random() * (space - 2 * r);
      run.obstacles.push({
        kind: "rock",
        d,
        x: center + x,
        r,
        seed: random() * 100,
      });
    }
  });
}

function touches(run: Run, o: Obstacle) {
  return [-RAFT_REACH, RAFT_REACH].some((offset) => {
    const dx = run.x - o.x;
    const dd = run.d + offset - o.d;
    if (o.kind !== "log") return Math.hypot(dx, dd) < o.r + RAFT_RADIUS - 3;
    const ux = Math.cos(o.tilt);
    const ud = Math.sin(o.tilt);
    const t = Math.max(-o.half, Math.min(o.half, dx * ux + dd * ud));
    return Math.hypot(dx - t * ux, dd - t * ud) < LOG_RADIUS + RAFT_RADIUS - 3;
  });
}

function hurt(run: Run, events: RunEvent[], cause: Cause) {
  if (run.shield) {
    run.shield = false;
    run.safe = 1.2;
    events.push({ type: "pop", x: run.x, d: run.d });
    return;
  }
  run.lives -= 1;
  run.safe = 1.6;
  run.sinceHit = 0;
  run.cause = cause;
  run.over = run.lives === 0;
  events.push({ type: "hit", x: run.x, d: run.d });
}

/** Moves the run on by dt seconds and reports what happened. */
export function step(run: Run, input: Input, dt: number, ahead: number) {
  const events: RunEvent[] = [];
  if (run.over) return events;
  const before = run.d;
  const boost =
    (run.turbo > 0 ? 1.7 : 1) *
    (run.surge > 0 ? 1.45 : 1) *
    (input.brake && run.turbo === 0 ? 0.55 : 1) *
    (run.slow > 0 ? 0.6 : 1) *
    // Squeezed water runs faster.
    Math.min(1.25, Math.max(0.9, 185 / baseHalf(run, run.d)));
  run.t += dt;
  run.d += speedAt(run.d) * boost * dt;
  run.vx += (input.steer * MAX_SIDEWAYS - run.vx) * Math.min(1, dt * 7);
  run.x += run.vx * dt;
  run.safe = Math.max(0, run.safe - dt);
  run.turbo = Math.max(0, run.turbo - dt);
  run.surge = Math.max(0, run.surge - dt);
  run.flip = Math.max(0, run.flip - dt);
  run.magnet = Math.max(0, run.magnet - dt);
  run.slow = Math.max(0, run.slow - dt);
  run.sinceHit += dt;
  for (const banner of BANNERS)
    if (before < banner.d && run.d >= banner.d)
      events.push(
        banner.d === LAST_BANNER
          ? { type: "today", x: run.x, d: run.d }
          : { type: "gate", x: run.x, d: run.d, what: banner.company },
      );
  // A new job comes with a spare raft.
  if (events.some((event) => event.type === "gate"))
    run.lives = Math.min(LIVES, run.lives + 1);

  const center = centerAt(run, run.d);
  const bank = halfWidth(run, run.d) - RAFT_RADIUS - 5;
  if (Math.abs(run.x - center) > bank) {
    run.x = center + Math.sign(run.x - center) * bank;
    run.vx *= -0.25;
  }

  // An island shoulders the raft into one channel or the other.
  const island = islandAt(run, run.d);
  if (island > 0 && Math.abs(run.x - center) < island + RAFT_RADIUS + 5) {
    const side = run.x >= center ? 1 : -1;
    run.x = center + side * (island + RAFT_RADIUS + 5);
    run.vx = side * Math.max(60, Math.abs(run.vx) * 0.25);
  }

  const squeezed = baseHalf(run, run.d) < 125;
  if (squeezed && !run.narrow)
    events.push({ type: "warn", x: run.x, d: run.d, what: "narrows" });
  run.narrow = squeezed || (run.narrow && baseHalf(run, run.d) < 150);

  while (run.nextRow < run.d + ahead) addRow(run);
  for (const what of run.warnings.splice(0))
    events.push({ type: "warn", x: run.x, d: run.d, what });
  run.obstacles = run.obstacles.filter((o) => o.d > run.d - 500);
  run.ufos = run.ufos.filter((u) => u.d > run.d - 700);

  // Up and down. Running off a waterfall leaves the raft in the air.
  const ground = level(run, run.d);
  if (run.bird > 0) {
    // A bird holds its height, then drops back to the river.
    run.bird = Math.max(0, run.bird - dt);
    run.vy = 0;
    run.alt += (ground + BIRD_HEIGHT - run.alt) * Math.min(1, dt * 4);
    if (run.bird === 0)
      run.obstacles = run.obstacles.filter((o) => o.kind !== "cloud");
  } else {
    if (input.jump && !run.airborne) {
      run.vy = JUMP;
      events.push({ type: "jump", x: run.x, d: run.d });
    } else if (input.jump && run.canFlip) {
      run.vy = FLIP_JUMP;
      run.canFlip = false;
      run.flip = FLIP_TIME;
      run.flips += 1;
      events.push({ type: "flip", x: run.x, d: run.d });
    }
    run.vy -= GRAVITY * dt;
    run.alt += run.vy * dt;
    if (run.alt <= ground) {
      if (run.vy < -260)
        events.push({ type: "splashdown", x: run.x, d: run.d });
      run.alt = ground;
      run.vy = 0;
    }
  }
  const height = run.alt - ground;
  run.airborne = height > 12;
  if (!run.airborne) run.canFlip = true;
  for (const fall of run.falls)
    if (
      fall.portal &&
      !fall.done &&
      !run.airborne &&
      run.d > fall.d + FALL_RUN
    ) {
      fall.done = true;
      run.universe += 1;
      run.safe = Math.max(run.safe, 1.5);
      events.push({
        type: "warn",
        x: run.x,
        d: run.d,
        what: `universe${run.universe % 4}`,
      });
    }
  for (const [after, what] of [
    [1200, "sky"],
    [2400, "god"],
  ] as const)
    if (before < LAST_BANNER + after && run.d >= LAST_BANNER + after)
      events.push({ type: "warn", x: run.x, d: run.d, what });

  // A meteor lands a moment before the raft gets there, and stays as a rock.
  run.meteors = run.meteors.filter((m) => {
    if (run.d < m.d - 140) return true;
    run.obstacles.push({ kind: "rock", hot: true, ...m });
    events.push({ type: "landed", x: m.x, d: m.d });
    return false;
  });

  const exposed = () => run.safe === 0 && run.turbo === 0 && !run.over;

  run.things = run.things.filter((thing) => {
    if (thing.d < run.d - 500) return false;
    if (thing.kind === "surge") {
      if (run.d < thing.d) return true;
      run.surge = SURGE_TIME;
      events.push({ type: "surge", x: run.x, d: run.d });
      return false;
    }
    const dx = thing.x - run.x;
    // A magnet pulls in every duck nearby, even from the air.
    if (
      thing.kind === "duck" &&
      run.magnet > 0 &&
      Math.hypot(dx, thing.d - run.d) < 200
    ) {
      run.ducks += 1;
      events.push({ type: "duck", x: thing.x, d: thing.d });
      return false;
    }
    if (run.airborne) return true;
    const distance = Math.hypot(dx, thing.d - run.d);
    if (thing.kind === "whirl") {
      if (distance < thing.r)
        run.vx += Math.sign(dx) * 1400 * (1 - distance / thing.r) * dt;
      if (distance < 24 && exposed()) hurt(run, events, "whirl");
      return true;
    }
    if (distance > thing.r + 24) return true;
    if (thing.kind === "duck") run.ducks += 1;
    if (thing.kind === "life") run.lives = Math.min(LIVES, run.lives + 1);
    if (thing.kind === "bubble") run.shield = true;
    if (thing.kind === "rocket") run.turbo = TURBO_TIME;
    if (thing.kind === "paint") run.paint += 1;
    if (thing.kind === "magnet") run.magnet = 10;
    if (thing.kind === "clock") run.slow = 6;
    if (thing.kind === "feather") {
      run.bird = BIRD_TIME;
      // The sky has its own traffic: storm clouds on alternating sides.
      let side = run.random() < 0.5 ? 1 : -1;
      const end = run.d + speedAt(run.d) * BIRD_TIME - 150;
      for (let at = run.d + 420; at < end; at += 250) {
        const reach = halfWidth(run, at) * (0.25 + run.random() * 0.45);
        run.obstacles.push({
          kind: "cloud",
          d: at,
          x: centerAt(run, at) + side * reach,
          r: 38 + run.random() * 14,
        });
        side = -side;
      }
    }
    if (thing.kind === "ramp") {
      run.vy = RAMP_JUMP;
      run.alt += 13;
      run.airborne = true;
      run.canFlip = true;
    }
    events.push({ type: thing.kind, x: thing.x, d: thing.d });
    return false;
  });

  // Rocks and logs can be jumped. A tentacle is too tall for that.
  const reaches = (o: Obstacle) =>
    (o.kind === "cloud"
      ? run.bird > 0 && height > 90
      : o.kind === "tentacle"
        ? height < 125
        : !run.airborne) && touches(run, o);

  // The beam catches rafts on the water. The saucer itself catches birds.
  if (!run.airborne || run.bird > 0)
    for (const ufo of run.ufos)
      if (
        exposed() &&
        Math.abs(ufo.d - run.d) < 46 &&
        Math.abs(ufoX(ufo, run) - run.x) < 44
      )
        hurt(run, events, "ufo");

  if (run.turbo > 0) {
    run.obstacles = run.obstacles.filter((o) => {
      if (!reaches(o)) return true;
      events.push({ type: "smash", x: o.x, d: o.d });
      return false;
    });
  } else if (exposed()) {
    const hit = run.obstacles.find(reaches);
    if (hit)
      hurt(
        run,
        events,
        hit.kind === "cloud"
          ? "sky"
          : hit.kind === "tentacle"
            ? "kraken"
            : hit.kind === "rock" && hit.hot
              ? "meteor"
              : "water",
      );
  }
  return events;
}

export function lastPassed(d: number) {
  return BANNERS.filter((b) => b.d <= d).pop();
}
