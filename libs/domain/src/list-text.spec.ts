import { listAsText } from './list-text.js';

const item = (
  name: string,
  quantity: number | null = null,
  unit: string | null = null,
  note: string | null = null,
) => ({ name, quantity, unit, note });

describe('listAsText', () => {
  it('puts the name first, then one dashed line per thing', () => {
    expect(
      listAsText('BBQ Saturday', [
        item('milk', 2),
        item('mince', 500, 'g'),
        item('ketchup'),
      ]),
    ).toBe('BBQ Saturday\n- 2 x milk\n- 500 g mince\n- ketchup');
  });

  it('says what to buy and what the recipe needs', () => {
    expect(listAsText('Shop', [item('garlic', 3, 'clove')])).toBe(
      'Shop\n- 1 bulb garlic (3 cloves)',
    );
  });

  it('adds the note after a comma', () => {
    expect(listAsText('Shop', [item('butter', null, null, 'salted')])).toBe(
      'Shop\n- butter, salted',
    );
  });

  it('is just the name when the list is empty', () => {
    expect(listAsText('Shop', [])).toBe('Shop');
  });
});
