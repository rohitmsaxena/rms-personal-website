import { useCallback, useEffect, useRef, useState } from "react";
import {
  Cause,
  lastPassed,
  LIVES,
  newRun,
  PX_PER_METER,
  Run,
  RunEvent,
  score,
  step,
} from "./run";
import { AHEAD, createScene } from "./scene3d";
import { play, setSound } from "./sound";

const BEST_KEY = "raft-best-score";

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(points: number) {
  try {
    localStorage.setItem(BEST_KEY, String(points));
  } catch {
    // Private browsing: the best run just isn't kept.
  }
}

const ENDINGS: Record<Cause, string> = {
  water: "You flipped",
  meteor: "Flattened by a meteor",
  ufo: "Abducted",
  whirl: "Down the drain",
  kraken: "Dragged under",
  sky: "Struck by lightning",
};

/** What to say, and which sound to play, when something happens. */
const NEWS: Partial<Record<string, [string, string]>> = {
  "warn meteor": ["Meteors incoming", "warn"],
  "warn ufo": ["They're here", "ufo"],
  "warn whirl": ["Whirlpool ahead", "warn"],
  "warn falls": ["Waterfall. Hang on", "warn"],
  "warn fork": ["The river forks. Pick a side", "warn"],
  "warn kraken": ["Something is down there", "warn"],
  "warn narrows": ["The canyon narrows", "warn"],
  surge: ["Dam release. Hold on", "surge"],
  today: ["You reached today. Reality ends here", "surge"],
  "warn portal": ["A portal. Fall in", "ufo"],
  "warn upside": ["Reality is melting", "warn"],
  magnet: ["Magnet: wins come to you", "pickup"],
  clock: ["Slow motion", "pickup"],
  "warn sky": ["The sky is cracking", "landed"],
  "warn god": ["It sees you", "over"],
  "warn universe1": ["A universe of lava", "surge"],
  "warn universe2": ["A universe with nothing in it", "surge"],
  "warn universe3": ["A very loud universe", "surge"],
  "warn universe0": ["Somewhere stormy again", "surge"],
  "gate eMetric": ["eMetric: pop quiz ahead", "pickup"],
  "gate HEB": ["HEB: loose prescriptions in aisle 5", "pickup"],
  "gate iHeartMedia": ["iHeartMedia: unskippable ad breaks", "pickup"],
  "gate Target": ["Target: the 2% of devices that fought back", "pickup"],
  "gate Revacomm": ["Revacomm: this stretch is redacted", "pickup"],
  "gate XeroShoes": ["XeroShoes: barefoot through bare metal", "pickup"],
  "gate OneMain Financial": ["OneMain: decades of COBOL ahead", "pickup"],
  "gate NoPortage": ["NoPortage: finally, just a river", "pickup"],
  "gate Slingshot Aerospace": ["Slingshot: entering low river orbit", "pickup"],
  paint: ["Fresh paint, +50", "pickup"],
  feather: ["You're a bird. Mind the storm clouds", "ufo"],
  rocket: ["Rocket fuel", "rocket"],
  bubble: ["Bubble shield", "pickup"],
  life: ["Spare raft", "pickup"],
  ramp: ["Air time", "ramp"],
  flip: ["Backflip, +150", "pickup"],
  pop: ["Shield popped", "pop"],
  duck: ["", "duck"],
  jump: ["", "ramp"],
  smash: ["", "smash"],
  splashdown: ["", "smash"],
  landed: ["", "landed"],
  hit: ["", "hit"],
};

interface Result {
  cause: Cause;
  points: number;
  meters: number;
  ducks: number;
  flips: number;
  reached: string;
  record: boolean;
}

interface Finger {
  x0: number;
  y0: number;
  x: number;
  y: number;
  jumps: number;
}

/** Where the page drew its raft, and how long, when the game was launched. */
export interface Origin {
  x: number;
  y: number;
  px: number;
}

/** The overhead shot holds while the game opens out, then the camera dives. */
const HOLD_MS = 500;
const DIVE_MS = 1500;

export default function RaftGame({
  onClose,
  from,
}: {
  onClose: () => void;
  from?: Origin;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const pausedRef = useRef(false);
  const roundRef = useRef(0);
  /** The on-screen Jump and Slow buttons, for phones. */
  const padRef = useRef({ jump: false, slow: false });
  const [lives, setLives] = useState(LIVES);
  const [ducks, setDucks] = useState(0);
  const [hint, setHint] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sound, setSoundOn] = useState(false);
  const [broken, setBroken] = useState(false);
  const [toast, setToast] = useState({ id: 0, text: "" });
  const [result, setResult] = useState<Result | null>(null);

  const pause = useCallback((value: boolean) => {
    pausedRef.current = value;
    setPaused(value);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) dialog?.showModal();
    // The game opens like an iris, from the page's raft outwards.
    if (from && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const at = `at ${from.x}px ${from.y}px`;
      dialog?.animate(
        [
          { clipPath: `circle(0px ${at})` },
          { clipPath: `circle(150vmax ${at})` },
        ],
        { duration: 600, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)" },
      );
    }
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = overflow;
      setSound(false);
      dialog?.close();
    };
  }, []);

  useEffect(() => {
    if (result || paused) againRef.current?.focus();
  }, [result, paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scene = createScene(canvas, calm);
    if (!scene) {
      setBroken(true);
      return;
    }

    const keys = new Set<string>();
    const fingers = new Map<number, Finger>();
    let jump = false;
    let run: Run = newRun();
    let round = roundRef.current;
    let last = 0;
    let frame = 0;
    // The opening dive from the page's raft down into the river.
    const dive = from && !calm ? from : undefined;
    let diveStart = 0;
    let diving = true;

    const resize = () => scene.resize(canvas.clientWidth, canvas.clientHeight);

    const steering = () => {
      const key = Number(keys.has("right")) - Number(keys.has("left"));
      const finger = [...fingers.values()].pop();
      // On a touch screen the raft heads for wherever the finger is.
      const onScreen =
        key || !finger
          ? key
          : Math.max(-1, Math.min(1, (finger.x - scene.raftScreenX()) / 36));
      return onScreen;
    };
    const braking = () => keys.has("brake") || padRef.current.slow;

    const react = (event: RunEvent, now: Run) => {
      const news =
        NEWS[event.what ? `${event.type} ${event.what}` : event.type];
      if (news?.[0]) setToast((t) => ({ id: t.id + 1, text: news[0] }));
      if (news) play(now.over ? "over" : news[1]);
      scene.burst(event, now);
      if (event.type === "duck") setDucks(now.ducks);
      if (["hit", "life", "gate"].includes(event.type)) setLives(now.lives);
      // A buzz on phones that support it.
      if (event.type === "hit")
        navigator.vibrate?.(now.over ? [80, 60, 220] : 60);
      if (event.type === "hit" && now.over) {
        const points = score(now);
        const record = points > readBest();
        if (record) saveBest(points);
        setResult({
          cause: now.cause,
          points,
          meters: Math.floor(now.d / PX_PER_METER),
          ducks: now.ducks,
          flips: now.flips,
          reached: lastPassed(now.d)?.label ?? "",
          record,
        });
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (round !== roundRef.current) {
        round = roundRef.current;
        run = newRun();
        scene.reset();
      }
      const dt = Math.min(0.033, (now - last) / 1000 || 0);
      last = now;
      const input = {
        steer: steering(),
        jump: jump || padRef.current.jump,
        brake: braking(),
      };
      jump = padRef.current.jump = false;
      if (pausedRef.current) return scene.render(run, 0, 0);
      diveStart ||= now;
      const k = dive
        ? Math.min(1, Math.max(0, now - diveStart - HOLD_MS) / DIVE_MS)
        : 1;
      if (k < 1) {
        // Hold the raft still while the camera comes down. The water still flows.
        run.t += dt;
        return scene.render(run, 0, dt, { k, ...dive! });
      }
      if (diving) {
        diving = false;
        setHint(true);
      }
      // Beyond the end of a run the water keeps moving, slowly.
      if (run.over) run = { ...run, d: run.d + 40 * dt, t: run.t + dt };
      for (const event of step(run, input, dt, AHEAD)) react(event, run);
      if (scoreRef.current && !run.over)
        scoreRef.current.textContent = score(run).toLocaleString();
      scene.render(run, input.steer, dt);
    };

    const KEYS: Record<string, string> = {
      ArrowLeft: "left",
      a: "left",
      ArrowRight: "right",
      d: "right",
      ArrowDown: "brake",
      s: "brake",
      ArrowUp: "jump",
      w: "jump",
      " ": "jump",
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const action = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      // Leave the keys alone while a panel is up, so its buttons work.
      if (!action || pausedRef.current || run.over) return;
      e.preventDefault();
      if (action === "jump") jump ||= !e.repeat;
      else keys.add(action);
      setHint(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const action = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (action) keys.delete(action);
    };
    const onDown = (e: PointerEvent) => {
      fingers.set(e.pointerId, {
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        y: e.clientY,
        jumps: 0,
      });
      canvas.setPointerCapture(e.pointerId);
      setHint(false);
    };
    const onMove = (e: PointerEvent) => {
      const finger = fingers.get(e.pointerId);
      if (!finger) return;
      finger.x = e.clientX;
      finger.y = e.clientY;
    };
    const onUp = (e: PointerEvent) => fingers.delete(e.pointerId);
    const onAway = () => {
      keys.clear();
      fingers.clear();
      if (!run.over) pause(true);
    };
    const onVisibility = () => document.hidden && onAway();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onAway);
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.dispose();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onAway);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [pause]);

  const again = () => {
    roundRef.current += 1;
    setResult(null);
    setLives(LIVES);
    setDucks(0);
    setToast((t) => ({ id: t.id, text: "" }));
    setHint(true);
    pause(false);
  };

  const panel =
    "absolute top-[38%] left-1/2 w-[min(23rem,calc(100%-2.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 text-ink";
  const primary =
    "min-h-11 rounded-full bg-raft px-6 py-2.5 font-semibold text-ink hover:bg-deep hover:text-white";
  const secondary =
    "min-h-11 px-3 py-2.5 font-semibold underline decoration-2 underline-offset-4";
  const pad =
    "pointer-events-auto size-20 touch-none rounded-full border-2 border-white/80 bg-ink/70 text-lg font-bold text-white select-none active:bg-raft active:text-ink";
  const pill =
    "min-h-11 rounded-full px-4 font-semibold text-ink hover:bg-raft";

  return (
    <dialog
      ref={dialogRef}
      aria-label="Raft run"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden overscroll-none bg-deep select-none backdrop:bg-transparent"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        role="img"
        aria-label="A raft running a canyon river in 3D. Steer around rocks and logs, jump them, and brake."
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-5">
        <div className="flex min-h-11 items-center gap-2 rounded-full bg-white px-3 py-2 font-bold text-ink tabular-nums sm:gap-3 sm:px-4 sm:text-lg">
          <span ref={scoreRef}>0</span>
          <span
            className="flex gap-1"
            role="img"
            aria-label={`${lives} of ${LIVES} rafts left`}
          >
            {Array.from({ length: LIVES }, (_, i) => (
              <span
                key={i}
                className={`h-5 w-2.5 rounded-full ${i < lives ? "bg-raft" : "bg-shallow"}`}
              />
            ))}
          </span>
          {ducks > 0 && (
            <span>
              {ducks} {ducks === 1 ? "win" : "wins"}
            </span>
          )}
        </div>
        <div className="pointer-events-auto flex gap-2">
          <button
            type="button"
            aria-pressed={sound}
            onClick={() => {
              setSound(!sound);
              setSoundOn(!sound);
            }}
            className={`${pill} ${sound ? "bg-raft" : "bg-white"}`}
          >
            Sound
            <span className="max-sm:hidden">{sound ? " on" : " off"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className={`${pill} bg-white`}
          >
            Leave
          </button>
        </div>
      </div>

      {toast.text && !result && (
        <p
          key={toast.id}
          role="status"
          className="pointer-events-none absolute inset-x-4 top-[4.75rem] animate-[toast_2.4s_ease-out_forwards] text-center sm:top-24"
        >
          <span className="inline-block rounded-full bg-ink px-5 py-2 text-xl font-extrabold text-white">
            {toast.text}
          </span>
        </p>
      )}

      {!result && !paused && !broken && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pointer-fine:hidden">
          <button
            type="button"
            className={pad}
            onPointerDown={() => {
              padRef.current.slow = true;
              setHint(false);
            }}
            onPointerUp={() => (padRef.current.slow = false)}
            onPointerLeave={() => (padRef.current.slow = false)}
            onPointerCancel={() => (padRef.current.slow = false)}
          >
            Slow
          </button>
          <button
            type="button"
            className={pad}
            onPointerDown={() => {
              padRef.current.jump = true;
              setHint(false);
            }}
          >
            Jump
          </button>
        </div>
      )}

      {hint && !result && !paused && !broken && (
        <p className="pointer-events-none absolute inset-x-4 top-[30%] text-center">
          <span className="inline-block max-w-[24rem] rounded-2xl bg-ink/85 px-5 py-3 text-lg font-bold text-white">
            <span className="hidden pointer-fine:inline">
              Arrow keys steer, Space jumps, down arrow slows.
            </span>
            <span className="pointer-fine:hidden">
              Drag to steer. Jump and Slow are below.
            </span>
            <br />
            <span className="text-[#39ff88]">Green glow: grab it.</span>{" "}
            <span className="text-[#ff8080]">Red ring: dodge it.</span>
          </span>
        </p>
      )}

      {broken && (
        <div className={panel}>
          <h2 className="text-3xl font-extrabold tracking-tight">
            No river today
          </h2>
          <p className="mt-2">
            This browser can't draw 3D graphics, which the game needs. Try
            another browser, or turn on hardware acceleration.
          </p>
          <div className="mt-5">
            <button type="button" onClick={onClose} className={primary}>
              Back to site
            </button>
          </div>
        </div>
      )}

      {paused && !result && !broken && (
        <div className={panel}>
          <h2 className="text-3xl font-extrabold tracking-tight">Eddied out</h2>
          <p className="mt-2">Your run is paused.</p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              ref={againRef}
              type="button"
              onClick={() => pause(false)}
              className={primary}
            >
              Keep going
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className={panel} role="alert">
          <h2 className="text-3xl font-extrabold tracking-tight">
            {ENDINGS[result.cause]}
          </h2>
          <p className="mt-2 text-lg">
            {result.points.toLocaleString()} points
            {result.record ? ", your best run yet." : "."}
          </p>
          <p className="text-muted">
            {result.meters.toLocaleString()} m, {result.ducks}{" "}
            {result.ducks === 1 ? "win" : "wins"}, {result.flips}{" "}
            {result.flips === 1 ? "backflip" : "backflips"}
          </p>
          {!result.record && (
            <p className="text-muted">
              Your best is {readBest().toLocaleString()} points.
            </p>
          )}
          {result.reached && (
            <p className="text-muted">Last gate: {result.reached}</p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button
              ref={againRef}
              type="button"
              onClick={again}
              className={primary}
            >
              Run it again
            </button>
            <button type="button" onClick={onClose} className={secondary}>
              Back to site
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
