import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadConfig, baseConfigSchema } from '../src/config';

describe('loadConfig', () => {
  const schema = baseConfigSchema.extend({ EXTRA: z.string().default('x') });

  it('applies defaults and coerces numbers', () => {
    const c = loadConfig(schema, { SERVICE_NAME: 'groups', PORT: '4002' });
    expect(c.PORT).toBe(4002);
    expect(c.NODE_ENV).toBe('development');
    expect(c.EXTRA).toBe('x');
  });

  it('fails fast with every problem listed', () => {
    expect(() => loadConfig(schema, { PORT: 'abc' })).toThrow(
      /SERVICE_NAME[\s\S]*PORT|PORT[\s\S]*SERVICE_NAME/,
    );
  });

  it('refuses to run in production without a real database', () => {
    expect(() => loadConfig(schema, { SERVICE_NAME: 'groups', NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
