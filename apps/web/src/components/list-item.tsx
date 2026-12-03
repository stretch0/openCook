import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buyingAmount,
  formatQuantity,
  parseIngredientLine,
} from '@opencook/domain';
import type { ListItem, Section } from '@opencook/schemas';
import { useListChanges } from '../lib/list-sync';
import {
  Button,
  buttonClass,
  Icon,
  Input,
  Label,
  Select,
  Sheet,
} from '@opencook/ui';

/** "2 Milk (1 bulb) · semi-skimmed", and which recipes wanted it. */
export function ItemText({ item }: { item: ListItem }) {
  const { amount, needed } = buyingAmount(item.name, item.quantity, item.unit);
  return (
    <span className="min-w-0 flex-1">
      <span className="block">
        {amount && <strong className="font-semibold">{amount} </strong>}
        {item.name}
        {needed && <span className="text-muted"> ({needed})</span>}
        {item.note && <span className="text-muted"> · {item.note}</span>}
      </span>
      {item.sources.length > 0 && (
        <span className="block truncate text-xs text-muted">
          for {item.sources.map((s) => s.title).join(', ')}
        </span>
      )}
    </span>
  );
}

/** A pencil that opens a line to change its name, amount, note or section. */
export function EditItemButton({
  item,
  onEdit,
}: {
  item: ListItem;
  onEdit: () => void;
}) {
  return (
    <button
      type="button"
      className="grid w-12 shrink-0 place-items-center text-muted hover:text-text"
      aria-label={`Edit ${item.name}`}
      onClick={onEdit}
    >
      <Icon name="edit" className="h-5 w-5" />
    </button>
  );
}

function amountOf(item: ListItem) {
  return formatQuantity(item.quantity, item.unit);
}

export function EditSheet({
  listId,
  item,
  sections,
  onClose,
}: {
  listId: string;
  item: ListItem;
  sections: Section[];
  onClose: () => void;
}) {
  const changes = useListChanges(listId);
  const [name, setName] = useState(item.name);
  const [amount, setAmount] = useState(amountOf(item));
  const [note, setNote] = useState(item.note ?? '');
  const [category, setCategory] = useState(item.category);

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseAmount(amount);
    // Saved at once; sent when there's a connection.
    changes.update(item.id, {
      name: name.trim() || item.name,
      ...(parsed ?? {}),
      note: note.trim() || null,
      ...(category !== item.category && item.itemId ? { category } : {}),
    });
    onClose();
  };

  return (
    <Sheet label={`Edit ${item.name}`} onClose={onClose}>
      <form onSubmit={onSave} className="space-y-3">
        <h2 className="text-lg font-semibold">{item.name}</h2>
        <div>
          <Label htmlFor="edit-name">Name</Label>
          <Input
            id="edit-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="edit-amount">Amount</Label>
            <Input
              id="edit-amount"
              value={amount}
              placeholder="e.g. 2, 500 g"
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="edit-aisle">Section</Label>
            <Select
              id="edit-aisle"
              value={category}
              disabled={!item.itemId}
              onChange={(e) => setCategory(e.target.value)}
            >
              {sections.map(({ key: k, name: v }) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div>
          <Label htmlFor="edit-note">Note</Label>
          <Input
            id="edit-note"
            value={note}
            placeholder="Brand, size…"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
        {item.sources.length > 0 && (
          <p className="text-sm text-muted">
            For{' '}
            {item.sources.map((s, i) => (
              <span key={s.recipeId}>
                {i > 0 && ', '}
                <Link
                  className={buttonClass({ variant: 'link' })}
                  to={`/recipes/${s.recipeId}`}
                >
                  {s.title}
                </Link>
                {s.servings ? ` (serves ${s.servings})` : ''}
              </span>
            ))}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" className="flex-1">
            Save
          </Button>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
        <Button
          variant="link"
          size="sm"
          danger
          className="w-full justify-center"
          onClick={() => {
            changes.remove(item.id);
            onClose();
          }}
        >
          Remove from list
        </Button>
      </form>
    </Sheet>
  );
}

/**
 * Reads the amount box with the ingredient parser ("1 ½ cups", "500g", "2").
 * Empty clears the amount; anything unreadable leaves it as it was.
 */
function parseAmount(
  text: string,
): { quantity: number | null; unit: string | null } | undefined {
  const t = text.trim();
  if (!t) return { quantity: null, unit: null };
  const p = parseIngredientLine(`${t} x`);
  return p.quantity === null
    ? undefined
    : { quantity: p.quantity, unit: p.unit };
}
