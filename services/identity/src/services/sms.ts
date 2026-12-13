import { maskIndianMobile } from '@ft/contracts';
import { AppError, type Logger } from '@ft/platform';

/** A one-time code to deliver by SMS. `to` is +91XXXXXXXXXX (validated by the contract). */
export interface VerificationSms {
  to: string;
  code: string;
  expiresInMinutes: number;
}

/**
 * Port for sending SMS. The only implementation today is the log-only adapter below.
 *
 * Before launch a real adapter is needed: in India, application-to-person SMS must go through a
 * provider registered on a telecom operator's DLT platform (TRAI's Telecom Commercial
 * Communications Customer Preference Regulations), with a registered sender ID (header) and an
 * approved OTP template. No provider is integrated here and no provider API is assumed; the
 * adapter only has to implement this interface and throw SmsUnavailableError when it fails.
 */
export interface SmsSender {
  sendVerificationCode(msg: VerificationSms): Promise<void>;
}

export class SmsUnavailableError extends AppError {
  constructor() {
    super(
      503,
      'UPSTREAM_UNAVAILABLE',
      'We could not send a text message right now. Please try again in a few minutes.',
      'SMS_UNAVAILABLE',
    );
  }
}

/** Codes the log-only adapter "sent", kept in memory for local scripts (seed, E2E, system test). */
export interface DevSmsOutbox {
  latest(phone: string): { code: string; sentAt: string } | undefined;
}

export interface SmsSetup {
  sender: SmsSender;
  /** Present only outside production. */
  devOutbox?: DevSmsOutbox;
  /** Present only on a public demo: codes are shown to the person on screen instead of sent. */
  demoCodes?: DevSmsOutbox;
}

/**
 * Chooses the SMS adapter for NODE_ENV:
 * - production: no provider is configured, so every send fails with 503 SMS_UNAVAILABLE. The log
 *   line carries the masked number only; the code is never logged, kept or returned.
 * - development: the code is printed in the local terminal (so a person can complete the demo)
 *   and kept in a bounded in-memory outbox for the loopback-only dev route.
 * - test: kept in the outbox, never logged.
 * - production with publicDemo (PUBLIC_DEMO=true): nothing is sent; the code is kept in memory
 *   and returned to the signed-in person in the challenge (demoCode), so a demo site works with
 *   no SMS provider. Never logged. The web app labels every page as a demo.
 */
export function createSmsSetup(opts: {
  nodeEnv: 'development' | 'test' | 'production';
  logger: Logger;
  /** Most numbers kept in the dev outbox (oldest dropped first). */
  outboxLimit?: number;
  /** PUBLIC_DEMO=true: show codes on screen instead of sending them (see above). */
  publicDemo?: boolean;
}): SmsSetup {
  const { logger } = opts;
  if (opts.nodeEnv === 'production' && opts.publicDemo) {
    const outbox = boundedOutbox(opts.outboxLimit ?? 1000);
    return { sender: { sendVerificationCode: async (msg) => outbox.put(msg) }, demoCodes: outbox };
  }
  if (opts.nodeEnv === 'production') {
    return {
      sender: {
        async sendVerificationCode(msg) {
          logger.warn(
            { to: maskIndianMobile(msg.to), channel: 'sms' },
            'SMS not sent: no SMS provider is configured (a DLT-registered provider is required)',
          );
          throw new SmsUnavailableError();
        },
      },
    };
  }

  const outbox = boundedOutbox(opts.outboxLimit ?? 1000);
  return {
    sender: {
      async sendVerificationCode(msg) {
        outbox.put(msg);
        if (opts.nodeEnv === 'development') {
          logger.info(
            { to: maskIndianMobile(msg.to), channel: 'sms' },
            `DEVELOPMENT ONLY, not sent: verification code ${msg.code} for ${maskIndianMobile(msg.to)}`,
          );
        }
      },
    },
    devOutbox: outbox,
  };
}

/** The last code per number, in memory, oldest numbers dropped first beyond `limit`. */
function boundedOutbox(limit: number): DevSmsOutbox & { put(msg: VerificationSms): void } {
  const outbox = new Map<string, { code: string; sentAt: string }>();
  return {
    put(msg) {
      outbox.delete(msg.to); // re-insert so Map order is "least recently sent first"
      outbox.set(msg.to, { code: msg.code, sentAt: new Date().toISOString() });
      while (outbox.size > limit) outbox.delete(outbox.keys().next().value!);
    },
    latest: (phone) => outbox.get(phone),
  };
}
