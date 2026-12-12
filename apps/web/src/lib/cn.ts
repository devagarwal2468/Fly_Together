/** Joins class names, skipping falsy values. Small on purpose: no runtime class merging. */
export function cn(...parts: unknown[]): string {
  return parts.filter((p): p is string => typeof p === 'string' && p.length > 0).join(' ');
}
