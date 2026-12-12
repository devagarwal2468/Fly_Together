import { describe, expect, it } from 'vitest';
import { isV8Abort } from './v8-abort';

describe('isV8Abort', () => {
  it('recognises the V8 abort seen in CI', () => {
    const log =
      '\n\n#\n# Fatal error in , line 0\n# Check failed: jit_page.has_value().\n#\n#\n#\n' +
      '#FailureMessage Object: 0x7ffd54491b00\n----- Native stack trace -----\n';
    expect(isV8Abort(log)).toBe(true);
  });

  it('does not match errors from our own code', () => {
    expect(isV8Abort('Error: EADDRINUSE: address already in use 127.0.0.1:4401\n    at main')).toBe(
      false,
    );
    expect(isV8Abort('ZodError: DATABASE_URL Check failed: required')).toBe(false);
  });
});
