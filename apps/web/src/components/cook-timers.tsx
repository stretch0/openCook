import { Fragment, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { formatTimer, stepTimers } from '@opencook/domain';
import { timerSchema } from '@opencook/schemas';
import { Button, buttonClass } from '@opencook/ui';
import { api } from '../lib/api';
import { type AlertState, alertState, enableAlerts } from '../lib/push';

export type Timer = {
  id: number;
  /** On the timer bar, e.g. "Step 2". */
  label: string;
  /** In the notification, e.g. "Tomato soup, step 2". */
  fullLabel: string;
  endsAt: number;
  /** The server's copy, which rings by notification if the phone is locked. */
  serverId?: string;
};

/**
 * Kitchen timers: start, count down, buzz and beep when done. With
 * notifications on, the server also rings them, so they're heard with the
 * screen locked.
 */
export function useTimers(path: string) {
  const [timers, setTimers] = useState<Timer[]>([]);
  const [alerts, setAlerts] = useState<AlertState>(alertState);
  const now = useNow(timers.length > 0);
  useTimerAlerts(timers, now);

  const ring = async (timer: Timer) => {
    const seconds = Math.ceil((timer.endsAt - Date.now()) / 1000);
    if (seconds < 1) return;
    try {
      const { id } = await api('/timers', timerSchema, {
        method: 'POST',
        body: JSON.stringify({ label: timer.fullLabel, seconds, path }),
      });
      setTimers((t) =>
        t.map((x) => (x.id === timer.id ? { ...x, serverId: id } : x)),
      );
    } catch {
      // Offline: the page still beeps.
    }
  };

  return {
    timers,
    now,
    alerts,
    start: (label: string, seconds: number, fullLabel = label) => {
      const timer = {
        id: Date.now(),
        label,
        fullLabel,
        endsAt: Date.now() + seconds * 1000,
      };
      setTimers((t) => [...t, timer]);
      if (alerts === 'on') {
        void enableAlerts().then((ok) => {
          if (ok) void ring(timer);
        });
      }
    },
    dismiss: (id: number) => {
      const timer = timers.find((x) => x.id === id);
      setTimers((t) => t.filter((x) => x.id !== id));
      if (timer?.serverId) {
        void api(`/timers/${timer.serverId}`, z.undefined(), {
          method: 'DELETE',
        }).catch(() => undefined);
      }
    },
    /** Ask for notifications, then have the server ring what's running. */
    enableAlerts: async () => {
      const ok = await enableAlerts();
      setAlerts(alertState());
      if (ok) for (const t of timers) if (!t.serverId) void ring(t);
    },
  };
}

/** Running timers, pinned while you scroll; tap one to dismiss it. */
export function TimerBar({
  timers,
  now,
  onDismiss,
  alerts,
  onEnableAlerts,
}: {
  timers: Timer[];
  now: number;
  onDismiss: (id: number) => void;
  alerts: AlertState;
  onEnableAlerts: () => void;
}) {
  if (!timers.length) return null;
  return (
    <div className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b border-border bg-bg/95 px-4 py-2 backdrop-blur">
      {timers.map((t) => {
        const left = Math.ceil((t.endsAt - now) / 1000);
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onDismiss(t.id)}
            className={`rounded-full px-3 py-1 text-sm font-medium tabular-nums ${
              left <= 0
                ? 'animate-pulse bg-danger text-on-danger'
                : 'bg-accent-soft text-accent-text'
            }`}
            aria-label={`${t.label} timer, ${left <= 0 ? 'done' : formatTimer(left) + ' left'}. Tap to dismiss.`}
          >
            ⏱ {left <= 0 ? 'Done!' : formatTimer(left)} · {t.label}
          </button>
        );
      })}
      {alerts === 'off' && (
        <Button variant="secondary" size="sm" onClick={onEnableAlerts}>
          <span aria-hidden="true">🔔</span> Ring when locked
        </Button>
      )}
    </div>
  );
}

/**
 * Asks Android's Clock app to start a timer (AlarmClock.ACTION_SET_TIMER).
 * Experimental: browsers may refuse to open it from a web page.
 */
export function phoneClockLink(seconds: number, label: string) {
  return [
    'intent:#Intent',
    'action=android.intent.action.SET_TIMER',
    `i.android.intent.extra.alarm.LENGTH=${seconds}`,
    `S.android.intent.extra.alarm.MESSAGE=${encodeURIComponent(label)}`,
    'B.android.intent.extra.alarm.SKIP_UI=true',
    'end',
  ].join(';');
}

const onAndroid = () =>
  typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);

/** Timer buttons for the times a step gives: its own timer, or ones it mentions. */
export function StepTimers({
  text,
  timerSeconds,
  label,
  onStart,
}: {
  text: string;
  timerSeconds: number | null;
  /** What the timer is for, e.g. "Tomato soup, step 2". */
  label: string;
  onStart: (seconds: number) => void;
}) {
  const options = stepTimers(text, timerSeconds);
  if (!options.length) return null;
  const android = onAndroid();
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((d, i) => (
        <Fragment key={i}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onStart(d.seconds)}
          >
            ⏱ Start {d.text} timer
          </Button>
          {android && (
            <a
              className={buttonClass({ variant: 'secondary', size: 'sm' })}
              href={phoneClockLink(d.seconds, label)}
            >
              On phone clock
            </a>
          )}
        </Fragment>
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
