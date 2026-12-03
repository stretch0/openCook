import { and, eq, gt, isNull, or } from 'drizzle-orm';
import { type Db, schema } from '@opencook/db';
import { HttpError } from './errors.js';

/** The invite code in a sign-up request's body, if any. */
export function inviteCodeFrom(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'inviteCode' in body) {
    const code = (body as { inviteCode: unknown }).inviteCode;
    return typeof code === 'string' && code ? code : undefined;
  }
  return undefined;
}

/**
 * An instance invite (from Admin) that can still be used by this email, or
 * a 403 saying one is needed.
 */
export function findUsableInvite(
  db: Db,
  code: string | undefined,
  email: string,
) {
  const invite = code
    ? db
        .select()
        .from(schema.invite)
        .where(
          and(
            eq(schema.invite.code, code),
            isNull(schema.invite.usedAt),
            or(
              isNull(schema.invite.expiresAt),
              gt(schema.invite.expiresAt, new Date()),
            ),
          ),
        )
        .get()
    : undefined;
  if (!invite || (invite.email && invite.email !== email.toLowerCase())) {
    throw new HttpError(
      403,
      'A valid invite code is needed to join this instance.',
    );
  }
  return invite;
}

export function markInviteUsed(db: Db, code: string, userId: string) {
  db.update(schema.invite)
    .set({ usedBy: userId, usedAt: new Date() })
    .where(and(eq(schema.invite.code, code), isNull(schema.invite.usedAt)))
    .run();
}
