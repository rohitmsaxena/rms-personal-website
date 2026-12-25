import {
  forwardRef,
  useCallback,
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

const loadGame = () => import("../game/RaftGame");
const RaftGame = lazy(loadGame);

/** Fills the screen with river from where the raft is, as the raft grows. */
function Launch({
  x,
  y,
  onDone,
}: {
  x: number;
  y: number;
  onDone: () => void;
}) {
  const veilRef = useRef<HTMLDivElement>(null);
  const boatRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const veil = veilRef.current;
    const boat = boatRef.current;
    if (!veil || !boat) return;
    const at = `at ${x}px ${y}px`;
    veil.animate(
      [
        { clipPath: `circle(0px ${at})` },
        { clipPath: `circle(150vmax ${at})` },
      ],
      {
        duration: 900,
        easing: "cubic-bezier(0.6, 0, 0.9, 0.5)",
        fill: "forwards",
      },
    );
    const zoom = boat.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(0.5) rotate(0deg)` },
        {
          transform: `translate(${window.innerWidth / 2}px, ${window.innerHeight * 0.6}px) scale(9) rotate(-10deg)`,
        },
      ],
      {
        duration: 1100,
        easing: "cubic-bezier(0.5, 0, 0.9, 0.6)",
        fill: "forwards",
      },
    );
    zoom.onfinish = onDone;
    return () => zoom.cancel();
  }, [x, y, onDone]);

  return createPortal(
    <div
      ref={veilRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 overflow-hidden bg-deep"
      style={{ clipPath: `circle(0px at ${x}px ${y}px)` }}
    >
      <svg
        ref={boatRef}
        className="absolute -top-[38px] -left-[38px]"
        width={76}
        height={76}
        viewBox="-38 -38 76 76"
      >
        <rect x={-19} y={-34} width={38} height={68} rx={19} fill="#ffc21a" />
        <rect x={-9} y={-22} width={18} height={44} rx={9} fill="#0a323b" />
        <path
          d="M-34 7L34 -7"
          stroke="#fff"
          strokeWidth={3.5}
          strokeLinecap="round"
        />
        <path
          d="M-38 8L-28 6M28 -6L38 -8"
          stroke="#fff"
          strokeWidth={10}
          strokeLinecap="round"
        />
      </svg>
    </div>,
    document.body,
  );
}

/**
 * An invisible button that rides on the raft. The first click asks, the
 * second asks again, and a yes launches the game.
 */
const RaftButton = forwardRef<HTMLDivElement, { onNudge: () => void }>(
  function RaftButton({ onNudge }, ref) {
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [asked, setAsked] = useState(0);
    const [launch, setLaunch] = useState<{ x: number; y: number } | null>(null);
    const [playing, setPlaying] = useState(false);

    // Lose interest if nobody answers.
    useEffect(() => {
      if (!asked) return;
      const timer = setTimeout(() => setAsked(0), 9000);
      return () => clearTimeout(timer);
    }, [asked]);

    // Keep the veil up until the game has covered it.
    useEffect(() => {
      if (!playing || !launch) return;
      const timer = setTimeout(() => setLaunch(null), 500);
      return () => clearTimeout(timer);
    }, [playing, launch]);

    const start = useCallback(() => setPlaying(true), []);

    const go = () => {
      setAsked(0);
      const box = buttonRef.current?.getBoundingClientRect();
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!box || still) setPlaying(true);
      else
        setLaunch({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    };

    const click = () => {
      onNudge();
      // Fetch the game while they make up their mind.
      void loadGame();
      if (asked < 2) setAsked(asked + 1);
      else go();
    };

    return (
      <div ref={ref} className="absolute top-0 left-0 z-20 h-0 w-0">
        <button
          ref={buttonRef}
          type="button"
          onClick={click}
          aria-label="Raft"
          className="absolute -top-8 -left-7 h-16 w-14 cursor-pointer touch-manipulation rounded-full select-none focus-visible:outline-3 focus-visible:outline-raft"
        />
        <div
          className={
            asked
              ? "absolute -top-6 left-9 w-max max-w-[min(19rem,calc(100vw-5.5rem))] rounded-xl bg-raft px-4 py-2.5 text-lg leading-snug font-bold text-ink"
              : "sr-only"
          }
        >
          <p role="status">
            {asked === 1 && "Are you sure?"}
            {asked === 2 &&
              "Really? There's a kraken in there. And meteors. Legal has not signed off on this."}
          </p>
          {asked === 2 && (
            <p className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={go}
                className="min-h-11 rounded-full bg-ink px-5 font-semibold text-white hover:bg-deep"
              >
                Yes, launch
              </button>
              <button
                type="button"
                onClick={() => setAsked(0)}
                className="min-h-11 rounded-full px-4 font-semibold underline decoration-2 underline-offset-4"
              >
                No
              </button>
            </p>
          )}
        </div>
        {launch && <Launch x={launch.x} y={launch.y} onDone={start} />}
        {playing && (
          <Suspense fallback={null}>
            <RaftGame onClose={() => setPlaying(false)} />
          </Suspense>
        )}
      </div>
    );
  },
);

export default RaftButton;
