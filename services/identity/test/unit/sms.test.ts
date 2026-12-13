import { describe, expect, it } from 'vitest';
import type { Logger } from '@ft/platform';
import { createSmsSetup } from '../../src/services/sms';

/** A logger that records every call (message + bindings) as one string. */
function recordingLogger() {
  const lines: string[] = [];
  const rec =
    (level: string) =>
    (...args: unknown[]) => {
      lines.push(`${level} ${JSON.stringify(args)}`);
    };
  const logger = {
    info: rec('info'),
    warn: rec('warn'),
    error: rec('error'),
    debug: rec('debug'),
    trace: rec('trace'),
    fatal: rec('fatal'),
    child: () => logger,
  } as unknown as Logger;
  return { logger, lines };
}

const MSG = { to: '+919876543210', code: '482913', expiresInMinutes: 10 };

describe('log-only SMS adapter', () => {
  it('production: never logs, keeps or exposes the code; refuses with 503 SMS_UNAVAILABLE', async () => {
    const { logger, lines } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'production', logger });
    expect(setup.devOutbox).toBeUndefined();
    await expect(setup.sender.sendVerificationCode(MSG)).rejects.toMatchObject({
      statusCode: 503,
      reason: 'SMS_UNAVAILABLE',
    });
    const all = lines.join('\n');
    expect(all).not.toContain('482913');
    expect(all).not.toContain('9876543210');
    expect(all).toContain('+91 98xxxxxx10');
  });

  it('development: logs the code (local terminal only) with the masked number, and keeps it for the dev outbox', async () => {
    const { logger, lines } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'development', logger });
    await setup.sender.sendVerificationCode(MSG);
    const all = lines.join('\n');
    expect(all).toContain('482913');
    expect(all).not.toContain('9876543210');
    expect(setup.devOutbox!.latest('+919876543210')).toMatchObject({ code: '482913' });
    expect(setup.devOutbox!.latest('+918765432109')).toBeUndefined();
  });

  it('test: keeps the code for the dev outbox but never logs it', async () => {
    const { logger, lines } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'test', logger });
    await setup.sender.sendVerificationCode(MSG);
    expect(lines.join('\n')).not.toContain('482913');
    expect(setup.devOutbox!.latest('+919876543210')?.code).toBe('482913');
  });

  it('the dev outbox is bounded (oldest numbers are dropped)', async () => {
    const { logger } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'test', logger, outboxLimit: 3 });
    for (let i = 0; i < 5; i++) {
      await setup.sender.sendVerificationCode({ ...MSG, to: `+91987654321${i}` });
    }
    expect(setup.devOutbox!.latest('+919876543210')).toBeUndefined();
    expect(setup.devOutbox!.latest('+919876543211')).toBeUndefined();
    expect(setup.devOutbox!.latest('+919876543214')).toBeDefined();
  });
  it('production + publicDemo: keeps the code for the person to see, never logs or refuses', async () => {
    const { logger, lines } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'production', logger, publicDemo: true });
    await setup.sender.sendVerificationCode(MSG);
    expect(setup.devOutbox).toBeUndefined(); // no dev route on a demo either
    expect(setup.demoCodes!.latest('+919876543210')?.code).toBe('482913');
    expect(lines.join('\n')).not.toContain('482913');
  });

  it('publicDemo changes nothing outside production', async () => {
    const { logger } = recordingLogger();
    const setup = createSmsSetup({ nodeEnv: 'development', logger, publicDemo: true });
    expect(setup.demoCodes).toBeUndefined();
    expect(setup.devOutbox).toBeDefined();
  });
});
