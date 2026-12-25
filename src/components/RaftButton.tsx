import { forwardRef, lazy, Suspense, useEffect, useRef, useState } from "react";
import type { Origin } from "../game/RaftGame";

const loadGame = () => import("../game/RaftGame");
const RaftGame = lazy(loadGame);

/**
 * An invisible button that rides on the raft. The first click asks, the
 * second asks again, and the third launches the game.
 */
const RaftButton = forwardRef<HTMLDivElement, { onNudge: () => void }>(
  function RaftButton({ onNudge }, ref) {
    const buttonRef = useRef<HTMLButtonElement>(null);
    const [asked, setAsked] = useState(0);
    const [playing, setPlaying] = useState<Origin | true | null>(null);

    // Lose interest if nobody answers.
    useEffect(() => {
      if (!asked) return;
      const timer = setTimeout(() => setAsked(0), 9000);
      return () => clearTimeout(timer);
    }, [asked]);

    const go = () => {
      setAsked(0);
      // Tell the game where the raft is, so it can open on that very spot.
      const box = buttonRef.current?.getBoundingClientRect();
      const px = Number(buttonRef.current?.parentElement?.dataset.raft);
      setPlaying(
        box && px
          ? { x: box.left + box.width / 2, y: box.top + box.height / 2, px }
          : true,
      );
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
          // Start fetching the game as soon as someone shows interest.
          onPointerEnter={() => void loadGame()}
          onFocus={() => void loadGame()}
          aria-label="Raft"
          className="absolute -top-8 -left-7 h-16 w-14 cursor-pointer touch-manipulation rounded-full select-none focus-visible:outline-3 focus-visible:outline-raft"
        />
        <p
          role="status"
          className={
            asked
              ? "pointer-events-none absolute -top-6 left-9 w-max max-w-[min(19rem,calc(100vw-5.5rem))] rounded-xl bg-raft px-4 py-2.5 text-lg leading-snug font-bold text-ink"
              : "sr-only"
          }
        >
          {asked === 1 && "Are you sure?"}
          {asked === 2 &&
            "Really? There's a kraken in there. And meteors. Legal has not signed off on this. Poke the raft again if you must."}
        </p>
        {playing && (
          <Suspense fallback={null}>
            <RaftGame
              from={playing === true ? undefined : playing}
              onClose={() => setPlaying(null)}
            />
          </Suspense>
        )}
      </div>
    );
  },
);

export default RaftButton;
