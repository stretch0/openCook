import { type FormEvent, useState } from 'react';
import type { ImageInfo } from '@opencook/schemas';
import { keepLibraryPhoto, uploadImage, usePhotoSearch } from '../lib/recipes';
import { useInstance } from '../lib/queries';
import { FormError } from './auth-card';
import { Button, Input, Sheet, buttonClass, cx } from '@opencook/ui';

/**
 * The ways to give a recipe a photo, or a different one: take one, choose
 * one, find one (when this server can search photos), or remove it.
 */
export function PhotoChoices({
  hasPhoto,
  onChange,
  onFind,
}: {
  hasPhoto: boolean;
  onChange: (image: ImageInfo | null) => void | Promise<void>;
  /** Opens the photo search. */
  onFind: () => void;
}) {
  const { data: instance } = useInstance();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await onChange(await uploadImage(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };
  const fileButton = (label: string, capture?: 'environment') => (
    <label
      className={cx(
        buttonClass({ variant: 'secondary' }),
        'cursor-pointer',
        busy && 'pointer-events-none opacity-50',
      )}
    >
      {label}
      <input
        type="file"
        accept="image/*"
        capture={capture}
        className="sr-only"
        disabled={busy}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {fileButton(
          hasPhoto ? 'Take a new photo' : 'Take a photo',
          'environment',
        )}
        {fileButton(
          hasPhoto ? 'Choose a different picture' : 'Choose a picture',
        )}
        {instance?.photoSearch && (
          <Button variant="secondary" disabled={busy} onClick={onFind}>
            Find a photo
          </Button>
        )}
        {hasPhoto && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onChange(null)}
          >
            Remove photo
          </Button>
        )}
      </div>
      {busy && (
        <p role="status" className="text-sm text-muted">
          Uploading…
        </p>
      )}
      <FormError message={error} />
    </div>
  );
}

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
        <Button variant="tertiary" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
      <form onSubmit={onSearch} className="flex gap-2">
        <Input
          className="flex-1"
          aria-label="Search photos"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. chickpea curry"
          enterKeyHint="search"
        />
        <Button type="submit" variant="primary" disabled={!text.trim()}>
          Search
        </Button>
      </form>
      <FormError
        message={
          error ?? (searchError instanceof Error ? searchError.message : null)
        }
      />
      {/* The sheet searches for the recipe's name straight away: say so, so
          the results don't seem to come from nowhere. */}
      {query && (
        <p role="status" className="text-sm text-muted">
          {isFetching
            ? `Searching for photos of “${query}”…`
            : data && data.photos.length === 0
              ? `No photos of “${query}”. Try fewer words, like just the main ingredient.`
              : data
                ? `Photos of “${query}”. Pick one, or search for something else.`
                : ''}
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
          className="text-muted underline"
        >
          Photos provided by Pexels
        </a>
        <div className="flex gap-3">
          {page > 1 && (
            <Button
              variant="link"

              onClick={() => setPage(page - 1)}
            >
              Back
            </Button>
          )}
          {data?.hasMore && (
            <Button
              variant="link"

              onClick={() => setPage(page + 1)}
            >
              More
            </Button>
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
    <p className="-mt-1 text-right text-xs text-muted">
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
