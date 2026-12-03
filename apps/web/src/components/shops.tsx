import { type FormEvent, useState } from 'react';
import { aisleOrder } from '@opencook/domain';
import type { Section, ShoppingList, ShopRef } from '@opencook/schemas';
import { FormError } from './auth-card';
import {
  useAddSection,
  useAddShop,
  usePickShop,
  useRemoveSection,
  useRemoveShop,
  useRenameSection,
  useRenameShop,
  useSaveSectionOrder,
} from '../lib/shops';
import { Button, Input, Select, Sheet, useConfirm } from '@opencook/ui';

/** Which of the household's shops you're at; it sets the section order. */
export function ShopPicker({
  list,
  className = '',
}: {
  list: Pick<ShoppingList, 'shop' | 'shops'>;
  className?: string;
}) {
  const pick = usePickShop();
  return (
    <label className={`flex items-center gap-2 text-sm ${className}`}>
      <span className="text-muted" aria-hidden>
        Shop
      </span>
      <Select
        className="w-auto py-1.5 text-sm"
        aria-label="Shop"
        value={list.shop?.id ?? ''}
        disabled={pick.isPending}
        onChange={(e) => pick.mutate(e.target.value || null)}
      >
        <option value="">Usual order</option>
        {list.shops.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </label>
  );
}

/** A name that can be changed in place. */
function RenameForm({
  label,
  value,
  onSave,
  onCancel,
  pending,
}: {
  label: string;
  value: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const [text, setText] = useState(value);
  return (
    <form
      className="flex flex-1 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) onSave(text.trim());
      }}
    >
      <Input
        className="py-1.5"
        aria-label={label}
        value={text}
        maxLength={60}
        autoFocus
        onChange={(e) => setText(e.target.value)}
      />
      <Button type="submit" variant="link" size="sm" disabled={pending}>
        Save
      </Button>
      <Button variant="tertiary" size="sm" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}

/** A box and button for adding something by name. */
function AddForm({
  label,
  placeholder,
  onAdd,
  pending,
}: {
  label: string;
  placeholder: string;
  onAdd: (name: string, done: () => void) => void;
  pending: boolean;
}) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onAdd(text.trim(), () => setText(''));
  };
  return (
    <form onSubmit={submit} className="flex gap-2">
      <Input
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={60}
        onChange={(e) => setText(e.target.value)}
      />
      <Button
        type="submit"
        variant="secondary"
        className="shrink-0"
        disabled={!text.trim() || pending}
      >
        Add
      </Button>
    </form>
  );
}

/**
 * Put the sections in the order you walk round the shop you're at (or the
 * household's usual order), and add, rename or remove your own sections.
 */
export function SectionOrderSheet({
  order,
  sections,
  shop,
  onClose,
}: {
  order: string[];
  sections: Section[];
  shop: ShopRef | null;
  onClose: () => void;
}) {
  const [confirm, confirming] = useConfirm();
  const [draft, setDraft] = useState(order);
  const [renaming, setRenaming] = useState<string | null>(null);
  const save = useSaveSectionOrder(shop?.id ?? null);
  const add = useAddSection();
  const rename = useRenameSection();
  const remove = useRemoveSection();

  // Sections added or removed (here or by someone else) since opening.
  const own = sections.filter((s) => s.custom);
  const keys = aisleOrder(
    draft,
    own.map((s) => s.key),
  );
  const names = new Map(sections.map((s) => [s.key, s]));

  const move = (i: number, by: number) => {
    const next = [...keys];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it);
    setDraft(next);
  };

  return (
    <>
      <Sheet label="Section order" onClose={onClose}>
        <h2 className="text-lg font-semibold">Section order</h2>
        <p className="text-sm text-muted">
          {shop
            ? `The order you come to the sections in ${shop.name}.`
            : 'Put the sections in the order you come to them in your shop.'}{' '}
          Everyone in your household shares this order.
        </p>
        <ol className="divide-y divide-border">
          {keys.map((key, i) => {
            const section = names.get(key);
            const name = section?.name ?? key;
            return (
              <li key={key} className="flex items-center gap-2 py-1.5">
                <span className="w-6 text-right text-sm text-muted">
                  {i + 1}
                </span>
                {renaming === key ? (
                  <RenameForm
                    label={`New name for ${name}`}
                    value={name}
                    pending={rename.isPending}
                    onCancel={() => setRenaming(null)}
                    onSave={(n) =>
                      rename.mutate(
                        { key, name: n },
                        { onSuccess: () => setRenaming(null) },
                      )
                    }
                  />
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {section?.custom && (
                      <>
                        <Button
                          variant="tertiary"
                          size="sm"

                          aria-label={`Rename ${name}`}
                          onClick={() => setRenaming(key)}
                        >
                          Rename
                        </Button>
                        <Button
                          variant="tertiary"
                          size="sm"
                          danger

                          aria-label={`Remove ${name}`}
                          onClick={async () => {
                            if (
                              await confirm({
                                title: `Remove “${name}”?`,
                                message:
                                  'Things in it go back to their usual section.',
                                confirmLabel: 'Remove',
                                danger: true,
                              })
                            ) {
                              remove.mutate(key, {
                                onSuccess: () =>
                                  setDraft((d) => d.filter((k) => k !== key)),
                              });
                            }
                          }}
                        >
                          ✕
                        </Button>
                      </>
                    )}
                  </>
                )}
                <button
                  type="button"
                  className="rounded-lg px-3 py-1 text-lg disabled:opacity-30"
                  aria-label={`Move ${name} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="rounded-lg px-3 py-1 text-lg disabled:opacity-30"
                  aria-label={`Move ${name} down`}
                  disabled={i === keys.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
              </li>
            );
          })}
        </ol>
        <AddForm
          label="New section"
          placeholder="Add a section, e.g. Deli counter"
          pending={add.isPending}
          onAdd={(name, done) => add.mutate(name, { onSuccess: done })}
        />
        <FormError
          message={
            save.error?.message ??
            add.error?.message ??
            rename.error?.message ??
            remove.error?.message ??
            null
          }
        />
        <div className="flex gap-2">
          <Button
            variant="primary"
            className="flex-1"
            disabled={save.isPending}
            onClick={() => save.mutate(keys, { onSuccess: onClose })}
          >
            Save order
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </Sheet>
      {confirming}
    </>
  );
}

/** The household's shops: each keeps its own section order. */
export function ShopsSheet({
  shops,
  onClose,
}: {
  shops: ShopRef[];
  onClose: () => void;
}) {
  const [confirm, confirming] = useConfirm();
  const [renaming, setRenaming] = useState<string | null>(null);
  const add = useAddShop();
  const rename = useRenameShop();
  const remove = useRemoveShop();
  return (
    <>
      <Sheet label="Shops" onClose={onClose}>
        <h2 className="text-lg font-semibold">Shops</h2>
        <p className="text-sm text-muted">
          Each shop keeps its own section order. Pick the one you’re at on your
          list; everyone picks their own.
        </p>
        {shops.length > 0 && (
          <ul className="divide-y divide-border">
            {shops.map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-1.5">
                {renaming === s.id ? (
                  <RenameForm
                    label={`New name for ${s.name}`}
                    value={s.name}
                    pending={rename.isPending}
                    onCancel={() => setRenaming(null)}
                    onSave={(name) =>
                      rename.mutate(
                        { id: s.id, name },
                        { onSuccess: () => setRenaming(null) },
                      )
                    }
                  />
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">{s.name}</span>
                    <Button
                      variant="tertiary"
                      size="sm"

                      aria-label={`Rename ${s.name}`}
                      onClick={() => setRenaming(s.id)}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="tertiary"
                      size="sm"
                      danger

                      aria-label={`Remove ${s.name}`}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: `Remove “${s.name}”?`,
                            confirmLabel: 'Remove',
                            danger: true,
                          })
                        )
                          remove.mutate(s.id);
                      }}
                    >
                      ✕
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <AddForm
          label="New shop"
          placeholder="Add a shop, e.g. Big Tesco"
          pending={add.isPending}
          onAdd={(name, done) => add.mutate(name, { onSuccess: done })}
        />
        <FormError
          message={
            add.error?.message ??
            rename.error?.message ??
            remove.error?.message ??
            null
          }
        />
        <Button variant="secondary" className="w-full" onClick={onClose}>
          Done
        </Button>
      </Sheet>
      {confirming}
    </>
  );
}
