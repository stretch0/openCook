import { rmSync } from 'node:fs';
import { and, count, eq, inArray, lt, max, ne } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { sameCollectionName } from '@opencook/domain';
import type { UpgradeGuest } from '@opencook/schemas';
import { HttpError } from './errors.js';
import { listChanged } from './events.js';
import { householdMemberIds, householdOf } from './households.js';
import { imagePath } from './images.js';
import { findUsableInvite, markInviteUsed } from './invites.js';
import { relinkRecipeItems } from './items.js';

/**
 * Guests: people using openCook without an account. A guest is a real user
 * (Better Auth's anonymous plugin, `user.is_anonymous`), made the first time
 * they save something, with a household of their own like anyone else.
 *
 * - Signing up upgrades the guest in place (`upgradeGuest`): same id, so
 *   nothing has to move.
 * - Signing in to an existing account moves what the guest made into it
 *   (`mergeGuestInto`), and the guest is deleted.
 * - A few things need a real account (`needsAccount`).
 * - Guests nobody uses are deleted (`cleanUpGuests`).
 */

export const GUEST_NAME = 'Guest';
/** Guests' placeholder emails, on a domain that can't receive mail. */
export const GUEST_EMAIL_DOMAIN = 'guest.opencook.invalid';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** A guest who saved nothing is deleted after a day. */
export const EMPTY_GUEST_TTL_MS = DAY_MS;
/** Any guest is deleted after 90 days without using openCook. */
export const IDLE_GUEST_TTL_MS = 90 * DAY_MS;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/**
 * The one answer for something only accounts can do, from the API and the
 * services alike, e.g. needsAccount('make recipes public').
 */
export function needsAccount(action: string) {
  return new HttpError(
    403,
    `Sign up to ${action}. Guests can't do that, but signing up keeps everything you've saved.`,
  );
}

export function isGuest(db: Db, userId: string): boolean {
  return !!db
    .select({ guest: schema.user.isAnonymous })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get()?.guest;
}

/** Throws `needsAccount(action)` when the user is a guest. */
export function assertAccount(db: Db, userId: string, action: string) {
  if (isGuest(db, userId)) throw needsAccount(action);
}

/** People with an account, not counting guests. */
export function accountCount(db: Db): number {
  const [{ n }] = db
    .select({ n: count() })
    .from(schema.user)
    .where(eq(schema.user.isAnonymous, false))
    .all();
  return n;
}

// ---- Signing up: in place ----

export type PasswordHasher = {
  hash: (password: string) => Promise<string>;
  minLength: number;
  maxLength: number;
};

/**
 * A guest signs up: the same user becomes an account. Their name and email
 * are set, a password (hashed the way Better Auth does, so signing in with
 * it works) is added as a credential account, and they're no longer a
 * guest. The id doesn't change, so their recipes, list and plan stay put.
 *
 * Without a password they must already have a passkey (added while a
 * guest), which is then how they sign in.
 */
export async function upgradeGuest(
  db: Db,
  userId: string,
  input: UpgradeGuest,
  {
    password: hasher,
    inviteOnly,
    firstUserAdmin,
  }: { password: PasswordHasher; inviteOnly: boolean; firstUserAdmin: boolean },
) {
  const user = db
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get();
  if (!user) throw new HttpError(401, 'Unauthorized');
  if (!user.isAnonymous) {
    throw new HttpError(409, 'You already have an account.');
  }
  const email = input.email.toLowerCase();
  if (email.endsWith(`@${GUEST_EMAIL_DOMAIN}`)) {
    throw new HttpError(422, 'Use your own email address.');
  }
  const taken = db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.email, email), ne(schema.user.id, userId)))
    .get();
  if (taken) {
    throw new HttpError(
      409,
      'There is already an account with this email. Sign in to it instead: what you saved as a guest comes with you.',
    );
  }
  const invite = inviteOnly
    ? findUsableInvite(db, input.inviteCode, email)
    : undefined;
  let passwordHash: string | undefined;
  if (input.password !== undefined) {
    if (
      input.password.length < hasher.minLength ||
      input.password.length > hasher.maxLength
    ) {
      throw new HttpError(
        422,
        `Use a password of ${hasher.minLength} to ${hasher.maxLength} characters.`,
      );
    }
    passwordHash = await hasher.hash(input.password);
  } else {
    const [{ n }] = db
      .select({ n: count() })
      .from(schema.passkey)
      .where(eq(schema.passkey.userId, userId))
      .all();
    if (!n) {
      throw new HttpError(422, 'Choose a password, or add a passkey first.');
    }
  }
  const admin = firstUserAdmin && accountCount(db) === 0;
  const householdId = householdOf(db, userId);
  db.transaction((tx) => {
    tx.update(schema.user)
      .set({
        name: input.name,
        email,
        isAnonymous: false,
        ...(admin ? { role: 'admin' as const } : {}),
        ...(input.timezone ? { timezone: input.timezone } : {}),
      })
      .where(eq(schema.user.id, userId))
      .run();
    if (passwordHash) {
      tx.insert(schema.account)
        .values({
          // As Better Auth's own sign-up does for email and password.
          accountId: userId,
          providerId: 'credential',
          userId,
          password: passwordHash,
        })
        .run();
    }
    // "Guest’s kitchen" becomes theirs.
    tx.update(schema.household)
      .set({ name: `${input.name}’s kitchen` })
      .where(
        and(
          eq(schema.household.id, householdId),
          eq(schema.household.name, `${GUEST_NAME}’s kitchen`),
        ),
      )
      .run();
  });
  if (invite) markInviteUsed(db, invite.code, userId);
  return db
    .select()
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .get() as typeof schema.user.$inferSelect;
}

// ---- Signing in to an account: moving what the guest made ----

/**
 * A guest signed in to an existing account: everything the guest made moves
 * to the account, in one transaction. Afterwards the anonymous plugin
 * deletes the guest, and with it what only made sense for the guest
 * (sessions, its empty household).
 *
 * Every column that points at a user, and what happens to it:
 *
 * | column | |
 * | --- | --- |
 * | recipe.owner_id, image.owner_id, cook_log.user_id | moved |
 * | recipe_note.user_id | moved; the account's note wins on the same recipe |
 * | collection.owner_id | moved; a same-named collection gets the recipes |
 * | follow.follower_id / followee_id | moved; dropped if already following or self |
 * | shopping_list_item.added_by / checked_by, purchase_event.user_id, meal_plan_entry.added_by | moved |
 * | shop_choice.user_id | moved unless the account has picked a shop |
 * | idempotency_key.user_id | moved; the account's key wins |
 * | passkey.user_id | moved, so a passkey added as a guest still signs in |
 * | invite.created_by / used_by, household_invite.created_by / used_by | moved |
 * | household_member.user_id | the guest's membership is removed |
 * | session, account, api_token, oauth_code, oauth_grant, actor_key | deleted with the guest (guests can't have tokens, grants or keys) |
 *
 * And the guest's household, when they were its only member: list lines,
 * named lists, purchases, plan entries, pantry, item preferences, sections,
 * shops and household items all move to the account's household. Where a
 * row would clash with one the account's household has (pantry and
 * preferences per item, an item with the same name), the account's is kept.
 * A household the guest shared with others stays with them.
 */
export function mergeGuestInto(db: Db, guestId: string, accountId: string) {
  if (guestId === accountId) return;
  const guestHousehold = householdOf(db, guestId);
  const accountHousehold = householdOf(db, accountId);
  const ownHousehold =
    guestHousehold !== accountHousehold &&
    householdMemberIds(db, guestHousehold).every((id) => id === guestId);
  let accountLists: string[] = [];
  db.transaction((tx) => {
    moveUserRows(tx, guestId, accountId);
    if (ownHousehold) {
      accountLists = moveHousehold(tx, guestHousehold, accountHousehold);
    } else {
      // Their shop is in a household the account isn't in.
      tx.delete(schema.shopChoice)
        .where(eq(schema.shopChoice.userId, guestId))
        .run();
    }
    moveShopChoice(tx, guestId, accountId);
    tx.delete(schema.householdMember)
      .where(eq(schema.householdMember.userId, guestId))
      .run();
    if (ownHousehold) {
      tx.delete(schema.household)
        .where(eq(schema.household.id, guestHousehold))
        .run();
    }
  });
  // Their recipes' ingredients point at items the account's household
  // can't see when the guest shared another household.
  if (!ownHousehold) relinkRecipeItems(db, accountId, accountHousehold);
  for (const id of accountLists) listChanged(id, accountId);
}

function moveUserRows(tx: Tx, from: string, to: string) {
  const s = schema;
  // Plain moves: nothing unique about them.
  tx.update(s.recipe)
    .set({ ownerId: to })
    .where(eq(s.recipe.ownerId, from))
    .run();
  tx.update(s.image)
    .set({ ownerId: to })
    .where(eq(s.image.ownerId, from))
    .run();
  // Who made a list (not a foreign key, so easy to miss): private lists
  // stay theirs.
  tx.update(s.shoppingList)
    .set({ ownerId: to })
    .where(eq(s.shoppingList.ownerId, from))
    .run();
  tx.update(s.cookLog)
    .set({ userId: to })
    .where(eq(s.cookLog.userId, from))
    .run();
  tx.update(s.passkey)
    .set({ userId: to })
    .where(eq(s.passkey.userId, from))
    .run();
  tx.update(s.shoppingListItem)
    .set({ addedBy: to })
    .where(eq(s.shoppingListItem.addedBy, from))
    .run();
  tx.update(s.shoppingListItem)
    .set({ checkedBy: to })
    .where(eq(s.shoppingListItem.checkedBy, from))
    .run();
  tx.update(s.purchaseEvent)
    .set({ userId: to })
    .where(eq(s.purchaseEvent.userId, from))
    .run();
  tx.update(s.mealPlanEntry)
    .set({ addedBy: to })
    .where(eq(s.mealPlanEntry.addedBy, from))
    .run();
  tx.update(s.invite)
    .set({ createdBy: to })
    .where(eq(s.invite.createdBy, from))
    .run();
  tx.update(s.invite)
    .set({ usedBy: to })
    .where(eq(s.invite.usedBy, from))
    .run();
  tx.update(s.householdInvite)
    .set({ createdBy: to })
    .where(eq(s.householdInvite.createdBy, from))
    .run();
  tx.update(s.householdInvite)
    .set({ usedBy: to })
    .where(eq(s.householdInvite.usedBy, from))
    .run();

  // One note per person per recipe: the account's wins.
  const accountNotes = tx
    .select({ recipeId: s.recipeNote.recipeId })
    .from(s.recipeNote)
    .where(eq(s.recipeNote.userId, to));
  tx.delete(s.recipeNote)
    .where(
      and(
        eq(s.recipeNote.userId, from),
        inArray(s.recipeNote.recipeId, accountNotes),
      ),
    )
    .run();
  tx.update(s.recipeNote)
    .set({ userId: to })
    .where(eq(s.recipeNote.userId, from))
    .run();

  // Idempotency keys: the account's wins.
  const accountKeys = tx
    .select({ key: s.idempotencyKey.key })
    .from(s.idempotencyKey)
    .where(eq(s.idempotencyKey.userId, to));
  tx.delete(s.idempotencyKey)
    .where(
      and(
        eq(s.idempotencyKey.userId, from),
        inArray(s.idempotencyKey.key, accountKeys),
      ),
    )
    .run();
  tx.update(s.idempotencyKey)
    .set({ userId: to })
    .where(eq(s.idempotencyKey.userId, from))
    .run();

  moveCollections(tx, from, to);
  moveFollows(tx, from, to);
}

function moveCollections(tx: Tx, from: string, to: string) {
  const s = schema;
  const theirs = tx
    .select()
    .from(s.collection)
    .where(eq(s.collection.ownerId, to))
    .all();
  for (const c of tx
    .select()
    .from(s.collection)
    .where(eq(s.collection.ownerId, from))
    .all()) {
    const same = theirs.find((t) => sameCollectionName(t.name, c.name));
    if (!same) {
      tx.update(s.collection)
        .set({ ownerId: to })
        .where(eq(s.collection.id, c.id))
        .run();
      continue;
    }
    // Names are unique per person: the guest's recipes join the account's
    // collection of that name, after its own.
    const have = tx
      .select({
        recipeId: s.collectionRecipe.recipeId,
        position: s.collectionRecipe.position,
      })
      .from(s.collectionRecipe)
      .where(eq(s.collectionRecipe.collectionId, same.id))
      .all();
    const already = new Set(have.map((r) => r.recipeId));
    let next = Math.max(-1, ...have.map((r) => r.position)) + 1;
    for (const r of tx
      .select()
      .from(s.collectionRecipe)
      .where(eq(s.collectionRecipe.collectionId, c.id))
      .orderBy(s.collectionRecipe.position)
      .all()) {
      if (already.has(r.recipeId)) continue;
      tx.insert(s.collectionRecipe)
        .values({
          collectionId: same.id,
          recipeId: r.recipeId,
          position: next++,
          addedAt: r.addedAt,
        })
        .run();
    }
    tx.delete(s.collection).where(eq(s.collection.id, c.id)).run();
  }
}

function moveFollows(tx: Tx, from: string, to: string) {
  const f = schema.follow;
  for (const row of tx.select().from(f).where(eq(f.followerId, from)).all()) {
    const duplicate =
      row.followeeId === to ||
      !!tx
        .select({ id: f.id })
        .from(f)
        .where(
          and(
            eq(f.followerId, to),
            row.followeeId
              ? eq(f.followeeId, row.followeeId)
              : eq(f.followeeActorUri, row.followeeActorUri as string),
          ),
        )
        .get();
    if (duplicate) tx.delete(f).where(eq(f.id, row.id)).run();
    else tx.update(f).set({ followerId: to }).where(eq(f.id, row.id)).run();
  }
  for (const row of tx.select().from(f).where(eq(f.followeeId, from)).all()) {
    const duplicate =
      row.followerId === to ||
      !!tx
        .select({ id: f.id })
        .from(f)
        .where(
          and(
            eq(f.followeeId, to),
            row.followerId
              ? eq(f.followerId, row.followerId)
              : eq(f.followerActorUri, row.followerActorUri as string),
          ),
        )
        .get();
    if (duplicate) tx.delete(f).where(eq(f.id, row.id)).run();
    else tx.update(f).set({ followeeId: to }).where(eq(f.id, row.id)).run();
  }
}

function moveShopChoice(tx: Tx, from: string, to: string) {
  const c = schema.shopChoice;
  const theirs = tx.select().from(c).where(eq(c.userId, to)).get();
  if (theirs) tx.delete(c).where(eq(c.userId, from)).run();
  else tx.update(c).set({ userId: to }).where(eq(c.userId, from)).run();
}

/** Moves a household's contents into another. Returns the lists changed. */
function moveHousehold(tx: Tx, from: string, to: string): string[] {
  const s = schema;
  const itemMap = mergeItems(tx, from, to);
  const mapped = (id: string) => itemMap.get(id) ?? id;

  // The ongoing list's lines join the account's ongoing list; named lists
  // move as they are.
  const ongoing = (householdId: string) =>
    tx
      .select()
      .from(s.shoppingList)
      .where(
        and(
          eq(s.shoppingList.householdId, householdId),
          eq(s.shoppingList.kind, 'ongoing'),
        ),
      )
      .get();
  const guestOngoing = ongoing(from);
  let accountOngoing = ongoing(to);
  if (guestOngoing && !accountOngoing) {
    tx.update(s.shoppingList)
      .set({ householdId: to })
      .where(eq(s.shoppingList.id, guestOngoing.id))
      .run();
    accountOngoing = guestOngoing;
  } else if (guestOngoing && accountOngoing) {
    tx.update(s.shoppingListItem)
      .set({ listId: accountOngoing.id })
      .where(eq(s.shoppingListItem.listId, guestOngoing.id))
      .run();
    tx.delete(s.shoppingList)
      .where(eq(s.shoppingList.id, guestOngoing.id))
      .run();
  }
  const named = tx
    .select({ id: s.shoppingList.id })
    .from(s.shoppingList)
    .where(eq(s.shoppingList.householdId, from))
    .all()
    .map((l) => l.id);
  tx.update(s.shoppingList)
    .set({ householdId: to })
    .where(eq(s.shoppingList.householdId, from))
    .run();

  tx.update(s.purchaseEvent)
    .set({ householdId: to })
    .where(eq(s.purchaseEvent.householdId, from))
    .run();
  tx.update(s.mealPlanEntry)
    .set({ householdId: to })
    .where(eq(s.mealPlanEntry.householdId, from))
    .run();
  tx.update(s.householdSection)
    .set({ householdId: to })
    .where(eq(s.householdSection.householdId, from))
    .run();
  tx.update(s.shop)
    .set({ householdId: to })
    .where(eq(s.shop.householdId, from))
    .run();

  // One pantry row and one preference per household and item: the
  // account's household's wins.
  for (const row of tx
    .select()
    .from(s.pantryItem)
    .where(eq(s.pantryItem.householdId, from))
    .all()) {
    const itemId = mapped(row.itemId);
    const clash = tx
      .select({ itemId: s.pantryItem.itemId })
      .from(s.pantryItem)
      .where(
        and(eq(s.pantryItem.householdId, to), eq(s.pantryItem.itemId, itemId)),
      )
      .get();
    const where = and(
      eq(s.pantryItem.householdId, from),
      eq(s.pantryItem.itemId, row.itemId),
    );
    if (clash) tx.delete(s.pantryItem).where(where).run();
    else
      tx.update(s.pantryItem)
        .set({ householdId: to, itemId })
        .where(where)
        .run();
  }
  const pref = s.householdItemPreference;
  for (const row of tx
    .select()
    .from(pref)
    .where(eq(pref.householdId, from))
    .all()) {
    const itemId = mapped(row.itemId);
    const clash = tx
      .select({ itemId: pref.itemId })
      .from(pref)
      .where(and(eq(pref.householdId, to), eq(pref.itemId, itemId)))
      .get();
    const where = and(eq(pref.householdId, from), eq(pref.itemId, row.itemId));
    if (clash) tx.delete(pref).where(where).run();
    else tx.update(pref).set({ householdId: to, itemId }).where(where).run();
  }

  // Items the account's household already had under the same name are gone
  // now that nothing points at them.
  if (itemMap.size) {
    tx.delete(s.item)
      .where(inArray(s.item.id, [...itemMap.keys()]))
      .run();
  }
  return [
    ...new Set([...(accountOngoing ? [accountOngoing.id] : []), ...named]),
  ];
}

/**
 * The guest household's own items join the account's household. One the
 * account's household already has (the same normal key) is kept, and what
 * pointed at the guest's copy points at it instead. Returns guest item →
 * account item for those.
 */
function mergeItems(tx: Tx, from: string, to: string): Map<string, string> {
  const s = schema;
  const theirs = new Map(
    tx
      .select({ id: s.item.id, key: s.item.normalKey })
      .from(s.item)
      .where(eq(s.item.householdId, to))
      .all()
      .map((i) => [i.key, i.id]),
  );
  const map = new Map<string, string>();
  for (const item of tx
    .select()
    .from(s.item)
    .where(eq(s.item.householdId, from))
    .all()) {
    const into = theirs.get(item.normalKey);
    if (into) map.set(item.id, into);
  }
  for (const [fromId, intoId] of map) {
    tx.update(s.shoppingListItem)
      .set({ itemId: intoId })
      .where(eq(s.shoppingListItem.itemId, fromId))
      .run();
    tx.update(s.purchaseEvent)
      .set({ itemId: intoId })
      .where(eq(s.purchaseEvent.itemId, fromId))
      .run();
    tx.update(s.recipeIngredient)
      .set({ itemId: intoId })
      .where(eq(s.recipeIngredient.itemId, fromId))
      .run();
    tx.update(s.itemAlias)
      .set({ itemId: intoId })
      .where(eq(s.itemAlias.itemId, fromId))
      .run();
  }
  // Their household's names for things, unless the account's household has
  // its own for that name.
  const theirAliases = tx
    .select({ key: s.itemAlias.normalKey })
    .from(s.itemAlias)
    .where(eq(s.itemAlias.householdId, to));
  tx.delete(s.itemAlias)
    .where(
      and(
        eq(s.itemAlias.householdId, from),
        inArray(s.itemAlias.normalKey, theirAliases),
      ),
    )
    .run();
  tx.update(s.itemAlias)
    .set({ householdId: to })
    .where(eq(s.itemAlias.householdId, from))
    .run();
  const moving = tx
    .select({ id: s.item.id })
    .from(s.item)
    .where(eq(s.item.householdId, from))
    .all()
    .map((i) => i.id)
    .filter((id) => !map.has(id));
  if (moving.length) {
    tx.update(s.item)
      .set({ householdId: to })
      .where(inArray(s.item.id, moving))
      .run();
  }
  return map;
}

// ---- Cleaning up ----

/** Whether a guest has saved anything worth keeping. */
function hasData(db: Db, userId: string): boolean {
  const s = schema;
  const exists = (q: { get: () => unknown }) => q.get() !== undefined;
  if (
    exists(
      db
        .select({ id: s.recipe.id })
        .from(s.recipe)
        .where(eq(s.recipe.ownerId, userId)),
    ) ||
    exists(
      db
        .select({ id: s.image.id })
        .from(s.image)
        .where(eq(s.image.ownerId, userId)),
    ) ||
    exists(
      db
        .select({ id: s.collection.id })
        .from(s.collection)
        .where(eq(s.collection.ownerId, userId)),
    ) ||
    exists(
      db
        .select({ id: s.recipeNote.id })
        .from(s.recipeNote)
        .where(eq(s.recipeNote.userId, userId)),
    ) ||
    exists(
      db
        .select({ id: s.cookLog.id })
        .from(s.cookLog)
        .where(eq(s.cookLog.userId, userId)),
    ) ||
    exists(
      db
        .select({ id: s.follow.id })
        .from(s.follow)
        .where(eq(s.follow.followerId, userId)),
    )
  ) {
    return true;
  }
  const householdId = db
    .select({ id: s.householdMember.householdId })
    .from(s.householdMember)
    .where(eq(s.householdMember.userId, userId))
    .get()?.id;
  if (!householdId) return false;
  // Sharing someone's household is using openCook.
  if (householdMemberIds(db, householdId).length > 1) return true;
  const lists = db
    .select({ id: s.shoppingList.id, kind: s.shoppingList.kind })
    .from(s.shoppingList)
    .where(eq(s.shoppingList.householdId, householdId))
    .all();
  return (
    lists.some((l) => l.kind === 'named') ||
    (lists.length > 0 &&
      exists(
        db
          .select({ id: s.shoppingListItem.id })
          .from(s.shoppingListItem)
          .where(
            inArray(
              s.shoppingListItem.listId,
              lists.map((l) => l.id),
            ),
          ),
      )) ||
    exists(
      db
        .select({ id: s.mealPlanEntry.id })
        .from(s.mealPlanEntry)
        .where(eq(s.mealPlanEntry.householdId, householdId)),
    ) ||
    exists(
      db
        .select({ id: s.pantryItem.itemId })
        .from(s.pantryItem)
        .where(eq(s.pantryItem.householdId, householdId)),
    ) ||
    exists(
      db
        .select({ id: s.purchaseEvent.id })
        .from(s.purchaseEvent)
        .where(eq(s.purchaseEvent.householdId, householdId)),
    ) ||
    exists(
      db
        .select({ id: s.shop.id })
        .from(s.shop)
        .where(eq(s.shop.householdId, householdId)),
    ) ||
    exists(
      db
        .select({ id: s.householdSection.id })
        .from(s.householdSection)
        .where(eq(s.householdSection.householdId, householdId)),
    )
  );
}

/**
 * Deletes a guest, and their household if nobody else is in it. With
 * `dataDir`, also deletes their photo files that nobody else uses.
 */
export function deleteGuest(db: Db, userId: string, dataDir?: string) {
  const hashes = db
    .selectDistinct({ hash: schema.image.hash })
    .from(schema.image)
    .where(eq(schema.image.ownerId, userId))
    .all()
    .map((i) => i.hash);
  const households = db
    .select({ id: schema.householdMember.householdId })
    .from(schema.householdMember)
    .where(eq(schema.householdMember.userId, userId))
    .all()
    .map((h) => h.id)
    .filter((h) => householdMemberIds(db, h).every((id) => id === userId));
  db.transaction((tx) => {
    if (households.length) {
      tx.delete(schema.household)
        .where(inArray(schema.household.id, households))
        .run();
    }
    tx.delete(schema.user)
      .where(and(eq(schema.user.id, userId), eq(schema.user.isAnonymous, true)))
      .run();
  });
  if (!dataDir || !hashes.length) return;
  // Identical photos share one file (saveImage), so keep those still used.
  const used = new Set(
    db
      .select({ hash: schema.image.hash })
      .from(schema.image)
      .where(inArray(schema.image.hash, hashes))
      .all()
      .map((i) => i.hash),
  );
  for (const hash of hashes) {
    if (!used.has(hash)) rmSync(imagePath(dataDir, hash), { force: true });
  }
}

/**
 * Deletes guests who saved nothing within a day, and any guest who hasn't
 * used openCook for 90 days. Returns how many went.
 */
export function cleanUpGuests(
  db: Db,
  now = new Date(),
  dataDir?: string,
): number {
  const s = schema;
  const lastSeen = db
    .select({ userId: s.session.userId, at: max(s.session.updatedAt).as('at') })
    .from(s.session)
    .groupBy(s.session.userId)
    .as('last_seen');
  const guests = db
    .select({
      id: s.user.id,
      createdAt: s.user.createdAt,
      updatedAt: s.user.updatedAt,
      seen: lastSeen.at,
    })
    .from(s.user)
    .leftJoin(lastSeen, eq(lastSeen.userId, s.user.id))
    .where(
      and(
        eq(s.user.isAnonymous, true),
        lt(s.user.createdAt, new Date(now.getTime() - EMPTY_GUEST_TTL_MS)),
      ),
    )
    .all();
  let removed = 0;
  for (const g of guests) {
    const seen = Math.max(
      g.updatedAt.getTime(),
      g.seen instanceof Date ? g.seen.getTime() : Number(g.seen ?? 0),
    );
    if (now.getTime() - seen > IDLE_GUEST_TTL_MS || !hasData(db, g.id)) {
      deleteGuest(db, g.id, dataDir);
      removed++;
    }
  }
  return removed;
}

/** Runs `cleanUpGuests` now and every hour. Returns a stop function. */
export function scheduleGuestCleanup(
  db: Db,
  dataDir: string,
  log = console.log,
) {
  const run = () => {
    try {
      const n = cleanUpGuests(db, new Date(), dataDir);
      if (n) log(`Removed ${n} unused guest${n === 1 ? '' : 's'}`);
    } catch (e) {
      console.error('Guest clean-up failed', e);
    }
  };
  run();
  const timer = setInterval(run, HOUR_MS);
  timer.unref();
  return () => clearInterval(timer);
}
