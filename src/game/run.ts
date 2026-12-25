import { WORK_EXPERIENCE_LIST } from "../data/WorkExperienceList";

/** The rules of the raft run. No drawing or DOM here, so it can be simulated. */

export const PX_PER_METER = 10;
export const LIVES = 3;
const BANNER_GAP = 1800;
const RAFT_RADIUS = 13;
const RAFT_REACH = 14; // Bow and stern circles sit this far from the middle.
const LOG_RADIUS = 9;
const MAX_SIDEWAYS = 330;

export const AIR_TIME = 1;
const TURBO_TIME = 3.5;
const SURGE_TIME = 4;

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
  | { kind: "log"; d: number; x: number; half: number; tilt: number };

export type ThingKind =
  | "duck"
  | "life"
  | "bubble"
  | "rocket"
  | "ramp"
  | "whirl"
  | "surge";

/** Something on the water that isn't a plain obstacle. */
export interface Thing {
  kind: ThingKind;
  d: number;
  x: number;
  r: number;
  used?: boolean;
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

export type Cause = "water" | "meteor" | "ufo" | "whirl";

export interface RunEvent {
  type:
    | "hit"
    | "pop"
    | "smash"
    | "landed"
    | "splashdown"
    | "today"
    | "warn"
    | ThingKind;
  x: number;
  d: number;
  what?: string;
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
  width: number;
  /** Distance travelled, in pixels. */
  d: number;
  x: number;
  vx: number;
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
  shield: boolean;
  turbo: number;
  air: number;
  surge: number;
  cause: Cause;
  things: Thing[];
  meteors: Meteor[];
  ufos: Ufo[];
  nextEvent: number;
  eventCount: number;
  lastEvent: string;
  warnings: string[];
}

export function speedAt(d: number) {
  return Math.min(470, 225 + d * 0.0125);
}

/** Half the river's width. It widens on the way to today, as on the page. */
export function halfWidth(d: number, width: number) {
  const play = Math.min(width, 760);
  const along = Math.min(1, Math.max(0, d / LAST_BANNER));
  return play * (0.35 + 0.1 * along);
}

export function centerAt(d: number, width: number) {
  const room = Math.min(150, Math.max(6, width / 2 - halfWidth(d, width) - 8));
  return (
    width / 2 + room * (0.65 * Math.sin(d / 410) + 0.35 * Math.sin(d / 173 + 1))
  );
}

export function newRun(width: number, random: () => number = Math.random): Run {
  return {
    width,
    d: 0,
    x: centerAt(0, width),
    vx: 0,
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
    shield: false,
    turbo: 0,
    air: 0,
    surge: 0,
    cause: "water",
    things: [],
    meteors: [],
    ufos: [],
    nextEvent: 1500,
    eventCount: 0,
    lastEvent: "",
    warnings: [],
  };
}

export function ufoX(ufo: Ufo, run: Run) {
  return (
    centerAt(ufo.d, run.width) + ufo.amp * Math.sin(run.t * 1.9 + ufo.phase)
  );
}

const EVENTS = ["meteor", "ufo", "whirl", "surge"];

/** A set piece on a clear stretch of river. The first four come in order. */
function addEvent(run: Run, d: number) {
  const { random, width } = run;
  let kind = EVENTS[run.eventCount];
  while (!kind || (run.eventCount >= EVENTS.length && kind === run.lastEvent))
    kind = EVENTS[Math.floor(random() * EVENTS.length)];
  run.eventCount += 1;
  run.lastEvent = kind;
  const wild = d > LAST_BANNER;
  let length = 120;

  if (kind === "meteor") {
    const count = wild ? 4 : 3;
    const first = random() < 0.5 ? 1 : -1;
    for (let i = 0; i < count; i++) {
      const at = d + 90 + i * 150;
      const half = halfWidth(at, width);
      const side = i % 2 ? -first : first;
      const r = 27 + random() * 7;
      const off = Math.min(half - r - 6, half * (0.35 + random() * 0.3));
      run.meteors.push({
        d: at,
        x: centerAt(at, width) + side * off,
        r,
        seed: random() * 100,
      });
    }
    length = 150 + count * 150;
  } else if (kind === "ufo") {
    const count = wild ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const at = d + 220 + i * 170;
      run.ufos.push({
        d: at,
        phase: random() * Math.PI * 2,
        amp: halfWidth(at, width) - 48,
      });
    }
    length = 260 + count * 170;
  } else if (kind === "whirl") {
    const at = d + 220;
    const half = halfWidth(at, width);
    run.things.push({
      kind: "whirl",
      d: at,
      x: centerAt(at, width) + (random() < 0.5 ? -1 : 1) * half * 0.3,
      r: Math.min(100, half * 0.8),
    });
    length = 440;
  } else {
    run.things.push({ kind: "surge", d: d + 40, x: 0, r: 0 });
  }

  run.warnings.push(kind);
  run.nextRow = d + length;
  const calm = wild ? 650 : 1500 - Math.min(600, d * 0.04);
  run.nextEvent = run.nextRow + calm;
}

/** Ducks and power-ups in the open water between two rows. */
function addExtras(run: Run, d: number) {
  const { random, width } = run;
  const half = halfWidth(d, width) - 30;
  const x = (random() * 2 - 1) * half * 0.75;
  const roll = random();
  if (roll < 0.42) {
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i++) {
      const at = d + (i - (count - 1) / 2) * 34;
      run.things.push({
        kind: "duck",
        d: at,
        x: centerAt(at, width) + x,
        r: 10,
      });
    }
  } else if (roll < 0.56) {
    const pick = random();
    const kind: ThingKind =
      pick < 0.3
        ? "bubble"
        : pick < 0.58
          ? "rocket"
          : pick < 0.84 || run.lives === LIVES
            ? "ramp"
            : "life";
    run.things.push({
      kind,
      d,
      x: centerAt(d, width) + x,
      r: kind === "ramp" ? 20 : 14,
    });
  }
}

/** Adds a row of obstacles that always leaves a gap the raft can reach. */
function addRow(run: Run) {
  const { random } = run;
  const d = run.nextRow;
  if (d >= run.nextEvent) return addEvent(run, d);
  const v = speedAt(d);
  const pause = 1.2 - 0.42 * Math.min(1, d / LAST_BANNER);
  run.nextRow += Math.max(230, v * pause);
  if (BANNERS.some((b) => Math.abs(b.d - d) < 110)) return;
  addExtras(run, (d + run.nextRow) / 2);

  const half = halfWidth(d, run.width) - 6;
  const open = Math.max(104, half * 0.62);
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

  const center = centerAt(d, run.width);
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
    if (o.kind === "rock") return Math.hypot(dx, dd) < o.r + RAFT_RADIUS - 3;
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
export function step(run: Run, steer: number, dt: number, ahead: number) {
  const events: RunEvent[] = [];
  if (run.over) return events;
  const before = run.d;
  const boost = (run.turbo > 0 ? 1.7 : 1) * (run.surge > 0 ? 1.45 : 1);
  run.t += dt;
  run.d += speedAt(run.d) * boost * dt;
  run.vx += (steer * MAX_SIDEWAYS - run.vx) * Math.min(1, dt * 7);
  run.x += run.vx * dt;
  run.safe = Math.max(0, run.safe - dt);
  run.turbo = Math.max(0, run.turbo - dt);
  run.surge = Math.max(0, run.surge - dt);
  run.sinceHit += dt;
  if (run.air > 0) {
    run.air = Math.max(0, run.air - dt);
    if (run.air === 0) events.push({ type: "splashdown", x: run.x, d: run.d });
  }
  if (before < LAST_BANNER && run.d >= LAST_BANNER)
    events.push({ type: "today", x: run.x, d: run.d });

  const center = centerAt(run.d, run.width);
  const bank = halfWidth(run.d, run.width) - RAFT_RADIUS - 5;
  if (Math.abs(run.x - center) > bank) {
    run.x = center + Math.sign(run.x - center) * bank;
    run.vx *= -0.25;
  }

  while (run.nextRow < run.d + ahead) addRow(run);
  for (const what of run.warnings.splice(0))
    events.push({ type: "warn", x: run.x, d: run.d, what });
  run.obstacles = run.obstacles.filter((o) => o.d > run.d - 500);
  run.ufos = run.ufos.filter((u) => u.d > run.d - 700);

  // A meteor lands a moment before the raft gets there, and stays as a rock.
  run.meteors = run.meteors.filter((m) => {
    if (run.d < m.d - 140) return true;
    run.obstacles.push({ kind: "rock", hot: true, ...m });
    events.push({ type: "landed", x: m.x, d: m.d });
    return false;
  });

  const flying = run.air > 0;
  const exposed = () => run.safe === 0 && run.turbo === 0 && !run.over;

  run.things = run.things.filter((thing) => {
    if (thing.d < run.d - 500) return false;
    if (thing.kind === "surge") {
      if (run.d < thing.d) return true;
      run.surge = SURGE_TIME;
      events.push({ type: "surge", x: run.x, d: run.d });
      return false;
    }
    if (flying) return true;
    const dx = thing.x - run.x;
    const distance = Math.hypot(dx, thing.d - run.d);
    if (thing.kind === "whirl") {
      if (distance < thing.r)
        run.vx += Math.sign(dx) * 1400 * (1 - distance / thing.r) * dt;
      if (distance < 24 && exposed()) hurt(run, events, "whirl");
      return true;
    }
    if (distance > thing.r + 16) return true;
    if (thing.kind === "duck") run.ducks += 1;
    if (thing.kind === "life") run.lives = Math.min(LIVES, run.lives + 1);
    if (thing.kind === "bubble") run.shield = true;
    if (thing.kind === "rocket") run.turbo = TURBO_TIME;
    if (thing.kind === "ramp") run.air = AIR_TIME;
    events.push({ type: thing.kind, x: thing.x, d: thing.d });
    return false;
  });

  if (!flying && run.air === 0) {
    for (const ufo of run.ufos)
      if (
        exposed() &&
        Math.abs(ufo.d - run.d) < 46 &&
        Math.abs(ufoX(ufo, run) - run.x) < 44
      )
        hurt(run, events, "ufo");

    if (run.turbo > 0) {
      run.obstacles = run.obstacles.filter((o) => {
        if (!touches(run, o)) return true;
        events.push({ type: "smash", x: o.x, d: o.d });
        return false;
      });
    } else if (exposed()) {
      const hit = run.obstacles.find((o) => touches(run, o));
      if (hit)
        hurt(run, events, hit.kind === "rock" && hit.hot ? "meteor" : "water");
    }
  }
  return events;
}

export function lastPassed(d: number) {
  return BANNERS.filter((b) => b.d <= d).pop();
}
