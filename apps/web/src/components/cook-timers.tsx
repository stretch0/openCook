import { useEffect, useRef, useState } from 'react';
import { findDurations, formatTimer } from '@opencook/domain';

export type Timer = { id: number; label: string; endsAt: number };

/** Kitchen timers: start, count down, buzz and beep when done. */
export function useTimers() {
  const [timers, setTimers] = useState<Timer[]>([]);
  const now = useNow(timers.length > 0);
  useTimerAlerts(timers, now);
  return {
    timers,
    now,
    start: (label: string, seconds: number) =>
      setTimers((t) => [
        ...t,
        { id: Date.now(), label, endsAt: Date.now() + seconds * 1000 },
      ]),
    dismiss: (id: number) => setTimers((t) => t.filter((x) => x.id !== id)),
  };
}

/** Running timers, pinned while you scroll; tap one to dismiss it. */
export function TimerBar({
  timers,
  now,
  onDismiss,
}: {
  timers: Timer[];
  now: number;
  onDismiss: (id: number) => void;
}) {
  if (!timers.length) return null;
  return (
    <div className="sticky top-16 z-20 -mx-4 flex flex-wrap gap-2 border-b border-stone-200 bg-stone-50/95 px-4 py-2 backdrop-blur dark:border-stone-800 dark:bg-stone-950/95">
      {timers.map((t) => {
        const left = Math.ceil((t.endsAt - now) / 1000);
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onDismiss(t.id)}
            className={`rounded-full px-3 py-1 text-sm font-medium tabular-nums ${
              left <= 0
                ? 'animate-pulse bg-red-600 text-white'
                : 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-500'
            }`}
            aria-label={`${t.label} timer, ${left <= 0 ? 'done' : formatTimer(left) + ' left'}. Tap to dismiss.`}
          >
            ⏱ {left <= 0 ? 'Done!' : formatTimer(left)} · {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** Timer buttons for the times a step gives: its own timer, or ones it mentions. */
export function StepTimers({
  text,
  timerSeconds,
  onStart,
}: {
  text: string;
  timerSeconds: number | null;
  onStart: (seconds: number) => void;
}) {
  const found = findDurations(text);
  const options = timerSeconds
    ? [{ text: formatTimer(timerSeconds), seconds: timerSeconds }, ...found]
    : found;
  if (!options.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((d, i) => (
        <button
          key={i}
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onStart(d.seconds)}
        >
          ⏱ Start {d.text} timer
        </button>
      ))}
    </div>
  );
}

function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [running]);
  return now;
}

function useTimerAlerts(timers: Timer[], now: number) {
  const fired = useRef(new Set<number>());
  useEffect(() => {
    for (const t of timers) {
      if (t.endsAt <= now && !fired.current.has(t.id)) {
        fired.current.add(t.id);
        navigator.vibrate?.([300, 150, 300]);
        beep();
      }
    }
  }, [timers, now]);
}

function beep() {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    /* no audio */
  }
}
