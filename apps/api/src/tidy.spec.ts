import { eq } from 'drizzle-orm';
import { schema } from '@opencook/db';
import { normalItemKey } from '@opencook/domain';
import { tidyIngredients } from './services/tidy.js';
import { get, json as body, send, setup, signUp } from './test-utils.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = (res: Response) => body(res) as Promise<Record<string, any>>;

describe('tidying ingredient names', () => {
  it('re-reads old lines, merges their items and combines list lines', async () => {
    const { app, db } = setup();
    const { cookie } = await signUp(app, 'cook@example.com');
    const created = await json(
      await send(app, cookie, 'POST', '/api/recipes', {
        title: 'Ginger rice',
        servings: 2,
        ingredients: [
          'Thumb-size piece fresh ginger',
          'Thinly sliced spring onions and steamed rice',
          '2 carrots',
        ],
        steps: ['Cook.'],
      }),
    );
    const recipeId = created.id as string;
    const householdId = db
      .select({ id: schema.householdMember.householdId })
      .from(schema.householdMember)
      .get()?.id as string;

    // How openCook used to save these lines: the whole line as the name,
    // each its own item, and both on the list.
    const oldItem = (name: string) =>
      db
        .insert(schema.item)
        .values({ householdId, name, normalKey: normalItemKey(name) })
        .returning()
        .get();
    const gingerItem = oldItem('Thumb-size piece fresh ginger');
    const comboItem = oldItem('Thinly sliced spring onions and steamed rice');
    db.delete(schema.recipeIngredient)
      .where(eq(schema.recipeIngredient.recipeId, recipeId))
      .run();
    db.insert(schema.recipeIngredient)
      .values([
        {
          recipeId,
          id: 'a',
          position: 0,
          name: 'Thumb-size piece fresh ginger',
          rawText: 'Thumb-size piece fresh ginger',
          itemId: gingerItem.id,
        },
        {
          recipeId,
          id: 'b',
          position: 1,
          name: 'Thinly sliced spring onions and steamed rice',
          rawText: 'Thinly sliced spring onions and steamed rice',
          itemId: comboItem.id,
        },
        {
          // Renamed by hand: not in its line any more, so left alone.
          recipeId,
          id: 'c',
          position: 2,
          quantity: 2,
          name: 'Chantenay carrots',
          rawText: '2 carrots',
        },
      ])
      .run();
    await send(app, cookie, 'POST', '/api/lists/ongoing/items', {
      items: ['Ginger'],
    });
    const list = await json(await get(app, '/api/lists/ongoing', cookie));
    db.insert(schema.shoppingListItem)
      .values({
        listId: list.id as string,
        itemId: gingerItem.id,
        name: 'Thumb-size piece fresh ginger',
      })
      .run();

    expect(tidyIngredients(db)).toEqual({ ingredients: 2, items: 1, lines: 1 });

    const recipe = await json(
      await get(app, `/api/recipes/${recipeId}`, cookie),
    );
    const ginger = await json(
      await get(app, '/api/items/match?name=ginger', cookie),
    );
    expect(
      recipe.ingredients.map((i: Record<string, unknown>) => [
        i.id,
        i.quantity,
        i.unit,
        i.name,
        i.preparation,
      ]),
    ).toEqual([
      ['a', 1, 'piece', 'fresh ginger', null],
      ['b', null, null, 'spring onions', 'thinly sliced'],
      [expect.any(String), null, null, 'rice', 'steamed'],
      ['c', 2, null, 'Chantenay carrots', null],
    ]);
    expect(recipe.ingredients[0].itemId).toBe(ginger.match.id);

    const after = await json(await get(app, '/api/lists/ongoing', cookie));
    const gingerLines = after.items.filter(
      (l: { itemId: string }) => l.itemId === ginger.match.id,
    );
    expect(gingerLines).toHaveLength(1);
    // The old item is gone, and its name now finds ginger.
    const old = await json(
      await get(
        app,
        '/api/items/match?name=Thumb-size%20piece%20fresh%20ginger',
        cookie,
      ),
    );
    expect(old.match?.id).toBe(ginger.match.id);

    // Nothing left to do the second time.
    expect(tidyIngredients(db)).toEqual({ ingredients: 0, items: 0, lines: 0 });
  });
});
