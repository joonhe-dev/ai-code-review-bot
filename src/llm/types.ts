import type { RuleViolation } from '../rules/index.js';

export interface ReviewComment {
  file: string;
  line: number;
  body: string;
  severity: 'critical' | 'major' | 'minor' | 'suggestion';
}

export interface ReviewResult {
  summary: string;
  comments: ReviewComment[];
  approved: boolean;
}

export interface LLMProvider {
  review(diff: string, rulesViolations: RuleViolation[], context?: string): Promise<ReviewResult>;
}
