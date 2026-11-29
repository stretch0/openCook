import { type RecipeKind, recipeKind } from '@opencook/domain';
import type { ReactNode } from 'react';

/**
 * A drawing that stands in for a recipe's photo, picked from what sort of
 * dish it is, on one of three soft colours.
 */
const ART: Record<
  RecipeKind,
  { tone: 'sage' | 'clay' | 'butter'; d: ReactNode }
> = {
  soup: {
    tone: 'clay',
    d: (
      <>
        <path d="M10 30h44c0 12-9.8 20-22 20S10 42 10 30z" />
        <path d="M24 54h16" />
        <path d="M24 22c-3-4 3-6 0-10M32 22c-3-4 3-6 0-10M40 22c-3-4 3-6 0-10" />
      </>
    ),
  },
  stew: {
    tone: 'clay',
    d: (
      <>
        <path d="M10 32h44c0 11-9.8 18-22 18S10 43 10 32z" />
        <path d="M24 54h16" />
        <path d="M15 32c1-6 6-8 10-6 2-5 10-6 13-1 4-3 10 0 11 7" />
        <path d="M30 18c-2-3 2-5 0-8M38 18c-2-3 2-5 0-8" />
      </>
    ),
  },
  salad: {
    tone: 'sage',
    d: (
      <>
        <path d="M10 32h44c0 11-9.8 18-22 18S10 43 10 32z" />
        <path d="M24 54h16" />
        <path d="M18 32c-1-8 4-14 12-14-1 7-5 12-12 14z" />
        <path d="M46 32c1-8-4-14-12-14 1 7 5 12 12 14z" />
        <path d="M32 32c-4-6-4-14 0-18 4 4 4 12 0 18z" />
      </>
    ),
  },
  pasta: {
    tone: 'butter',
    d: (
      <>
        <path d="M8 34h40c0 10-9 16-20 16S8 44 8 34z" />
        <path d="M18 54h20" />
        <path d="M14 34c2-6 5-6 7 0s5 6 7 0 5-6 7 0 5 6 7 0" />
        <path d="M52 8v40M48 8v8a4 4 0 0 0 8 0V8" />
      </>
    ),
  },
  bake: {
    tone: 'butter',
    d: (
      <>
        <path d="M14 32h36v18H14z" />
        <path d="M14 38c4 4 8 0 12 4s8-4 12 0 8 0 12-4" />
        <path d="M32 32v-8" />
        <path d="M32 13c-2.5 3.5-2.5 6 0 7.5 2.5-1.5 2.5-4 0-7.5z" />
      </>
    ),
  },
  bread: {
    tone: 'butter',
    d: (
      <>
        <path d="M10 34c0-10 10-16 22-16s22 6 22 16c0 3-2 4-4 4v12H14V38c-2 0-4-1-4-4z" />
        <path d="M22 26l4 6M30 24l4 6M38 26l4 6" />
      </>
    ),
  },
  breakfast: {
    tone: 'butter',
    d: (
      <>
        <path d="M14 36c-5-9 3-18 12-15 5-8 22-6 23 4 8 3 7 17-3 18-5 7-20 7-24 0-6 0-10-3-8-7z" />
        <circle cx="31" cy="33" r="6" />
      </>
    ),
  },
  drink: {
    tone: 'sage',
    d: (
      <>
        <path d="M20 16h24l-4 36H24z" />
        <path d="M22 28h20" />
        <path d="M36 16l6-10h6" />
      </>
    ),
  },
  fish: {
    tone: 'sage',
    d: (
      <>
        <path d="M8 32c8-10 24-12 34 0-10 12-26 10-34 0z" />
        <path d="M42 32l12-9v18z" />
        <circle cx="18" cy="30" r="1.5" />
        <path d="M27 25c2 4 2 10 0 14" />
      </>
    ),
  },
  meat: {
    tone: 'clay',
    d: (
      <>
        <ellipse
          cx="40"
          cy="24"
          rx="14"
          ry="10"
          transform="rotate(-45 40 24)"
        />
        <path d="M31 33L19 45" />
        <circle cx="15" cy="45" r="3.5" />
        <circle cx="19" cy="49" r="3.5" />
      </>
    ),
  },
  other: {
    tone: 'sage',
    d: (
      <>
        <path d="M14 30h36v12a10 10 0 0 1-10 10H24a10 10 0 0 1-10-10z" />
        <path d="M10 30h44M28 24h8M14 34H8M50 34h6" />
        <path d="M26 18c-2-3 2-5 0-8M38 18c-2-3 2-5 0-8" />
      </>
    ),
  },
};

export function RecipeArt({
  title,
  tags,
  className = '',
}: {
  title: string;
  tags?: readonly string[];
  className?: string;
}) {
  const kind = recipeKind(title, tags);
  const { tone, d } = ART[kind];
  return (
    <div
      className={`recipe-art recipe-art-${tone} grid place-items-center overflow-hidden ${className}`}
      data-kind={kind}
      aria-hidden
    >
      <svg
        viewBox="0 0 64 64"
        className="h-3/5 w-3/5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {d}
      </svg>
    </div>
  );
}
