# ADR 0004 — EdDSA access tokens, JWKS, rotating refresh tokens, cookie sessions in the BFF

Date: 2026-12-12 · Status: accepted

## Decision

- Identity signs 15-minute access tokens with Ed25519 (`alg: EdDSA`, `typ: at+jwt`, `iss`, `aud`, `kid`).
  Verifiers pin the algorithm and check issuer/audience (RFC 8725). Other services fetch the public key from
  identity's JWKS, so only identity can mint tokens and keys can rotate by `kid`.
- Refresh tokens are 256-bit random strings stored as SHA-256 hashes, rotated on every use; presenting a revoked
  token revokes the whole family (reuse detection, RFC 9700).
- The browser never sees tokens in JavaScript: the Next.js BFF keeps them in `HttpOnly; Secure; SameSite` cookies
  and checks `Origin` on state-changing requests.
- Passwords: argon2id (m=19456 KiB, t=2, p=1), 15–128 characters, blocklist, no composition rules (NIST SP 800-63B-4).
