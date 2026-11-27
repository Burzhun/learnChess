import { describe, expect, it } from 'vitest';
import { healthSchema } from './index';

describe('health contract', () => {
  it('accepts the public health payload and rejects extra fields', () => {
    expect(
      healthSchema.parse({ status: 'ok', service: 'chess-coach-api' }).status,
    ).toBe('ok');
    expect(
      healthSchema.safeParse({
        status: 'ok',
        service: 'chess-coach-api',
        secret: 'no',
      }).success,
    ).toBe(false);
  });
});
