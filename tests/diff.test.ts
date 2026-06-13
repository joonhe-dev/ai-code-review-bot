import { parseDiff, truncateDiff } from '../src/utils/diff';
import type { DiffFile } from '../src/utils/diff';

describe('parseDiff', () => {
  it('correctly splits multi-file diffs', () => {
    const diff = [
      'diff --git a/src/foo.ts b/src/foo.ts',
      'index abc..def 100644',
      '--- a/src/foo.ts',
      '+++ b/src/foo.ts',
      '@@ -1,3 +1,4 @@',
      ' line1',
      '+added line',
      ' line2',
      ' line3',
      'diff --git a/src/bar.ts b/src/bar.ts',
      'index ghi..jkl 100644',
      '--- a/src/bar.ts',
      '+++ b/src/bar.ts',
      '@@ -10,2 +10,3 @@',
      ' oldline1',
      '+newline1',
      ' oldline2',
    ].join('\n');

    const files = parseDiff(diff);

    expect(files).toHaveLength(2);
    expect(files[0]!.oldPath).toBe('src/foo.ts');
    expect(files[0]!.newPath).toBe('src/foo.ts');
    expect(files[1]!.oldPath).toBe('src/bar.ts');
    expect(files[1]!.newPath).toBe('src/bar.ts');
  });

  it('extracts hunks with line numbers', () => {
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1,5 +1,7 @@',
      ' line1',
      '+added1',
      '+added2',
      ' line2',
      '@@ -20,3 +22,4 @@',
      ' old20',
      '+new20',
      ' old21',
      ' old22',
    ].join('\n');

    const files = parseDiff(diff);

    expect(files).toHaveLength(1);
    const hunks = files[0]!.hunks;
    expect(hunks).toHaveLength(2);

    expect(hunks[0]!.oldStart).toBe(1);
    expect(hunks[0]!.oldLines).toBe(5);
    expect(hunks[0]!.newStart).toBe(1);
    expect(hunks[0]!.newLines).toBe(7);
    expect(hunks[0]!.content).toContain('@@ -1,5 +1,7 @@');

    expect(hunks[1]!.oldStart).toBe(20);
    expect(hunks[1]!.oldLines).toBe(3);
    expect(hunks[1]!.newStart).toBe(22);
    expect(hunks[1]!.newLines).toBe(4);
  });

  it('handles hunks with omitted line counts (defaults to 1)', () => {
    const diff = [
      'diff --git a/a.ts b/a.ts',
      '--- a/a.ts',
      '+++ b/a.ts',
      '@@ -5 +5,2 @@',
      ' old',
      '+new',
    ].join('\n');

    const files = parseDiff(diff);
    const hunk = files[0]!.hunks[0]!;

    expect(hunk.oldStart).toBe(5);
    expect(hunk.oldLines).toBe(1);
    expect(hunk.newStart).toBe(5);
    expect(hunk.newLines).toBe(2);
  });

  it('handles empty diff', () => {
    const files = parseDiff('');
    expect(files).toEqual([]);
  });

  it('handles diff with no hunks', () => {
    const diff = [
      'diff --git a/deleted.txt b/deleted.txt',
      'deleted file mode 100644',
    ].join('\n');

    const files = parseDiff(diff);
    expect(files).toHaveLength(1);
    expect(files[0]!.hunks).toHaveLength(0);
  });
});

describe('truncateDiff', () => {
  it('returns original if under limit', () => {
    const diff = 'small diff content';
    const result = truncateDiff(diff, 100);
    expect(result).toBe(diff);
  });

  it('returns original if exactly at limit', () => {
    const diff = 'x'.repeat(50);
    const result = truncateDiff(diff, 50);
    expect(result).toBe(diff);
  });

  it('truncates content that exceeds max size', () => {
    const diff = [
      'diff --git a/big1.ts b/big1.ts',
      '--- a/big1.ts',
      '+++ b/big1.ts',
      '@@ -1,1 +1,1 @@',
      '-old',
      '+new',
      'diff --git a/big2.ts b/big2.ts',
      '--- a/big2.ts',
      '+++ b/big2.ts',
      '@@ -1,1 +1,1 @@',
      '-old2',
      '+new2',
      ...Array(200).fill('some content line that repeats'),
    ].join('\n');

    const maxSize = 200;
    const result = truncateDiff(diff, maxSize);

    expect(result.length).toBeLessThanOrEqual(maxSize + 200); // allow some overhead tolerance
    expect(result).toContain('diff --git a/big1.ts');
    expect(result).toContain('diff --git a/big2.ts');
    expect(result).toContain('truncated');
  });

  it('includes file headers in truncated output', () => {
    const diff = [
      'diff --git a/file1.ts b/file1.ts',
      '--- a/file1.ts',
      '+++ b/file1.ts',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      'diff --git a/file2.ts b/file2.ts',
      '--- a/file2.ts',
      '+++ b/file2.ts',
      ...Array(300).fill('padding line to make diff big enough for truncation'),
    ].join('\n');

    const maxSize = 300;
    const result = truncateDiff(diff, maxSize);

    expect(result).toContain('diff --git a/file1.ts');
    expect(result).toContain('diff --git a/file2.ts');
  });
});
