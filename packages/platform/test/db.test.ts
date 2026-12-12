import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { survivePoolErrors } from '../src/db';

// A pool that never connects: no query is run, only its 'error' event is used.
const newPool = () => new pg.Pool({ connectionString: 'postgres://nobody@127.0.0.1:1/none' });

afterEach(() => {
  vi.restoreAllMocks();
});

describe('survivePoolErrors', () => {
  it('is needed: without a listener a lost idle connection throws (and would end the process)', async () => {
    const pool = newPool();
    expect(() => pool.emit('error', new Error('terminating connection'))).toThrow(
      'terminating connection',
    );
    await pool.end();
  });

  it('logs the lost connection instead of throwing', async () => {
    const pool = newPool();
    const warn = vi.fn();
    survivePoolErrors(pool, 'groups', { warn } as never);
    const err = new Error('terminating connection due to administrator command');
    expect(() => pool.emit('error', err)).not.toThrow();
    expect(warn).toHaveBeenCalledWith({ err }, expect.stringContaining('idle connection lost'));
    await pool.end();
  });

  it('falls back to a process warning when no logger is given', async () => {
    const pool = newPool();
    const emitWarning = vi.spyOn(process, 'emitWarning').mockImplementation(() => {});
    survivePoolErrors(pool, 'identity');
    expect(() => pool.emit('error', new Error('connection reset'))).not.toThrow();
    expect(emitWarning).toHaveBeenCalledWith(
      'identity: idle database connection lost (connection reset)',
    );
    await pool.end();
  });
});
