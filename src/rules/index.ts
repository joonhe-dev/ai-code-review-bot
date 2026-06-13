export type Severity = 'error' | 'warning' | 'info';

export interface Rule {
  id: string;
  name: string;
  description: string;
  severity: Severity;
  pattern: RegExp;
  message: string;
}

export interface RuleViolation {
  rule: Rule;
  file?: string;
  line?: number;
  match: string;
}

const BUILTIN_RULES: Rule[] = [
  {
    id: 'no-console',
    name: 'No Console',
    description: 'Warns about console.log statements left in code',
    severity: 'warning',
    pattern: /console\.(log|warn|error|info|debug)\s*\(/g,
    message: 'Avoid leaving console statements in production code',
  },
  {
    id: 'no-todo',
    name: 'No TODO Comments',
    description: 'Warns about TODO/FIXME/HACK comments that should be addressed',
    severity: 'warning',
    pattern: /(?:\/\/|#)\s*(TODO|FIXME|HACK)\b/gi,
    message: 'Resolve TODO/FIXME/HACK comments before merging',
  },
  {
    id: 'no-debugger',
    name: 'No Debugger',
    description: 'Error on debugger statements left in code',
    severity: 'error',
    pattern: /\bdebugger\s*;?\s*$/gm,
    message: 'Remove debugger statements before merging',
  },
  {
    id: 'no-hardcoded-secrets',
    name: 'No Hardcoded Secrets',
    description: 'Error on potential API keys, passwords, or tokens in source code',
    severity: 'error',
    pattern: /(?:password|passwd|api_?key|secret|token|auth_token)\s*[:=]\s*['"][^'"]{8,}['"]/gi,
    message: 'Potential hardcoded secret detected — use environment variables instead',
  },
  {
    id: 'prefer-const',
    name: 'Prefer Const',
    description: 'Warning when let could be const (variable is never reassigned)',
    severity: 'warning',
    pattern: /\blet\s+(\w+)\s*=/g,
    message: 'Consider using const instead of let if the variable is not reassigned',
  },
];

import { readFileSync, existsSync } from 'node:fs';

export function loadRules(rulesPath?: string): Rule[] {
  const rules = [...BUILTIN_RULES];

  if (rulesPath && existsSync(rulesPath)) {
    try {
      const raw = readFileSync(rulesPath, 'utf-8');
      const customRules = JSON.parse(raw) as Array<Omit<Rule, 'pattern'> & { pattern: string }>;
      for (const rule of customRules) {
        const parts = rule.pattern.match(/^\/(.+)\/([gimsuy]*)$/);
        const regex = parts
          ? new RegExp(parts[1]!, parts[2] ?? '')
          : new RegExp(rule.pattern);
        rules.push({
          ...rule,
          pattern: regex,
        });
      }
    } catch (err) {
      console.error(`Failed to load custom rules from ${rulesPath}:`, err);
    }
  }

  return rules;
}

export function checkRules(diff: string, rules: Rule[]): RuleViolation[] {
  const violations: RuleViolation[] = [];
  const lines = diff.split('\n');

  let currentFile: string | undefined;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;

    // Track current file from diff headers
    const fileMatch = /^diff --git a\/.+ b\/(.+)$/.exec(line);
    if (fileMatch) {
      currentFile = fileMatch[1];
      continue;
    }

    // Only check added lines (starting with +, but not +++ header lines)
    if (!line.startsWith('+') || line.startsWith('+++')) {
      continue;
    }

    const content = line.slice(1); // Remove leading +

    for (const rule of rules) {
      // Reset lastIndex for stateful regexps with global flag
      rule.pattern.lastIndex = 0;
      const match = rule.pattern.exec(content);
      if (match) {
        violations.push({
          rule,
          file: currentFile,
          line: i + 1,
          match: match[0],
        });
      }
    }
  }

  return violations;
}
