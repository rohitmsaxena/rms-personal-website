import { useCallback, useEffect, useRef, useState } from "react";
import { draw, RAFT_AT, Splash } from "./draw";
import {
  Cause,
  lastPassed,
  LIVES,
  newRun,
  PX_PER_METER,
  Run,
  RunEvent,
  step,
} from "./run";
import { play, setSound } from "./sound";

const BEST_KEY = "raft-best";

function readBest() {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveBest(meters: number) {
  try {
    localStorage.setItem(BEST_KEY, String(meters));
  } catch {
    // Private browsing: the best run just isn't kept.
  }
}

const ENDINGS: Record<Cause, string> = {
  water: "You flipped",
  meteor: "Flattened by a meteor",
  ufo: "Abducted",
  whirl: "Down the drain",
};

/** What to say, and which sound to play, when something happens. */
const NEWS: Partial<Record<string, [string, string]>> = {
  "warn meteor": ["Meteors incoming", "warn"],
  "warn ufo": ["They're here", "ufo"],
  "warn whirl": ["Whirlpool ahead", "warn"],
  surge: ["Dam release. Hold on", "surge"],
  today: ["Uncharted water", "warn"],
  rocket: ["Rocket fuel", "rocket"],
  bubble: ["Bubble shield", "pickup"],
  life: ["Spare raft", "pickup"],
  ramp: ["Air time", "ramp"],
  pop: ["Shield popped", "pop"],
  duck: ["", "duck"],
  smash: ["", "smash"],
  landed: ["", "landed"],
  hit: ["", "hit"],
};

interface Result {
  cause: Cause;
  ducks: number;
  meters: number;
  reached: string;
  record: boolean;
}

export default function RaftGame({ onClose }: { onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const metersRef = useRef<HTMLSpanElement>(null);
  const againRef = useRef<HTMLButtonElement>(null);
  const pausedRef = useRef(false);
  const [round, setRound] = useState(0);
  const [lives, setLives] = useState(LIVES);
  const [hint, setHint] = useState(true);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [ducks, setDucks] = useState(0);
  const [sound, setSoundOn] = useState(false);
  const [toast, setToast] = useState({ id: 0, text: "" });

  const pause = useCallback((value: boolean) => {
    pausedRef.current = value;
    setPaused(value);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog?.open) dialog?.showModal();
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
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const keys = new Set<string>();
    const touches = new Map<number, number>();
    let splashes: Splash[] = [];
    let height = 0;
    let run: Run | null = null;
    let last = 0;
    let frame = 0;

    const resize = () => {
      const width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (!run) run = newRun(width);
      else if (run.width !== width) {
        // The river is a different shape now, so clear it and give a moment.
        const { d } = run;
        run = { ...run, width, obstacles: [], nextRow: d + height, vx: 0 };
        run.safe = Math.max(run.safe, 1);
      }
    };

    const steering = () => {
      const key = Number(keys.has("right")) - Number(keys.has("left"));
      const finger = [...touches.values()].pop();
      if (key || finger === undefined || !run) return key;
      // On a touch screen the raft heads for wherever the finger is.
      return Math.max(-1, Math.min(1, (finger - run.x) / 36));
    };

    const react = (event: RunEvent, now: Run) => {
      const news = NEWS[event.what ? `warn ${event.what}` : event.type];
      if (news?.[0]) setToast((t) => ({ id: t.id + 1, text: news[0] }));
      if (news) play(now.over ? "over" : news[1]);
      if (event.type === "duck") setDucks(now.ducks);
      if (event.type === "hit" || event.type === "life") setLives(now.lives);
      const big = ["hit", "landed", "smash", "splashdown", "pop"];
      if (big.includes(event.type) && !calm) {
        const drops = event.type === "landed" ? 26 : 16;
        for (let i = 0; i < drops; i++) {
          const a = (i / drops) * Math.PI * 2;
          const v = (60 + Math.random() * 120) * (drops > 16 ? 1.6 : 1);
          splashes.push({
            x: event.x,
            d: event.d,
            vx: Math.cos(a) * v,
            vd: Math.sin(a) * v,
            life: 1,
          });
        }
      }
      // A buzz on phones that support it.
      if (event.type === "hit")
        navigator.vibrate?.(now.over ? [80, 60, 220] : 60);
      if (event.type === "hit" && now.over) {
        const meters = Math.floor(now.d / PX_PER_METER);
        const record = meters > readBest();
        if (record) saveBest(meters);
        setResult({
          cause: now.cause,
          ducks: now.ducks,
          meters,
          reached: lastPassed(now.d)?.label ?? "",
          record,
        });
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (!run) return;
      const dt = Math.min(0.033, (now - last) / 1000 || 0);
      last = now;
      const steer = steering();
      if (!pausedRef.current) {
        // Beyond the end of a run the water keeps moving, slowly.
        if (run.over) run = { ...run, d: run.d + 40 * dt, t: run.t + dt };
        const events = step(run, steer, dt, height + 100);
        run.sinceHit += run.over ? dt : 0;
        for (const event of events) react(event, run);
        splashes = splashes
          .map((s) => ({
            ...s,
            x: s.x + s.vx * dt,
            d: s.d + s.vd * dt,
            life: s.life - dt * 1.6,
          }))
          .filter((s) => s.life > 0);
        if (metersRef.current && !run.over)
          metersRef.current.textContent = `${Math.floor(run.d / PX_PER_METER).toLocaleString()} m`;
      }
      draw(context, height, run, steer, splashes, calm);
    };

    const side = (key: string) =>
      key === "ArrowLeft" || key === "a" || key === "A"
        ? "left"
        : key === "ArrowRight" || key === "d" || key === "D"
          ? "right"
          : null;
    const onKeyDown = (e: KeyboardEvent) => {
      const s = side(e.key);
      if (!s) return;
      e.preventDefault();
      keys.add(s);
      setHint(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const s = side(e.key);
      if (s) keys.delete(s);
    };
    const onDown = (e: PointerEvent) => {
      touches.set(e.pointerId, e.clientX);
      canvas.setPointerCapture(e.pointerId);
      setHint(false);
    };
    const onMove = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, e.clientX);
    };
    const onUp = (e: PointerEvent) => touches.delete(e.pointerId);
    const onAway = () => {
      keys.clear();
      touches.clear();
      if (run && !run.over) pause(true);
    };
    const onVisibility = () => document.hidden && onAway();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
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
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onAway);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  }, [round, pause]);

  const again = () => {
    setResult(null);
    setLives(LIVES);
    setDucks(0);
    setToast((t) => ({ id: t.id, text: "" }));
    setHint(true);
    pause(false);
    setRound((n) => n + 1);
  };

  const panel =
    "absolute top-[38%] left-1/2 w-[min(22rem,calc(100%-2.5rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 text-ink";
  const primary =
    "min-h-11 rounded-full bg-raft px-6 py-2.5 font-semibold text-ink hover:bg-deep hover:text-white";
  const secondary =
    "min-h-11 px-3 py-2.5 font-semibold underline decoration-2 underline-offset-4";

  return (
    <dialog
      ref={dialogRef}
      aria-label="Raft run"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-shallow select-none overscroll-none"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full touch-none"
        role="img"
        aria-label="A raft on a river, seen from above. Steer around rocks and logs with the arrow keys, or by dragging a finger."
      />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-5">
        <div className="flex min-h-11 items-center gap-2 rounded-full bg-white px-3 py-2 font-bold sm:gap-3 sm:px-4 sm:text-lg text-ink tabular-nums">
          <span ref={metersRef}>0 m</span>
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
              {ducks} {ducks === 1 ? "duck" : "ducks"}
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
            className={`min-h-11 rounded-full px-4 font-semibold text-ink hover:bg-raft ${sound ? "bg-raft" : "bg-white"}`}
          >
            Sound<span className="max-sm:hidden">{sound ? " on" : " off"}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-full bg-white px-4 font-semibold text-ink hover:bg-raft"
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

      {hint && !result && !paused && (
        <p
          className="pointer-events-none absolute inset-x-5 text-center text-xl font-bold text-white"
          style={{ top: `${RAFT_AT * 100 - 24}%` }}
        >
          <span className="hidden pointer-fine:inline">
            Steer with the left and right arrow keys
          </span>
          <span className="pointer-fine:hidden">
            Touch and drag. The raft follows your finger
          </span>
        </p>
      )}

      {paused && !result && (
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
            {result.meters.toLocaleString()} m
            {result.ducks > 0 &&
              ` and ${result.ducks} ${result.ducks === 1 ? "duck" : "ducks"}`}
            {result.record ? ", your best run yet." : "."}
          </p>
          {!result.record && (
            <p>Your best is {readBest().toLocaleString()} m.</p>
          )}
          {result.reached && (
            <p className="mt-1 text-muted">Last banner: {result.reached}</p>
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
