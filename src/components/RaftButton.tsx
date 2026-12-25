import { forwardRef, lazy, Suspense, useEffect, useState } from "react";

const RaftGame = lazy(() => import("../game/RaftGame"));

const ASK_AT = 3;
const LAUNCH_AT = 5;

/**
 * An invisible button that rides on the raft. Three quick clicks make it ask,
 * two more launch the game.
 */
const RaftButton = forwardRef<HTMLDivElement, { onNudge: () => void }>(
  function RaftButton({ onNudge }, ref) {
    const [clicks, setClicks] = useState(0);
    const [playing, setPlaying] = useState(false);

    useEffect(() => {
      if (!clicks) return;
      const patience = clicks >= ASK_AT ? 6000 : 900;
      const timer = setTimeout(() => setClicks(0), patience);
      return () => clearTimeout(timer);
    }, [clicks]);

    const click = () => {
      onNudge();
      if (clicks + 1 >= LAUNCH_AT) {
        setClicks(0);
        setPlaying(true);
      } else setClicks(clicks + 1);
    };

    return (
      <div ref={ref} className="absolute top-0 left-0 z-20 h-0 w-0">
        <button
          type="button"
          onClick={click}
          aria-label="Raft"
          className="absolute -top-8 -left-7 h-16 w-14 cursor-pointer touch-manipulation rounded-full select-none focus-visible:outline-3 focus-visible:outline-raft"
        />
        <p
          role="status"
          className={
            clicks >= ASK_AT
              ? "pointer-events-none absolute -top-6 left-9 rounded-lg bg-raft px-4 py-2 text-lg font-bold whitespace-nowrap text-ink"
              : "sr-only"
          }
        >
          {clicks === ASK_AT && "Are you sure?"}
          {clicks > ASK_AT && "Really sure?"}
        </p>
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
