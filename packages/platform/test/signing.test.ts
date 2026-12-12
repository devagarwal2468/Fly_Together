import { createHmac, generateKeyPairSync, sign, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EVENT_SIGNATURE_CONTEXT, signPayload, verifySignature } from '../src/signing';

// F9: producers sign with an Ed25519 private key; consumers verify with the public key only.
describe('Ed25519 event signatures', () => {
  const identity = generateKeyPairSync('ed25519');
  const groups = generateKeyPairSync('ed25519');
  const body = JSON.stringify({ hello: 'world' });
  const now = new Date('2026-12-12T10:00:00Z');
  const t = now.getTime();

  it('header is t=<ms>,v2=<base64url Ed25519 signature over context + t + newline + body>', () => {
    const header = signPayload(identity.privateKey, body, now);
    const m = /^t=(\d+),v2=([A-Za-z0-9_-]{86})$/.exec(header);
    expect(m, header).not.toBeNull();
    expect(m![1]).toBe(String(t));
    // Checked independently with node:crypto, so the documented message format is the real one.
    const message = Buffer.from(`${EVENT_SIGNATURE_CONTEXT}${t}\n${body}`, 'utf8');
    expect(verify(null, message, identity.publicKey, Buffer.from(m![2]!, 'base64url'))).toBe(true);
  });

  it('verifies with the public key alone', () => {
    const header = signPayload(identity.privateKey, body, now);
    expect(verifySignature(identity.publicKey, body, header, now)).toBe(true);
  });

  it("rejects a tampered body, a tampered timestamp and another producer's key", () => {
    const header = signPayload(identity.privateKey, body, now);
    expect(verifySignature(identity.publicKey, body + ' ', header, now)).toBe(false);
    const shifted = header.replace(`t=${t}`, `t=${t + 1}`);
    expect(verifySignature(identity.publicKey, body, shifted, now)).toBe(false);
    expect(verifySignature(groups.publicKey, body, header, now)).toBe(false);
  });

  it('keeps the 5-minute window in both directions', () => {
    const header = signPayload(identity.privateKey, body, now);
    const at = (ms: number) => new Date(t + ms);
    expect(verifySignature(identity.publicKey, body, header, at(5 * 60_000))).toBe(true);
    expect(verifySignature(identity.publicKey, body, header, at(-5 * 60_000))).toBe(true);
    expect(verifySignature(identity.publicKey, body, header, at(6 * 60_000))).toBe(false);
    expect(verifySignature(identity.publicKey, body, header, at(-6 * 60_000))).toBe(false);
  });

  it('rejects malformed and missing headers', () => {
    expect(verifySignature(identity.publicKey, body, 'garbage', now)).toBe(false);
    expect(verifySignature(identity.publicKey, body, undefined, now)).toBe(false);
    expect(verifySignature(identity.publicKey, body, `t=${t},v2=`, now)).toBe(false);
  });

  // What a consumer holds is public. None of these let it produce an accepted signature.
  describe('a holder of the public key cannot forge', () => {
    const publicDer = identity.publicKey.export({ type: 'spki', format: 'der' });
    const publicPem = identity.publicKey.export({ type: 'spki', format: 'pem' }).toString();

    it('refuses the old HMAC (v1) header keyed with the public key in any encoding', () => {
      for (const secret of [publicDer, publicPem, publicDer.toString('base64')]) {
        const mac = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
        expect(verifySignature(identity.publicKey, body, `t=${t},v1=${mac}`, now)).toBe(false);
      }
    });

    it('cannot turn the public key into a signing key', () => {
      expect(() => sign(null, Buffer.from(body), identity.publicKey)).toThrow();
      expect(() => signPayload(identity.publicKey, body, now)).toThrow();
    });

    it('refuses an Ed25519 signature over the body without the context prefix', () => {
      // Domain separation: a signature this key made for another purpose does not verify here.
      const bare = sign(null, Buffer.from(`${t}\n${body}`), identity.privateKey);
      const header = `t=${t},v2=${bare.toString('base64url')}`;
      expect(verifySignature(identity.publicKey, body, header, now)).toBe(false);
    });
  });

  it('refuses to sign or verify with a key that is not Ed25519', () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
    expect(() => signPayload(rsa.privateKey, body, now)).toThrow(/Ed25519/);
    const header = signPayload(identity.privateKey, body, now);
    expect(verifySignature(rsa.publicKey, body, header, now)).toBe(false);
  });
});
