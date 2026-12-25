import { RefObject, useEffect, useRef, useState } from "react";
import { WORK_EXPERIENCE_LIST } from "../data/WorkExperienceList";
import RaftButton from "./RaftButton";

interface RiverProps {
  /** Wraps the hero and the work section. The river is drawn over all of it. */
  containerRef: RefObject<HTMLDivElement | null>;
  heroRef: RefObject<HTMLElement | null>;
}

interface Stop {
  y: number;
  start: number;
}

interface Shape {
  width: number;
  height: number;
  mouth: number;
  end: number;
  center: (y: number) => number;
  half: (y: number) => number;
  water: string;
  currents: string[];
  stops: Stop[];
}

const STEP = 8;
const FIRST_YEAR = Math.min(...WORK_EXPERIENCE_LIST.map((j) => j.start));
const LAST_YEAR = Math.max(...WORK_EXPERIENCE_LIST.map((j) => j.start));

/**
 * The hero is open water. Below it the river narrows with every earlier job,
 * so its width at any point is the experience gathered by that date.
 */
function survey(container: HTMLElement, hero: HTMLElement): Shape {
  const width = container.clientWidth;
  const height = container.clientHeight;
  const top = container.getBoundingClientRect().top;
  const mouth = hero.offsetHeight;
  const wide = width >= 768;

  const stops = [
    ...container.querySelectorAll<HTMLElement>("[data-start]"),
  ].map((el) => ({
    y: el.getBoundingClientRect().top - top + el.offsetHeight / 2,
    start: Number(el.dataset.start),
  }));
  const end = stops[stops.length - 1].y;

  const middle = wide ? Math.max(130, (width - 1120) / 2 + 110) : 30;
  const sway = wide ? 34 : 6;
  const bend = wide ? 95 : 70;
  const thin = wide ? 5 : 3;
  const thick = wide ? 54 : 17;

  const center = (y: number) =>
    middle + sway * Math.sin(Math.max(0, y - mouth) / bend);

  const yearAt = (y: number) => {
    if (y <= stops[0].y) return stops[0].start;
    for (let i = 1; i < stops.length; i++) {
      const a = stops[i - 1];
      const b = stops[i];
      if (y <= b.y)
        return a.start + ((b.start - a.start) * (y - a.y)) / (b.y - a.y);
    }
    return stops[stops.length - 1].start;
  };
  const half = (y: number) =>
    thin +
    ((thick - thin) * (yearAt(y) - FIRST_YEAR)) / (LAST_YEAR - FIRST_YEAR);

  // How far the banks open out towards the hero's full width.
  const flare = (y: number) =>
    y <= mouth ? 1 : Math.exp(-(y - mouth) / (wide ? 34 : 24));
  const left = (y: number) => center(y) - half(y) - flare(y) * middle;
  const right = (y: number) =>
    center(y) + half(y) + flare(y) * (width - middle);

  const rows: number[] = [];
  for (let y = mouth - STEP; y < end; y += y < mouth + 160 ? 2 : STEP)
    rows.push(y);
  rows.push(end);

  const line = (points: [number, number][]) =>
    points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");

  const water = `M${line(rows.map((y) => [left(y), y]))}L${line(
    [...rows].reverse().map((y) => [right(y), y]),
  )}Z`;

  // Currents turn towards the river before the mouth, and always stay inside
  // the banks because this curve is below the flare everywhere.
  const pull = (y: number) =>
    1 / (1 + Math.exp((y - mouth) / (wide ? 34 : 24)));
  const currents = [0.14, 0.32, 0.5, 0.68, 0.86].map((share, i) => {
    const points: [number, number][] = [];
    for (let y = 0; y < end; y += y < mouth + 160 ? 4 : STEP) {
      const ripple =
        Math.sin(y / 110 + i * 1.3) *
        (wide ? 26 : 12) *
        Math.max(0, Math.min(1, (mouth - y) / 160));
      const open = middle + (share - 0.5) * 2 * half(y);
      const x =
        center(y) +
        (share - 0.5) * 2 * half(y) +
        pull(y) * (width * share - open) +
        ripple;
      points.push([x, y]);
    }
    return `M${line(points)}`;
  });

  return { width, height, mouth, end, center, half, water, currents, stops };
}

export default function River({ containerRef, heroRef }: RiverProps) {
  const [shape, setShape] = useState<Shape | null>(null);
  const raftRef = useRef<SVGGElement>(null);
  const hullRef = useRef<SVGGElement>(null);
  const buttonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const hero = heroRef.current;
    if (!container || !hero) return;
    const observer = new ResizeObserver(() =>
      setShape(survey(container, hero)),
    );
    observer.observe(container);
    observer.observe(hero);
    return () => observer.disconnect();
  }, [containerRef, heroRef]);

  // The raft goes where the reader goes.
  useEffect(() => {
    const container = containerRef.current;
    if (!shape || !container) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;

    const place = () => {
      frame = 0;
      const reading =
        window.innerHeight * 0.5 - container.getBoundingClientRect().top;
      const first = shape.mouth + 64;
      const y = still ? first : Math.min(shape.end, Math.max(first, reading));
      const slope = (shape.center(y + 4) - shape.center(y - 4)) / 8;
      const turn = (-Math.atan(slope) * 180) / Math.PI;
      const size = 0.5 + (0.5 * shape.half(y)) / shape.half(shape.mouth);
      const base = shape.width >= 768 ? 1 : 0.52;
      raftRef.current?.setAttribute(
        "transform",
        `translate(${shape.center(y)} ${y}) rotate(${turn}) scale(${size * base})`,
      );
      if (buttonRef.current) {
        buttonRef.current.style.transform = `translate(${shape.center(y)}px, ${y}px)`;
        // How long the raft is drawn, so the game can open on one the same size.
        buttonRef.current.dataset.raft = String(68 * size * base);
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };

    place();
    if (still) return;
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [shape, containerRef]);

  const rock = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    hullRef.current?.animate(
      [0, -16, 12, -6, 0].map((deg) => ({ transform: `rotate(${deg}deg)` })),
      { duration: 380, easing: "ease-out" },
    );
  };

  if (!shape) return null;

  return (
    <>
      <svg
        className="pointer-events-none absolute inset-0"
        width={shape.width}
        height={shape.height}
        aria-hidden="true"
      >
        <path d={shape.water} className="fill-deep" />
        {shape.currents.map((d, i) => (
          <path
            key={i}
            d={d}
            fill="none"
            stroke="#7fb9bd"
            strokeOpacity={0.3}
            strokeWidth={1.25}
          />
        ))}
        {shape.stops.map((stop) => (
          <circle
            key={stop.y}
            cx={shape.center(stop.y)}
            cy={stop.y}
            r={shape.width >= 768 ? 7 : 5}
            className="fill-white stroke-deep"
            strokeWidth={3}
          />
        ))}
        <g ref={raftRef}>
          <g ref={hullRef}>
            <rect
              x={-19}
              y={-34}
              width={38}
              height={68}
              rx={19}
              fill="#ffc21a"
            />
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
          </g>
        </g>
      </svg>
      <RaftButton ref={buttonRef} onNudge={rock} />
    </>
  );
}
