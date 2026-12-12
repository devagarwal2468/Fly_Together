/**
 * A V8 engine abort ("# Fatal error in ..., # Check failed: ...") inside Node itself, not an
 * error from our code. Seen on GitHub's runners as `Check failed: jit_page.has_value()` while a
 * service was booting under Node 24.22.3 (CI run 49001437389). The system test restarts a
 * service only for this signature; any crash of ours (stack trace, exit code) still fails it.
 */
export const isV8Abort = (log: string): boolean => /# Fatal error in[\s\S]*Check failed:/.test(log);
