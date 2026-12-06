import { z } from 'zod';

/**
 * Push services browsers subscribe through. The server posts to the endpoint
 * a browser gives it, so only these hosts are accepted.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isPushEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      PUSH_HOSTS.some((h) => h.test(url.hostname))
    );
  } catch {
    return false;
  }
}

/** What `PushSubscription.toJSON()` gives, as the app sends it. */
export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(2048)
    .refine(isPushEndpoint, 'Not a browser push service'),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(64),
  }),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionSchema>;

export const pushKeySchema = z.object({ publicKey: z.string() });

/** A kitchen timer the server should ring by notification. */
export const startTimerSchema = z.object({
  label: z.string().trim().min(1).max(100),
  seconds: z
    .number()
    .int()
    .min(1)
    .max(24 * 3600),
  /** The app page to open from the notification. */
  path: z
    .string()
    .max(300)
    .regex(/^\/(?!\/)/, 'A path in the app'),
});
export type StartTimer = z.infer<typeof startTimerSchema>;

export const timerSchema = z.object({ id: z.string(), endsAt: z.string() });
export type ServerTimer = z.infer<typeof timerSchema>;
