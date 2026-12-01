import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { type ImportSummary, importSummarySchema } from '@opencook/schemas';
import { api } from '../lib/api';
import { FormError } from './auth-card';
import {
  Button,
  buttonClass,
  cardClass,
  cx,
  Input,
  Label,
  Sheet,
} from '@opencook/ui';

const FORMATS: Record<ImportSummary['format'], string> = {
  opencook: 'openCook export',
  paprika: 'Paprika export',
  mealie: 'Mealie export',
  'schema.org': 'schema.org recipes',
};

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/** Download all your recipes as one file, or bring recipes in from another app. */
export function RecipeTransfer() {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: (file: File) => {
      const body = new FormData();
      body.append('file', file);
      return api('/transfer/import', importSummarySchema, {
        method: 'POST',
        body,
      });
    },
    onSuccess: (result) => {
      setSummary(result);
      void queryClient.invalidateQueries({ queryKey: ['recipes'] });
    },
  });

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const file = new FormData(e.currentTarget).get('file');
    if (file instanceof File && file.size) upload.mutate(file);
  };

  return (
    <section className={cx(cardClass(), 'space-y-3')}>
      <h2 className="font-semibold">Your recipes</h2>
      <p className="text-sm text-muted">
        Download all your recipes, with photos, notes and when you cooked them,
        as one file. You can import it into any openCook.
      </p>
      <a
        className={cx(buttonClass({ variant: 'secondary' }), 'w-full')}
        href="/api/transfer/export"
        download
      >
        Download my recipes
      </a>

      <form onSubmit={onSubmit} className="space-y-2">
        <Label htmlFor="import-file">Import recipes</Label>
        <p className="text-sm text-muted">
          From an openCook download, Paprika (.paprikarecipes), Mealie, or a
          JSON file of schema.org recipes. Recipes you already have are skipped.
        </p>
        <Input
          id="import-file"
          name="file"
          type="file"
          required
          accept=".zip,.json,.paprikarecipes,.paprikarecipe,application/zip,application/json"
          className="text-sm"
          onChange={(e) =>
            setFileName(e.currentTarget.files?.[0]?.name ?? null)
          }
        />
        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={upload.isPending || !fileName}
        >
          {upload.isPending ? 'Importing…' : 'Import'}
        </Button>
        <FormError message={upload.error?.message ?? null} />
      </form>

      {summary && (
        <ImportResult summary={summary} onClose={() => setSummary(null)} />
      )}
    </section>
  );
}

function ImportResult({
  summary,
  onClose,
}: {
  summary: ImportSummary;
  onClose: () => void;
}) {
  const { imported, skipped, errors } = summary;
  return (
    <Sheet label="Import finished" onClose={onClose}>
      <h2 className="text-lg font-semibold">Import finished</h2>
      <p className="text-sm text-muted">{FORMATS[summary.format]}</p>
      <ul className="space-y-1">
        <li>
          <strong>{plural(imported.length, 'recipe')}</strong> imported
        </li>
        <li>
          <strong>{skipped.length}</strong> skipped as you already have them
        </li>
        <li>
          <strong>{errors.length}</strong> couldn’t be imported
        </li>
      </ul>
      {!!skipped.length && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Skipped</summary>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {skipped.map((s, i) => (
              <li key={i}>{s.title}</li>
            ))}
          </ul>
        </details>
      )}
      {!!errors.length && (
        <div className="text-sm">
          <h3 className="font-medium">Not imported</h3>
          <ul className="mt-1 space-y-1">
            {errors.map((e, i) => (
              <li key={i}>
                <span className="font-medium">{e.title}</span>:{' '}
                <span className="text-muted">{e.error}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button variant="primary" className="w-full" onClick={onClose}>
        Done
      </Button>
    </Sheet>
  );
}
