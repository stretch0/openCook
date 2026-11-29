import { type FormEvent, useState } from 'react';
import type { ImageInfo } from '@opencook/schemas';
import { keepLibraryPhoto, usePhotoSearch } from '../lib/recipes';
import { FormError } from './auth-card';
import { Sheet } from './sheet';

/**
 * Searches Pexels for a picture of the dish. Picking one keeps a copy on
 * this server (with the photographer's credit) and hands it back.
 */
export function PhotoSearchSheet({
  initialQuery,
  onPicked,
  onClose,
}: {
  initialQuery: string;
  onPicked: (image: ImageInfo) => void | Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery.trim());
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data, isFetching, error: searchError } = usePhotoSearch(query, page);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setQuery(text.trim());
    setPage(1);
  };

  const pick = async (id: string) => {
    setSaving(id);
    setError(null);
    try {
      await onPicked(await keepLibraryPhoto(id));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't use that photo");
      setSaving(null);
    }
  };

  return (
    <Sheet label="Find a photo" onClose={onClose}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Find a photo</h2>
        <button
          type="button"
          className="text-sm text-stone-500"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <form onSubmit={onSearch} className="flex gap-2">
        <input
          className="input flex-1"
          aria-label="Search photos"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. chickpea curry"
          enterKeyHint="search"
        />
        <button className="btn-primary" disabled={!text.trim()}>
          Search
        </button>
      </form>
      <FormError
        message={
          error ?? (searchError instanceof Error ? searchError.message : null)
        }
      />
      {data && data.photos.length === 0 && (
        <p className="text-sm text-stone-500">
          No photos found. Try fewer words, like just the main ingredient.
        </p>
      )}
      {data && data.photos.length > 0 && (
        <ul
          className={`grid grid-cols-2 gap-2 ${isFetching ? 'opacity-60' : ''}`}
          aria-label="Photos"
        >
          {data.photos.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="group relative block w-full overflow-hidden rounded-xl text-left disabled:opacity-50"
                disabled={saving !== null}
                onClick={() => pick(p.id)}
                aria-label={`Use ${p.alt ?? 'this photo'} by ${p.photographer}`}
              >
                <img
                  src={p.thumbUrl}
                  alt=""
                  loading="lazy"
                  className="aspect-[4/3] w-full object-cover transition group-hover:scale-105"
                  style={{ backgroundColor: p.color ?? undefined }}
                />
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 px-2 pb-1 pt-4 text-xs text-white">
                  {saving === p.id ? 'Saving…' : p.photographer}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between text-sm">
        <a
          href="https://www.pexels.com"
          target="_blank"
          rel="noreferrer noopener"
          className="text-stone-500 underline"
        >
          Photos provided by Pexels
        </a>
        <div className="flex gap-3">
          {page > 1 && (
            <button
              type="button"
              className="text-brand-600"
              onClick={() => setPage(page - 1)}
            >
              Back
            </button>
          )}
          {data?.hasMore && (
            <button
              type="button"
              className="text-brand-600"
              onClick={() => setPage(page + 1)}
            >
              More
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}

/** "Photo: Jane Doe on Pexels", under a photo from the library. */
export function PhotoCredit({
  credit,
}: {
  credit: { name: string; url: string | null; sourceUrl: string | null } | null;
}) {
  if (!credit) return null;
  return (
    <p className="-mt-1 text-right text-xs text-stone-500">
      Photo:{' '}
      {credit.url ? (
        <a
          href={credit.url}
          target="_blank"
          rel="noreferrer noopener"
          className="underline"
        >
          {credit.name}
        </a>
      ) : (
        credit.name
      )}{' '}
      on{' '}
      <a
        href={credit.sourceUrl ?? 'https://www.pexels.com'}
        target="_blank"
        rel="noreferrer noopener"
        className="underline"
      >
        Pexels
      </a>
    </p>
  );
}
