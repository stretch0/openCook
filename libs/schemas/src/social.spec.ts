import { feedQuerySchema } from './social.js';
import { BIO_MAX, updateMeSchema } from './user.js';

describe('social schemas', () => {
  it('keeps bios short', () => {
    expect(updateMeSchema.parse({ bio: '  Bakes bread.  ' })).toEqual({
      bio: 'Bakes bread.',
    });
    expect(updateMeSchema.parse({ bio: null })).toEqual({ bio: null });
    expect(
      updateMeSchema.safeParse({ bio: 'x'.repeat(BIO_MAX + 1) }).success,
    ).toBe(false);
  });

  it('pages the feed', () => {
    expect(feedQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(feedQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
  });
});
