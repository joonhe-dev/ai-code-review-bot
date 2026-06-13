import { loadRules, checkRules, type Rule } from '../src/rules/index';

describe('loadRules', () => {
  it('returns built-in rules when no custom path', () => {
    const rules = loadRules();
    expect(rules.length).toBeGreaterThanOrEqual(5);
    const ids = rules.map((r) => r.id);
    expect(ids).toContain('no-console');
    expect(ids).toContain('no-todo');
    expect(ids).toContain('no-debugger');
    expect(ids).toContain('no-hardcoded-secrets');
    expect(ids).toContain('prefer-const');
  });

  it('returns only built-in rules when custom path does not exist', () => {
    const rules = loadRules('/nonexistent/path/rules.json');
    const builtinCount = loadRules().length;
    expect(rules.length).toBe(builtinCount);
  });

  it('each built-in rule has required fields', () => {
    const rules = loadRules();
    for (const rule of rules) {
      expect(rule.id).toBeTruthy();
      expect(rule.name).toBeTruthy();
      expect(rule.description).toBeTruthy();
      expect(rule.severity).toMatch(/^(error|warning|info)$/);
      expect(rule.pattern).toBeInstanceOf(RegExp);
      expect(rule.message).toBeTruthy();
    }
  });
});

describe('checkRules', () => {
  it('detects console.log (no-console rule)', () => {
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1 +1 @@',
      '+console.log("hello")',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const consoleViolation = violations.find((v) => v.rule.id === 'no-console');

    expect(consoleViolation).toBeDefined();
    expect(consoleViolation!.match).toContain('console.log');
    expect(consoleViolation!.file).toBe('app.ts');
  });

  it('detects TODO/FIXME comments (no-todo rule)', () => {
    const diff = [
      'diff --git a/util.ts b/util.ts',
      '--- a/util.ts',
      '+++ b/util.ts',
      '@@ -1 +1 @@',
      '+// TODO: fix this later',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const todoViolation = violations.find((v) => v.rule.id === 'no-todo');

    expect(todoViolation).toBeDefined();
    expect(todoViolation!.match).toContain('TODO');
  });

  it('detects FIXME comments (no-todo rule)', () => {
    const diff = [
      'diff --git a/util.ts b/util.ts',
      '--- a/util.ts',
      '+++ b/util.ts',
      '@@ -1 +1 @@',
      '+// FIXME: broken',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const fixmeViolation = violations.find((v) => v.rule.id === 'no-todo');

    expect(fixmeViolation).toBeDefined();
    expect(fixmeViolation!.match).toContain('FIXME');
  });

  it('detects debugger statements (no-debugger rule)', () => {
    const diff = [
      'diff --git a/debug.ts b/debug.ts',
      '--- a/debug.ts',
      '+++ b/debug.ts',
      '@@ -1 +1 @@',
      '+debugger;',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const debuggerViolation = violations.find((v) => v.rule.id === 'no-debugger');

    expect(debuggerViolation).toBeDefined();
    expect(debuggerViolation!.match).toContain('debugger');
  });

  it('detects potential secrets (no-hardcoded-secrets rule)', () => {
    const diff = [
      'diff --git a/config.ts b/config.ts',
      '--- a/config.ts',
      '+++ b/config.ts',
      '@@ -1 +1 @@',
      '+const api_key = "sk-12345678abcdef"',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const secretViolation = violations.find((v) => v.rule.id === 'no-hardcoded-secrets');

    expect(secretViolation).toBeDefined();
    expect(secretViolation!.match).toContain('api_key');
  });

  it('detects let that could be const (prefer-const rule)', () => {
    const diff = [
      'diff --git a/vars.ts b/vars.ts',
      '--- a/vars.ts',
      '+++ b/vars.ts',
      '@@ -1 +1 @@',
      '+let count = 0',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const constViolation = violations.find((v) => v.rule.id === 'prefer-const');

    expect(constViolation).toBeDefined();
    expect(constViolation!.match).toContain('let');
  });

  it('returns empty array for clean code', () => {
    const diff = [
      'diff --git a/clean.ts b/clean.ts',
      '--- a/clean.ts',
      '+++ b/clean.ts',
      '@@ -1 +1 @@',
      '+const greeting = "hello"',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);

    expect(violations).toHaveLength(0);
  });

  it('only checks added lines, not removed or context lines', () => {
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1,3 +1,3 @@',
      ' context line with console.log("ctx")',
      '-removed console.log("old")',
      '+const x = 1',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const consoleViolations = violations.filter((v) => v.rule.id === 'no-console');

    expect(consoleViolations).toHaveLength(0);
  });

  it('does not match +++ header lines as added content', () => {
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1 +1 @@',
      '+const x = 1',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    // +++ b/app.ts should not be treated as an added line
    const headerViolation = violations.find((v) => v.match.includes('b/app.ts'));
    expect(headerViolation).toBeUndefined();
  });

  it('tracks correct file for multi-file diffs', () => {
    const diff = [
      'diff --git a/file1.ts b/file1.ts',
      '--- a/file1.ts',
      '+++ b/file1.ts',
      '@@ -1 +1 @@',
      '+console.log("f1")',
      'diff --git a/file2.ts b/file2.ts',
      '--- a/file2.ts',
      '+++ b/file2.ts',
      '@@ -1 +1 @@',
      '+console.log("f2")',
    ].join('\n');

    const rules = loadRules();
    const violations = checkRules(diff, rules);
    const consoleViolations = violations.filter((v) => v.rule.id === 'no-console');

    expect(consoleViolations).toHaveLength(2);
    expect(consoleViolations[0]!.file).toBe('file1.ts');
    expect(consoleViolations[1]!.file).toBe('file2.ts');
  });
});

describe('built-in rule severity levels', () => {
  it('no-console is warning severity', () => {
    const rules = loadRules();
    const rule = rules.find((r) => r.id === 'no-console');
    expect(rule!.severity).toBe('warning');
  });

  it('no-todo is warning severity', () => {
    const rules = loadRules();
    const rule = rules.find((r) => r.id === 'no-todo');
    expect(rule!.severity).toBe('warning');
  });

  it('no-debugger is error severity', () => {
    const rules = loadRules();
    const rule = rules.find((r) => r.id === 'no-debugger');
    expect(rule!.severity).toBe('error');
  });

  it('no-hardcoded-secrets is error severity', () => {
    const rules = loadRules();
    const rule = rules.find((r) => r.id === 'no-hardcoded-secrets');
    expect(rule!.severity).toBe('error');
  });

  it('prefer-const is warning severity', () => {
    const rules = loadRules();
    const rule = rules.find((r) => r.id === 'prefer-const');
    expect(rule!.severity).toBe('warning');
  });
});
