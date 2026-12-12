/**
 * A random v4 UUID in the browser. `crypto.randomUUID` exists only in secure contexts (HTTPS or
 * localhost), so on a plain-http address such as a LAN demo, or in older mobile browsers, it is
 * missing. `crypto.getRandomValues` works everywhere, so the fallback builds the same RFC 9562
 * v4 layout from 16 random bytes.
 */
export function newUuid(
  c: Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>> = crypto,
): string {
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; // version 4
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC variant (10xx)
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
