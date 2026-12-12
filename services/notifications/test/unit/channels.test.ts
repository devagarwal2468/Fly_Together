import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { createLogger } from '@ft/platform';
import { LogEmailChannel, LogSmsChannel, buildChannels } from '../../src/channels';
import type { OutgoingNotification } from '../../src/channels';
import type { NotificationsRepository } from '../../src/repositories/notifications-repository';

function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      lines.push(JSON.parse(String(chunk)));
      cb();
    },
  });
  return { logger: pino({ level: 'info' }, stream), lines };
}

const n: OutgoingNotification = {
  userId: 'u1',
  type: 'QUOTE_ADDED',
  title: 'New airline quote for BLR → DEL',
  body: 'IndiGo has quoted ₹4,850 per seat.',
  link: '/groups/g1',
  groupId: 'g1',
  eventId: 'e1',
  createdAt: new Date('2026-12-12T10:00:00Z'),
};

const fakeRepo = {} as NotificationsRepository;
const ctx = { exec: {} as never };

describe('log-only channels', () => {
  it('email placeholder logs a structured record without contact details or body', async () => {
    const { logger, lines } = capture();
    await new LogEmailChannel(logger).deliver(n, ctx);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      channel: 'email',
      userId: 'u1',
      notificationType: 'QUOTE_ADDED',
      eventId: 'e1',
      msg: 'email delivery skipped: log-only placeholder channel',
    });
    const raw = JSON.stringify(lines[0]);
    expect(raw).not.toContain('@');
    expect(raw).not.toContain('₹4,850');
  });

  it('sms placeholder logs a structured record', async () => {
    const { logger, lines } = capture();
    await new LogSmsChannel(logger).deliver(n, ctx);
    expect(lines[0]).toMatchObject({ channel: 'sms', userId: 'u1', eventId: 'e1' });
    const { time: _t, pid: _p, ...fields } = lines[0]!;
    expect(JSON.stringify(fields)).not.toMatch(/\+91|\d{10}/);
  });
});

describe('buildChannels', () => {
  const logger = createLogger({ service: 't', level: 'silent' });
  it('always includes in-app, log channels only behind flags', () => {
    const names = (email: boolean, sms: boolean) =>
      buildChannels({ repo: fakeRepo, logger, emailLog: email, smsLog: sms }).map((c) => c.name);
    expect(names(false, false)).toEqual(['in-app']);
    expect(names(true, false)).toEqual(['in-app', 'email-log']);
    expect(names(true, true)).toEqual(['in-app', 'email-log', 'sms-log']);
  });
});
