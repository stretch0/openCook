import { z } from 'zod';

/**
 * The `Idempotency-Key` header: a value the client makes up (a UUID) for a
 * request it may have to send again. The server answers a repeat with the
 * first response instead of doing it twice.
 */
export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

export const idempotencyKeySchema = z
  .string()
  .min(8)
  .max(100)
  .regex(/^[\w.:-]+$/, 'Use letters, numbers, dots, colons and dashes.');
