import { buyingAmount } from './buying.js';

export type ListTextItem = {
  name: string;
  quantity: number | null;
  unit: string | null;
  note: string | null;
};

/**
 * A shopping list as a message, one dashed line per thing, so it reads as a
 * list in WhatsApp, Messages or an email:
 *
 *   BBQ Saturday
 *   - 2 x milk
 *   - 1 bulb garlic (3 cloves)
 *   - butter, salted
 */
export function listAsText(name: string, items: ListTextItem[]): string {
  const lines = items.map((item) => {
    const { amount, needed } = buyingAmount(
      item.name,
      item.quantity,
      item.unit,
    );
    // "2 milk" reads oddly on its own; "2 x milk" is how people write it.
    const count = amount && /^[\d½⅓⅔¼¾⅛.\s/]+$/.test(amount);
    const what = amount
      ? `${amount}${count ? ' x' : ''} ${item.name}`
      : item.name;
    const note = item.note?.trim();
    return `- ${what}${needed ? ` (${needed})` : ''}${note ? `, ${note}` : ''}`;
  });
  return [name.trim(), ...lines].join('\n');
}
