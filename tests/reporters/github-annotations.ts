import type { Reporter, TestModule, Vitest } from 'vitest/node';

/** The fields of a Vitest error this reporter reads. */
export interface ReportedError {
  name?: string;
  message: string;
  stack?: string;
  stacks?: ReadonlyArray<{ file: string; line: number; column: number }>;
}

const MAX_STACK_LINES = 12;

/** GitHub workflow-command escaping for the message and for property values. */
const escapeData = (s: string) =>
  s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escapeProperty = (s: string) => escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/**
 * One `::error` line. Points at the first stack frame in our own code when there is one;
 * otherwise the annotation is still written, without a location. Vitest's built-in
 * github-actions reporter drops errors with no frame in our code, which hid every database
 * driver error (stack only in node_modules) behind "Process completed with exit code 1".
 */
export function annotation(title: string, error: ReportedError, root: string): string {
  const frame = error.stacks?.find((s) => !s.file.includes('/node_modules/'));
  const props = [`title=${escapeProperty(title)}`];
  if (frame) {
    const file = frame.file.startsWith(`${root}/`) ? frame.file.slice(root.length + 1) : frame.file;
    props.unshift(`file=${escapeProperty(file)}`, `line=${frame.line}`, `col=${frame.column}`);
  }
  const head = `${error.name ?? 'Error'}: ${error.message}`;
  const stack = (error.stack ?? '')
    .split('\n')
    .filter((l) => l.trim().startsWith('at '))
    .slice(0, MAX_STACK_LINES)
    .join('\n');
  return `::error ${props.join(',')}::${escapeData(stack ? `${head}\n${stack}` : head)}`;
}

/** Counts per test state, plus which files had skipped tests (e.g. real-database-only suites). */
export function summaryNotice(testModules: ReadonlyArray<TestModule>, root: string): string {
  const counts = { passed: 0, failed: 0, skipped: 0 };
  const skippedFiles = new Set<string>();
  for (const mod of testModules) {
    for (const test of mod.children.allTests()) {
      const state = test.result().state;
      if (state === 'passed' || state === 'failed' || state === 'skipped') counts[state] += 1;
      if (state === 'skipped') skippedFiles.add(mod.moduleId.replace(`${root}/`, ''));
    }
  }
  const head = `passed ${counts.passed}, failed ${counts.failed}, skipped ${counts.skipped}`;
  const files = [...skippedFiles].sort();
  const body = files.length ? `${head}\nskipped in: ${files.join(', ')}` : head;
  return `::notice title=${escapeProperty('Vitest summary')}::${escapeData(body)}`;
}

/** Writes failed tests, failed files and unhandled errors as GitHub annotations. */
export default class GithubAnnotationsReporter implements Reporter {
  private root = process.cwd();

  onInit(vitest: Vitest): void {
    this.root = vitest.config.root;
  }

  onTestRunEnd(
    testModules: ReadonlyArray<TestModule>,
    unhandledErrors: ReadonlyArray<ReportedError>,
  ): void {
    const lines: string[] = [];
    for (const error of unhandledErrors)
      lines.push(annotation('Unhandled error', error, this.root));
    for (const mod of testModules) {
      const where = `${mod.project.name ? `[${mod.project.name}] ` : ''}${mod.moduleId.replace(`${this.root}/`, '')}`;
      for (const error of mod.errors()) lines.push(annotation(`${where} (file)`, error, this.root));
      for (const test of mod.children.allTests('failed')) {
        const result = test.result();
        if (result.state !== 'failed') continue;
        for (const error of result.errors) {
          lines.push(annotation(`${where} > ${test.fullName}`, error, this.root));
        }
      }
    }
    lines.push(summaryNotice(testModules, this.root));
    process.stdout.write(`\n${lines.join('\n')}\n`);
  }
}
