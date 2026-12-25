import {
  AIR_TIME,
  BANNERS,
  centerAt,
  halfWidth,
  LAST_BANNER,
  Meteor,
  Obstacle,
  Run,
  Thing,
  Ufo,
  ufoX,
} from "./run";

const DEEP = "#0f4652";
const LAND = "#d9ebea";
const TREE = "#a9cdc8";
const INK = "#10282d";
const RAFT = "#ffc21a";
const FOAM = "rgba(255,255,255,0.75)";
const FIRE = "#ff6b4a";
const ALIEN = "#9be564";

export interface Splash {
  x: number;
  d: number;
  vx: number;
  vd: number;
  life: number;
}

/** Where the raft sits on screen, as a share of the height. */
export const RAFT_AT = 0.72;

const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

export function draw(
  c: CanvasRenderingContext2D,
  height: number,
  run: Run,
  steer: number,
  splashes: Splash[],
  calm: boolean,
) {
  const { width } = run;
  const raftY = height * RAFT_AT;
  const y = (d: number) => raftY - (d - run.d);
  const near = run.d - (height - raftY) - 20;
  const far = run.d + raftY + 20;

  c.save();
  c.fillStyle = LAND;
  c.fillRect(0, 0, width, height);
  if (!calm && run.sinceHit < 0.3) {
    const shake = (0.3 - run.sinceHit) * 22;
    c.translate(Math.sin(run.sinceHit * 90) * shake, 0);
  }

  trees(c, run, near, far, y);

  const trace = (share: number, from: number, to: number, start: boolean) => {
    const by = from < to ? 14 : -14;
    for (let d = from; by > 0 ? d <= to : d >= to; d += by) {
      const x = centerAt(d, width) + halfWidth(d, width) * share;
      if (start && d === from) c.moveTo(x, y(d));
      else c.lineTo(x, y(d));
    }
  };
  c.beginPath();
  trace(-1, near, far + 14, true);
  trace(1, far + 14, near, false);
  c.closePath();
  c.fillStyle = DEEP;
  c.fill();
  c.strokeStyle = "#fff";
  c.lineWidth = 5;
  c.stroke();

  // Broken current lines, fixed to the water, show how fast it's moving.
  c.strokeStyle = "rgba(127,185,189,0.45)";
  c.lineWidth = 1.5;
  [-0.78, -0.47, -0.16, 0.16, 0.47, 0.78].forEach((share, i) => {
    const length = 190;
    for (let k = Math.floor(near / length) - 1; k * length < far; k++) {
      const from = k * length + noise(k * 7 + i) * 80;
      c.beginPath();
      trace(share, from, from + 50 + noise(k + i * 13) * 70, true);
      c.stroke();
    }
  });

  // Past today the water is uncharted, and it gets dark.
  if (run.d > LAST_BANNER) {
    const dusk = Math.min(0.4, ((run.d - LAST_BANNER) / 1500) * 0.4);
    c.fillStyle = `rgba(8,16,48,${dusk})`;
    c.fillRect(-40, 0, width + 80, height);
  }

  const seen = (d: number) => d > near - 140 && d < far + 140;
  for (const t of run.things)
    if (seen(t.d) && (t.kind === "whirl" || t.kind === "surge"))
      thing(c, t, y(t.d), run);
  for (const o of run.obstacles) if (seen(o.d)) obstacle(c, o, y(o.d), run.t);
  for (const t of run.things)
    if (seen(t.d) && t.kind !== "whirl" && t.kind !== "surge")
      thing(c, t, y(t.d), run);
  for (const m of run.meteors) if (seen(m.d)) target(c, m, y(m.d), run);
  for (const u of run.ufos) if (seen(u.d)) beam(c, u, y(u.d), run);

  if (run.surge > 0) {
    c.strokeStyle = FOAM;
    c.lineWidth = 4;
    for (const back of [58, 84, 110]) {
      c.beginPath();
      for (let i = -1; i <= 1; i += 0.1) {
        const d =
          run.d - back - Math.abs(i) * 26 + Math.sin(run.t * 9 + i * 7) * 4;
        c.lineTo(centerAt(d, width) + halfWidth(d, width) * i * 0.94, y(d));
      }
      c.stroke();
    }
  }

  for (const s of splashes) {
    c.globalAlpha = Math.max(0, s.life);
    c.fillStyle = "#fff";
    c.beginPath();
    c.arc(s.x, y(s.d), 2 + s.life * 4, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;

  raft(c, run, raftY, steer, calm);
  for (const m of run.meteors) if (seen(m.d)) fireball(c, m, y(m.d), run);
  for (const u of run.ufos) if (u.d > near - 600) saucer(c, u, y(u.d), run);

  for (const b of BANNERS)
    if (b.d > near - 40 && b.d < far + 40) banner(c, run, b.d, b.label, y(b.d));
  c.restore();
}

function trees(
  c: CanvasRenderingContext2D,
  run: Run,
  near: number,
  far: number,
  y: (d: number) => number,
) {
  c.fillStyle = TREE;
  const rows = 46;
  for (let k = Math.floor(near / rows) - 1; k * rows < far + 60; k++) {
    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < 6; i++) {
        const id = k * 31 + side * 7 + i * 3.7;
        if (noise(id) < 0.42) continue;
        const d = k * rows + noise(id + 1) * 30;
        const size = 13 + noise(id + 2) * 13;
        const x =
          centerAt(d, run.width) +
          side * (halfWidth(d, run.width) + 34 + i * 74 + noise(id + 3) * 40);
        if (x < -30 || x > run.width + 30) continue;
        c.beginPath();
        for (let p = 0; p < 12; p++) {
          const r = p % 2 ? size * 0.82 : size;
          const a = (p / 12) * Math.PI * 2 + id;
          c.lineTo(x + Math.cos(a) * r, y(d) + Math.sin(a) * r);
        }
        c.closePath();
        c.fill();
      }
    }
  }
}

function thing(c: CanvasRenderingContext2D, t: Thing, y: number, run: Run) {
  c.save();
  c.lineCap = "round";
  if (t.kind === "surge") {
    c.strokeStyle = FOAM;
    c.lineWidth = 4;
    for (const off of [0, 16, 32]) {
      c.beginPath();
      for (let i = -1; i <= 1.01; i += 0.1) {
        const d = t.d - off + Math.sin(i * 9 + run.t * 6) * 5;
        c.lineTo(
          centerAt(d, run.width) + halfWidth(d, run.width) * i * 0.95,
          y + off + Math.sin(i * 9 + run.t * 6) * 5,
        );
      }
      c.stroke();
    }
    c.restore();
    return;
  }
  c.translate(t.x, y);
  if (t.kind === "whirl") {
    c.fillStyle = "rgba(10,50,59,0.55)";
    c.beginPath();
    c.arc(0, 0, t.r, 0, 7);
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.6)";
    c.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      const from = -run.t * (4 - i * 0.7) + i * 1.7;
      c.beginPath();
      c.arc(0, 0, t.r * (0.26 + 0.22 * i), from, from + 4.2);
      c.stroke();
    }
    c.fillStyle = "#06222a";
    c.beginPath();
    c.arc(0, 0, 13, 0, 7);
    c.fill();
    c.restore();
    return;
  }

  // Everything else is worth grabbing, so it sits in a pale ring.
  c.fillStyle = "rgba(255,255,255,0.16)";
  c.beginPath();
  c.arc(0, 0, t.r + 9, 0, 7);
  c.fill();
  c.rotate(Math.sin(run.t * 3 + t.x) * 0.16);
  if (t.kind === "duck") {
    c.fillStyle = "#ffd84a";
    c.beginPath();
    c.ellipse(-1, 2, 10, 8, 0, 0, 7);
    c.arc(5, -6, 5.5, 0, 7);
    c.fill();
    c.fillStyle = "#ff8a3d";
    c.beginPath();
    c.moveTo(9, -8);
    c.lineTo(16, -5.5);
    c.lineTo(9.5, -3);
    c.fill();
    c.fillStyle = INK;
    c.beginPath();
    c.arc(6, -7.5, 1.2, 0, 7);
    c.fill();
  } else if (t.kind === "life") {
    c.lineCap = "butt";
    c.lineWidth = 7;
    c.strokeStyle = "#fff";
    c.beginPath();
    c.arc(0, 0, 11, 0, 7);
    c.stroke();
    c.strokeStyle = FIRE;
    c.setLineDash([8.64, 8.64]);
    c.beginPath();
    c.arc(0, 0, 11, 0, 7);
    c.stroke();
  } else if (t.kind === "bubble") {
    c.fillStyle = "rgba(255,255,255,0.28)";
    c.strokeStyle = "#fff";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 13, 0, 7);
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 8, 3.6, 4.6);
    c.stroke();
  } else if (t.kind === "rocket") {
    c.fillStyle = RAFT;
    c.beginPath();
    c.moveTo(-4, 11);
    c.lineTo(0, 20 + Math.sin(run.t * 30) * 3);
    c.lineTo(4, 11);
    c.fill();
    c.fillStyle = FIRE;
    c.beginPath();
    c.moveTo(0, -17);
    c.lineTo(6, -7);
    c.lineTo(-6, -7);
    c.moveTo(-6, 4);
    c.lineTo(-12, 13);
    c.lineTo(-6, 11);
    c.moveTo(6, 4);
    c.lineTo(12, 13);
    c.lineTo(6, 11);
    c.fill();
    c.fillStyle = "#fff";
    c.beginPath();
    c.roundRect(-6, -8, 12, 20, 3);
    c.fill();
    c.fillStyle = DEEP;
    c.beginPath();
    c.arc(0, -1, 3, 0, 7);
    c.fill();
  } else {
    c.rotate(-Math.sin(run.t * 3 + t.x) * 0.16);
    c.fillStyle = "#8a6240";
    c.beginPath();
    c.roundRect(-24, -16, 48, 34, 5);
    c.fill();
    c.fillStyle = "#b98a5e";
    c.beginPath();
    c.roundRect(-24, -16, 48, 26, 5);
    c.fill();
    c.strokeStyle = "#fff";
    c.lineWidth = 3.5;
    c.lineJoin = "round";
    for (const dy of [-2, 7]) {
      c.beginPath();
      c.moveTo(-10, dy);
      c.lineTo(0, dy - 9);
      c.lineTo(10, dy);
      c.stroke();
    }
  }
  c.restore();
}

/** How far a meteor has fallen, from 0 to 1. It lands 140px before the raft. */
function fallen(m: Meteor, run: Run) {
  return Math.min(1, Math.max(0, (run.d - (m.d - 700)) / 560));
}

function target(c: CanvasRenderingContext2D, m: Meteor, y: number, run: Run) {
  const p = fallen(m, run);
  c.save();
  c.translate(m.x, y);
  c.fillStyle = "rgba(255,107,74,0.22)";
  c.beginPath();
  c.arc(0, 0, m.r + 6, 0, 7);
  c.fill();
  c.strokeStyle = FIRE;
  c.lineWidth = 3;
  c.setLineDash([9, 7]);
  c.lineDashOffset = -run.t * 40;
  c.beginPath();
  c.arc(0, 0, (m.r + 6) * (1 + (1 - p) * 1.6), 0, 7);
  c.stroke();
  c.restore();
}

function fireball(c: CanvasRenderingContext2D, m: Meteor, y: number, run: Run) {
  const p = fallen(m, run);
  if (p === 0) return;
  const x = m.x + (1 - p) * 230;
  const top = y - (1 - p) * 600;
  const size = m.r * (0.55 + 0.45 * p);
  c.save();
  c.lineCap = "round";
  [
    ["rgba(255,107,74,0.35)", size * 1.7, 150],
    ["rgba(255,138,61,0.7)", size * 1.1, 100],
    ["#ffd84a", size * 0.6, 60],
  ].forEach(([color, wide, long]) => {
    c.strokeStyle = color as string;
    c.lineWidth = wide as number;
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x + (long as number) * 0.36, top - (long as number) * 0.93);
    c.stroke();
  });
  c.fillStyle = "#4a3b36";
  c.beginPath();
  c.arc(x, top, size * 0.62, 0, 7);
  c.fill();
  c.restore();
}

function beam(c: CanvasRenderingContext2D, u: Ufo, y: number, run: Run) {
  if (run.d > u.d + 60) return;
  const x = ufoX(u, run);
  c.save();
  c.fillStyle = "rgba(155,229,100,0.16)";
  c.beginPath();
  c.moveTo(x - 17, y - 84);
  c.lineTo(x + 17, y - 84);
  c.lineTo(x + 42, y);
  c.lineTo(x - 42, y);
  c.fill();
  c.fillStyle = "rgba(155,229,100,0.4)";
  c.strokeStyle = ALIEN;
  c.lineWidth = 3;
  c.setLineDash([10, 8]);
  c.lineDashOffset = run.t * 50;
  c.beginPath();
  c.arc(x, y, 42, 0, 7);
  c.fill();
  c.stroke();
  c.restore();
}

function saucer(c: CanvasRenderingContext2D, u: Ufo, y: number, run: Run) {
  // Once the raft is past, it loses interest and leaves in a hurry.
  const gone = Math.max(0, run.d - u.d - 60);
  const x = ufoX(u, run) + gone * 2.2;
  const top = y - 92 - gone * 3 + Math.sin(run.t * 5 + u.phase) * 5;
  c.save();
  c.translate(x, top);
  c.rotate(Math.sin(run.t * 2.3 + u.phase) * 0.07);
  c.fillStyle = "#8fa3a6";
  c.beginPath();
  c.ellipse(0, 4, 48, 17, 0, 0, 7);
  c.fill();
  c.fillStyle = "#dbe5e6";
  c.beginPath();
  c.ellipse(0, 0, 48, 16, 0, 0, 7);
  c.fill();
  c.fillStyle = ALIEN;
  c.beginPath();
  c.ellipse(0, -7, 21, 15, 0, Math.PI, 0);
  c.fill();
  c.fillStyle = "rgba(255,255,255,0.6)";
  c.beginPath();
  c.ellipse(-8, -13, 5, 3, -0.5, 0, 7);
  c.fill();
  for (let i = 0; i < 5; i++) {
    const on = Math.floor(run.t * 7) % 5 === i;
    c.fillStyle = on ? RAFT : DEEP;
    c.beginPath();
    c.arc(-34 + i * 17, 3 + (2 - Math.abs(i - 2)) * 2.5, 3.2, 0, 7);
    c.fill();
  }
  c.restore();
}

function obstacle(
  c: CanvasRenderingContext2D,
  o: Obstacle,
  y: number,
  time: number,
) {
  c.save();
  c.translate(o.x, y);
  c.lineCap = "round";
  if (o.kind === "rock") {
    // Water piles up on the upstream side and trails off downstream.
    c.strokeStyle = FOAM;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, o.r + 5, 0.15 * Math.PI, 0.85 * Math.PI);
    c.stroke();
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-o.r - 3, -2);
    c.quadraticCurveTo(-o.r, -o.r, -o.r * 0.55, -o.r * 1.9);
    c.moveTo(o.r + 3, -2);
    c.quadraticCurveTo(o.r, -o.r, o.r * 0.55, -o.r * 1.9);
    c.stroke();
    const shape = (scale: number, dx: number, dy: number) => {
      c.beginPath();
      for (let p = 0; p < 9; p++) {
        const a = (p / 9) * Math.PI * 2 + o.seed;
        const r = o.r * scale * (0.86 + noise(o.seed + p) * 0.18);
        c.lineTo(Math.cos(a) * r + dx, Math.sin(a) * r + dy);
      }
      c.closePath();
      c.lineJoin = "round";
      c.fill();
    };
    c.fillStyle = o.hot ? "#4a3b36" : "#7f979b";
    shape(1, 0, 0);
    c.fillStyle = o.hot ? "#ff8a3d" : "#b4c5c6";
    shape(0.62, -o.r * 0.12, -o.r * 0.14);
    if (o.hot) {
      c.fillStyle = "#ffd84a";
      shape(0.3, -o.r * 0.12, -o.r * 0.14);
      c.fillStyle = "rgba(255,255,255,0.5)";
      for (let i = 0; i < 3; i++) {
        const rise = (time * 0.8 + i / 3) % 1;
        c.globalAlpha = 1 - rise;
        c.beginPath();
        c.arc((i - 1) * o.r * 0.6, -o.r - rise * 46, 5 + rise * 9, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
    }
  } else {
    // On screen, distance runs upwards, so the tilt flips.
    c.rotate(-o.tilt);
    c.strokeStyle = FOAM;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(-o.half, 15);
    c.lineTo(o.half, 15);
    c.stroke();
    c.strokeStyle = "#8a6240";
    c.lineWidth = 18;
    c.beginPath();
    c.moveTo(-o.half, 0);
    c.lineTo(o.half, 0);
    c.moveTo(o.half * 0.3, 0);
    c.lineTo(o.half * 0.3 + 9, -13);
    c.stroke();
    c.strokeStyle = "#b98a5e";
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(-o.half + 3, -3);
    c.lineTo(o.half - 6, -3);
    c.stroke();
  }
  c.restore();
}

function raft(
  c: CanvasRenderingContext2D,
  run: Run,
  y: number,
  steer: number,
  calm: boolean,
) {
  // In the air: bigger, with a shadow left behind on the water.
  const lift =
    Math.sin(Math.PI * (1 - run.air / AIR_TIME)) * (run.air > 0 ? 1 : 0);
  if (lift > 0) {
    c.fillStyle = "rgba(6,34,42,0.4)";
    c.beginPath();
    c.ellipse(run.x + lift * 16, y + lift * 26, 15, 27, 0, 0, 7);
    c.fill();
  }
  c.save();
  c.translate(run.x, y);
  if (run.shield) {
    c.fillStyle = "rgba(255,255,255,0.16)";
    c.strokeStyle = "rgba(255,255,255,0.9)";
    c.lineWidth = 2.5;
    c.beginPath();
    c.arc(0, 0, 42 + Math.sin(run.t * 6) * 1.5, 0, 7);
    c.fill();
    c.stroke();
  }
  let turn = run.vx / 700;
  if (!calm && run.air > 0) turn += Math.PI * 2 * (1 - run.air / AIR_TIME);
  if (!calm && run.sinceHit < 0.7)
    turn += Math.PI * 2 * (1 - Math.pow(1 - run.sinceHit / 0.7, 3));
  c.rotate(turn);
  if (run.safe > 0 && !run.over)
    c.globalAlpha = calm ? 0.55 : Math.sin(run.safe * 22) > 0 ? 1 : 0.4;
  c.scale(0.86 + lift * 0.5, 0.86 + lift * 0.5);
  if (run.turbo > 0) {
    const flick = 1 + Math.sin(run.t * 40) * 0.2;
    c.fillStyle = FIRE;
    c.beginPath();
    c.moveTo(-13, 30);
    c.lineTo(0, 30 + 58 * flick);
    c.lineTo(13, 30);
    c.fill();
    c.fillStyle = "#ffd84a";
    c.beginPath();
    c.moveTo(-7, 30);
    c.lineTo(0, 30 + 34 * flick);
    c.lineTo(7, 30);
    c.fill();
  }
  c.fillStyle = run.over ? "#d99e00" : RAFT;
  c.beginPath();
  c.roundRect(-19, -34, 38, 68, 19);
  c.fill();
  if (!run.over) {
    c.fillStyle = "#0a323b";
    c.beginPath();
    c.roundRect(-9, -22, 18, 44, 9);
    c.fill();
    // The paddle digs in on the side opposite the turn.
    const stroke = steer * (0.35 + 0.3 * Math.sin(run.d / 26));
    c.rotate(-0.2 + stroke);
    c.strokeStyle = "#fff";
    c.lineCap = "round";
    c.lineWidth = 3.5;
    c.beginPath();
    c.moveTo(-34, 0);
    c.lineTo(34, 0);
    c.stroke();
    c.lineWidth = 10;
    c.beginPath();
    c.moveTo(-38, 0);
    c.lineTo(-28, 0);
    c.moveTo(28, 0);
    c.lineTo(38, 0);
    c.stroke();
  }
  c.restore();
}

function banner(
  c: CanvasRenderingContext2D,
  run: Run,
  d: number,
  label: string,
  y: number,
) {
  const center = centerAt(d, run.width);
  const half = halfWidth(d, run.width) + 12;
  c.strokeStyle = INK;
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(center - half, y);
  c.lineTo(center + half, y);
  c.stroke();
  c.font = '700 19px "Overpass Variable", sans-serif';
  const wide = Math.min(c.measureText(label).width + 32, half * 2 - 20);
  c.fillStyle = "#fff";
  c.beginPath();
  c.roundRect(center - wide / 2, y - 19, wide, 38, 6);
  c.fill();
  c.fillStyle = INK;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(label, center, y + 2, wide - 20);
}
