type ErrorLike = { code?: unknown; constraint?: unknown; cause?: unknown };

/** Walks drizzle's DrizzleQueryError wrapper(s) to the driver error that carries the SQLSTATE. */
function driverError(err: unknown): ErrorLike | undefined {
  let e = err as ErrorLike | undefined;
  for (let depth = 0; e && depth < 5; depth++) {
    if (typeof e.code === 'string' && /^[0-9A-Z]{5}$/.test(e.code)) return e;
    e = e.cause as ErrorLike | undefined;
  }
  return undefined;
}

export function sqlState(err: unknown): string | undefined {
  return driverError(err)?.code as string | undefined;
}

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = driverError(err);
  if (!e || e.code !== '23505') return false;
  return constraint === undefined || e.constraint === constraint;
}
