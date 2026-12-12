import { describe, expect, it } from 'vitest';
import type { TestModule } from 'vitest/node';
import { annotation, summaryNotice } from './github-annotations';

const ROOT = '/repo';

describe('annotation', () => {
  it('writes a driver error with no frame in our code (the built-in reporter drops these)', () => {
    const line = annotation(
      'Unhandled error',
      {
        name: 'error',
        message: 'terminating connection due to administrator command',
        stack:
          'error: terminating connection\n    at Parser.parseErrorMessage (/repo/node_modules/pg-protocol/dist/parser.js:285:98)',
        stacks: [{ file: '/repo/node_modules/pg-protocol/dist/parser.js', line: 285, column: 98 }],
      },
      ROOT,
    );
    expect(line).toBe(
      '::error title=Unhandled error::error: terminating connection due to administrator command%0A' +
        '    at Parser.parseErrorMessage (/repo/node_modules/pg-protocol/dist/parser.js:285:98)',
    );
  });

  it('points at the first frame in our code, relative to the repo root', () => {
    const line = annotation(
      '[integration] services/groups/test/integration/x.test.ts > joins',
      {
        message: 'expected 1 to be 2',
        stacks: [
          { file: '/repo/node_modules/vitest/dist/index.js', line: 1, column: 1 },
          { file: '/repo/services/groups/test/integration/x.test.ts', line: 42, column: 7 },
        ],
      },
      ROOT,
    );
    expect(line).toBe(
      '::error file=services/groups/test/integration/x.test.ts,line=42,col=7,' +
        'title=[integration] services/groups/test/integration/x.test.ts > joins::Error: expected 1 to be 2',
    );
  });

  it('escapes characters that would break the workflow command', () => {
    const line = annotation('a: b, c', { message: '100% done\r\nnext' }, ROOT);
    expect(line).toBe('::error title=a%3A b%2C c::Error: 100%25 done%0D%0Anext');
  });

  it('summarises counts and names the files that skipped tests', () => {
    const mod = (id: string, states: string[]) =>
      ({
        moduleId: `${ROOT}/${id}`,
        children: { allTests: () => states.map((state) => ({ result: () => ({ state }) })) },
      }) as unknown as TestModule;
    const line = summaryNotice(
      [
        mod('a.test.ts', ['passed', 'passed']),
        mod('pg-only.test.ts', ['skipped']),
        mod('b.test.ts', ['failed', 'passed']),
      ],
      ROOT,
    );
    expect(line).toBe(
      '::notice title=Vitest summary::passed 3, failed 1, skipped 1%0Askipped in: pg-only.test.ts',
    );
  });
});
