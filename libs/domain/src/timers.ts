import { NUMBER_PATTERN, parseNumber } from './quantity.js';

export type FoundDuration = { text: string; seconds: number };

const DURATION = new RegExp(
  `(${NUMBER_PATTERN})(?:\\s*(?:-|–|to)\\s*(${NUMBER_PATTERN}))?\\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\\b`,
  'gi',
);

const UNIT_SECONDS: Record<string, number> = { h: 3600, m: 60, s: 1 };

/**
 * Durations mentioned in a step, for offering timers in cooking mode:
 * "Simmer for 20-25 minutes" → 25 minutes (the longer end, so it's done).
 */
export function findDurations(text: string): FoundDuration[] {
  const out: FoundDuration[] = [];
  for (const m of text.matchAll(DURATION)) {
    const low = parseNumber(m[1]);
    const high = m[2] ? parseNumber(m[2]) : null;
    const unit = m[3].toLowerCase()[0];
    // A bare "m" or "s" after a number is too ambiguous ("2 m" could be metres).
    if (m[3].length === 1 && unit !== 'h') continue;
    const amount = high ?? low;
    if (amount === null || amount <= 0) continue;
    out.push({ text: m[0], seconds: Math.round(amount * UNIT_SECONDS[unit]) });
  }
  return out;
}

/** 90 → "1:30", 3700 → "1:01:40". */
export function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** 300 → "5 minutes", 90 → "1:30", 5400 → "1 hour 30 minutes". */
export function durationLabel(seconds: number): string {
  if (seconds % 60) return formatTimer(seconds);
  const h = Math.floor(seconds / 3600);
  const m = (seconds % 3600) / 60;
  const part = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (!h) return part(m, 'minute');
  return m ? `${part(h, 'hour')} ${part(m, 'minute')}` : part(h, 'hour');
}

/**
 * The timers to offer for a step: the times its text mentions, plus the
 * step's own timer when the text doesn't already say it. One per length of
 * time, worded as the recipe words it ("8 to 10 minutes") where it can be.
 */
export function stepTimers(
  text: string,
  timerSeconds: number | null | undefined,
): FoundDuration[] {
  const out: FoundDuration[] = [];
  const seen = new Set<number>();
  for (const d of findDurations(text)) {
    if (seen.has(d.seconds)) continue;
    seen.add(d.seconds);
    out.push(d);
  }
  if (timerSeconds && !seen.has(timerSeconds)) {
    out.unshift({ text: durationLabel(timerSeconds), seconds: timerSeconds });
  }
  return out;
}
