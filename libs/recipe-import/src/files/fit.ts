import type { z } from 'zod';
import { parseIngredientLine } from '@opencook/domain';
import {
  type CookedInput,
  type ImportFormat,
  type IngredientInput,
  type StepInput,
  cookedInputSchema,
  recipeInputSchema,
} from '@opencook/schemas';
import { isoMinutes } from '../jsonld.js';

/** A photo that came inside the file. */
export type ImportedPhoto = {
  bytes: Uint8Array;
  credit: { name: string; url: string | null } | null;
  sourceUrl: string | null;
};

/** One recipe read from a file, checked and ready for createRecipe. */
export type ImportedRecipe = {
  recipe: z.output<typeof recipeInputSchema>;
  note: string | null;
  cooked: CookedInput[];
  photo: ImportedPhoto | null;
  createdAt: Date | null;
};

/** Each recipe in a file, or why it couldn't be read. */
export type ImportItem =
  | { title: string; ok: true; value: ImportedRecipe }
  | { title: string; ok: false; error: string };

export type RecipeFile = {
  format: ImportFormat;
  items: AsyncIterable<ImportItem>;
};

/** Trims text and cuts it to a length, or null when empty. */
export function cut(v: unknown, max: number): string | null {
  if (typeof v === 'number') v = String(v);
  if (typeof v !== 'string') return null;
  const s = v.replace(/\r\n?/g, '\n').trim();
  return s ? s.slice(0, max).trim() : null;
}

/** An http(s) link, or null. */
export function webUrl(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 2000) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === 'http:' || u.protocol === 'https:'
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/**
 * Minutes from the ways recipe apps write times: "PT1H30M", "1 hr 30 mins",
 * "1h30", "45 minutes", "20" or 20.
 */
export function minutesFrom(v: unknown): number | null {
  if (typeof v === 'number') {
    return Number.isFinite(v) && v > 0 ? Math.min(Math.round(v), 10000) : null;
  }
  if (typeof v !== 'string') return null;
  // One space between words, and a length cap: the patterns below then
  // can't backtrack far, whatever the file holds.
  const s = v.slice(0, 100).trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const iso = isoMinutes(s);
  if (iso != null) return Math.min(iso, 10000);
  if (/^\d+(?:\.\d+)?$/.test(s)) return minutesFrom(Number(s));
  let total = 0;
  let found = false;
  const re =
    /(?<![\d.,])(\d{1,5}(?:[.,]\d{1,3})?) ?(days?|d|hours?|hrs?|h|minutes?|mins?|m)(?![a-z])/g;
  for (const m of s.matchAll(re)) {
    const n = Number(m[1].replace(',', '.'));
    const unit = m[2];
    found = true;
    total += unit.startsWith('d')
      ? n * 1440
      : unit.startsWith('h')
        ? n * 60
        : n;
  }
  // "1h30": minutes written after the hours without a unit.
  const trailing = s.match(/h(?:ours?|rs?)? ?(\d{1,3})$/);
  if (found && trailing) total += Number(trailing[1]);
  return found && total > 0 ? Math.min(Math.round(total), 10000) : null;
}

/** A heading in a block of text: "For the sauce:". */
function heading(line: string): string | null {
  const m = line.match(/^([^\d].{0,79}):$/);
  return m ? m[1].trim() : null;
}

/**
 * Ingredient lines, with headings ("For the sauce:") turned into sections.
 * Lines without a section stay text for createRecipe to parse.
 */
export function ingredientsFrom(
  lines: { text: string; section?: string | null }[],
): IngredientInput[] {
  const out: IngredientInput[] = [];
  let section: string | null = null;
  for (const line of lines) {
    const text = cut(line.text.replace(/\s+/g, ' '), 500);
    if (line.section !== undefined) section = cut(line.section, 100);
    if (!text) continue;
    const h = heading(text);
    if (h) {
      section = h.slice(0, 100);
      continue;
    }
    if (!section) {
      out.push(text);
      continue;
    }
    const parsed = parseIngredientLine(text);
    out.push(
      parsed.name
        ? {
            ...parsed,
            name: parsed.name.slice(0, 200),
            preparation: parsed.preparation?.slice(0, 200) ?? null,
            note: parsed.note?.slice(0, 300) ?? null,
            section,
          }
        : text,
    );
  }
  return out.slice(0, 200);
}

/** Splits a block of directions into steps, keeping headings as sections. */
export function stepsFromText(text: string | null): StepInput[] {
  if (!text) return [];
  return stepsFrom(text.split(/\n+/).map((t) => ({ text: t })));
}

export function stepsFrom(
  steps: { text: string; section?: string | null }[],
): StepInput[] {
  const out: StepInput[] = [];
  let section: string | null = null;
  for (const step of steps) {
    if (step.section !== undefined && step.section !== null) {
      section = cut(step.section, 100);
    }
    const text = cut(
      step.text.replace(/^\s*(?:step\s*)?\d+\s*[.):]\s*/i, ''),
      5000,
    );
    if (!text) continue;
    const h = text.length <= 80 ? heading(text) : null;
    if (h) {
      section = h.slice(0, 100);
      continue;
    }
    out.push(section ? { section, text } : text);
  }
  return out.slice(0, 200);
}

export function tagsFrom(values: unknown[]): string[] {
  const tags = values
    .map((v) => cut(v, 50)?.toLowerCase())
    .filter((t): t is string => !!t);
  return [...new Set(tags)].slice(0, 30);
}

export function servingsOf(n: number | null | undefined): number {
  return n && Number.isFinite(n)
    ? Math.min(Math.max(Math.round(n), 1), 500)
    : 4;
}

/** A date, or null if it isn't one. */
export function dateFrom(v: unknown): Date | null {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  // Paprika writes "2021-03-14 18:22:05".
  const d = new Date(
    typeof v === 'string' && /^\d{4}-\d\d-\d\d \d/.test(v)
      ? v.replace(' ', 'T')
      : v,
  );
  const t = d.getTime();
  return Number.isFinite(t) && t > 0 && t < Date.now() + 86_400_000 ? d : null;
}

export function cookedFrom(entries: unknown[]): CookedInput[] {
  return entries.flatMap((e) => {
    const r = cookedInputSchema.safeParse(e);
    return r.success ? [r.data] : [];
  });
}

export function decodeBase64(
  data: string | null | undefined,
  maxBytes: number,
): Uint8Array | null {
  if (!data) return null;
  const clean = data.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!clean || clean.length > (maxBytes * 4) / 3 + 4) return null;
  if (!/^[A-Za-z0-9+/_-]*=*$/.test(clean)) return null;
  const bytes = Buffer.from(clean, 'base64');
  return bytes.length ? new Uint8Array(bytes) : null;
}

/** Explains a Zod failure in a line. */
export function zodMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Not a recipe openCook can read.';
  const path = issue.path.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}

/** Checks a recipe against what createRecipe accepts. */
export function finish(
  title: string,
  recipe: Record<string, unknown>,
  extra: Omit<ImportedRecipe, 'recipe'>,
): ImportItem {
  const parsed = recipeInputSchema.safeParse(recipe);
  if (!parsed.success) {
    return { title, ok: false, error: zodMessage(parsed.error) };
  }
  return { title, ok: true, value: { recipe: parsed.data, ...extra } };
}

export function failed(title: string, e: unknown): ImportItem {
  return {
    title,
    ok: false,
    error:
      e instanceof Error && e.message
        ? e.message
        : 'Not a recipe openCook can read.',
  };
}

export type FileOptions = {
  /** Largest photo to keep, in bytes. */
  maxPhotoBytes: number;
};
