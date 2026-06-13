import OpenAI from 'openai';
import type { LLMProvider, ReviewComment, ReviewResult } from './types.js';
import type { RuleViolation } from '../rules/index.js';
import { logger } from '../utils/logger.js';

const SYSTEM_PROMPT = `You are an expert code reviewer. Analyze the provided git diff and rule violations, then produce a structured review.

Focus on:
- Bugs and logic errors
- Security vulnerabilities
- Performance issues
- Best practice violations
- Code readability and maintainability

Consider the static rule violations already detected — expand on them if needed, but don't simply repeat them.

You MUST respond with valid JSON matching this schema:
{
  "summary": "Brief overall assessment of the changes",
  "comments": [
    {
      "file": "path/to/file.ts",
      "line": 42,
      "body": "Detailed explanation of the issue and suggestion",
      "severity": "critical" | "major" | "minor" | "suggestion"
    }
  ],
  "approved": true | false
}

Severity guidelines:
- critical: Security vulnerabilities, data loss risks, crashes
- major: Bugs, significant performance issues, bad patterns
- minor: Style issues, minor improvements, non-idiomatic code
- suggestion: Optional improvements, alternative approaches

Set "approved" to false if there are any critical or major issues, true otherwise.`;

function buildUserPrompt(diff: string, violations: RuleViolation[], context?: string): string {
  let prompt = `## Diff to review:\n\`\`\`diff\n${diff}\n\`\`\`\n`;

  if (violations.length > 0) {
    prompt += `\n## Static analysis violations already detected:\n`;
    for (const v of violations) {
      prompt += `- [${v.rule.severity.toUpperCase()}] ${v.rule.name}: ${v.rule.message}${v.file ? ` (${v.file}${v.line ? `:${v.line}` : ''})` : ''} — matched: \`${v.match}\`\n`;
    }
  }

  if (context) {
    prompt += `\n## Additional context:\n${context}\n`;
  }

  return prompt;
}

export class OpenAIProvider implements LLMProvider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string) {
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async review(diff: string, rulesViolations: RuleViolation[], context?: string): Promise<ReviewResult> {
    const userPrompt = buildUserPrompt(diff, rulesViolations, context);

    logger.info(`OpenAI: sending review request (model=${this.model})`);

    const response = await this.client.chat.completions.create({
      model: this.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.2,
    });

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new Error('OpenAI returned an empty response');
    }

    logger.debug('OpenAI raw response:', content);

    try {
      const parsed = JSON.parse(content) as ReviewResult;
      return {
        summary: parsed.summary ?? 'No summary provided',
        comments: Array.isArray(parsed.comments) ? parsed.comments.map(normalizeComment) : [],
        approved: parsed.approved ?? true,
      };
    } catch {
      logger.error('Failed to parse OpenAI response as JSON');
      return {
        summary: 'Failed to parse LLM review response',
        comments: [],
        approved: false,
      };
    }
  }
}

function normalizeComment(c: unknown): ReviewComment {
  const obj = c as Record<string, unknown>;
  return {
    file: String(obj['file'] ?? ''),
    line: typeof obj['line'] === 'number' ? obj['line'] : 0,
    body: String(obj['body'] ?? ''),
    severity: ['critical', 'major', 'minor', 'suggestion'].includes(obj['severity'] as string)
      ? (obj['severity'] as ReviewComment['severity'])
      : 'minor',
  };
}
