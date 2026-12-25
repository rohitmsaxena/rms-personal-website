/** A few synthesized blips. Silent until the player turns sound on. */

type Wave = OscillatorType;
const SOUNDS: Record<string, [Wave, number, number, number]> = {
  hit: ["square", 170, 45, 0.28],
  over: ["square", 300, 38, 0.9],
  pop: ["sine", 900, 220, 0.16],
  smash: ["square", 240, 80, 0.12],
  duck: ["sine", 740, 1180, 0.12],
  pickup: ["triangle", 480, 980, 0.22],
  rocket: ["sawtooth", 180, 900, 0.55],
  ramp: ["sine", 300, 900, 0.3],
  landed: ["sawtooth", 130, 28, 0.5],
  ufo: ["sine", 980, 320, 0.7],
  warn: ["triangle", 520, 390, 0.3],
  surge: ["triangle", 90, 300, 0.7],
};

let context: AudioContext | null = null;

export function setSound(on: boolean) {
  if (on) {
    context ??= new AudioContext();
    void context.resume();
  } else void context?.suspend();
}

export function play(name: string) {
  const sound = SOUNDS[name];
  if (!context || context.state !== "running" || !sound) return;
  const [type, from, to, seconds] = sound;
  const now = context.currentTime;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
  osc.connect(gain).connect(context.destination);
  osc.start(now);
  osc.stop(now + seconds);
}
