import { zValidator } from '@hono/zod-validator';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { schema } from '@opencook/db';
import { type Me, updateMeSchema, upgradeGuestSchema } from '@opencook/schemas';
import { passwordHasher } from '../auth.js';
import { type AuthedEnv, requireUser } from '../context.js';
import { HttpError } from '../services/errors.js';
import { needsAccount, upgradeGuest } from '../services/guests.js';

function toMe(u: typeof schema.user.$inferSelect): Me {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    units: u.units,
    timezone: u.timezone,
    bio: u.bio,
    isAnonymous: u.isAnonymous,
    findable: u.findable,
    newRecipeVisibility: u.newRecipeVisibility,
  };
}

export const meRoutes = new Hono<AuthedEnv>()
  .use(requireUser)
  .get('/', (c) => {
    const me = c
      .get('db')
      .select()
      .from(schema.user)
      .where(eq(schema.user.id, c.get('user').id))
      .get();
    if (!me) return c.json({ error: 'Unauthorized' }, 401);
    return c.json(toMe(me));
  })
  .patch('/', zValidator('json', updateMeSchema), (c) => {
    const { bio, ...rest } = c.req.valid('json');
    // A bio is for a public profile, which guests don't have.
    if (bio && c.get('user').isAnonymous) {
      throw needsAccount('have a public profile');
    }
    const [me] = c
      .get('db')
      .update(schema.user)
      .set({ ...rest, ...(bio === undefined ? {} : { bio: bio || null }) })
      .where(eq(schema.user.id, c.get('user').id))
      .returning()
      .all();
    return c.json(toMe(me));
  })
  /**
   * A guest signs up: the same user becomes an account, so everything they
   * saved stays where it is (services/guests.ts).
   */
  .post('/upgrade', zValidator('json', upgradeGuestSchema), async (c) => {
    const config = c.get('config');
    if (c.req.valid('json').password && !config.passwordLogin) {
      throw new HttpError(
        422,
        'Passwords are turned off here. Add a passkey instead.',
      );
    }
    const me = await upgradeGuest(
      c.get('db'),
      c.get('user').id,
      c.req.valid('json'),
      {
        password: await passwordHasher(c.get('auth')),
        inviteOnly: config.inviteOnly,
        firstUserAdmin: config.firstUserAdmin,
      },
    );
    return c.json(toMe(me));
  });
