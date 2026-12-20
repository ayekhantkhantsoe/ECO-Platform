import { describe, expect, it } from 'vitest';

import { moderationReasonSchema } from './moderation.js';

describe('moderationReasonSchema', () => {
  it('needs a real reason and trims it', () => {
    expect(moderationReasonSchema.parse({ reason: '  Counterfeit  ' })).toEqual(
      { reason: 'Counterfeit' },
    );
    expect(moderationReasonSchema.safeParse({ reason: 'no' }).success).toBe(
      false,
    );
    expect(moderationReasonSchema.safeParse({}).success).toBe(false);
    expect(
      moderationReasonSchema.safeParse({ reason: 'x'.repeat(501) }).success,
    ).toBe(false);
  });
});
