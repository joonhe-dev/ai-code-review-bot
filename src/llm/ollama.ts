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

Set "approved" to false if there are any critical or major issues, true otherwise.

IMPORTANT: Respond ONLY with the JSON object, no markdown fences or extra text.`;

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

interface OllamaChatResponse {
  message?: { content?: string };
}

export class OllamaProvider implements LLMProvider {
  private baseUrl: string;
  private model: string;

  constructor(baseUrl: string, model: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.model = model;
  }

  async review(diff: string, rulesViolations: RuleViolation[], context?: string): Promise<ReviewResult> {
    const userPrompt = buildUserPrompt(diff, rulesViolations, context);

    logger.info(`Ollama: sending review request (model=${this.model}, baseUrl=${this.baseUrl})`);

    const response = await fetch(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        stream: false,
        options: { temperature: 0.2 },
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as OllamaChatResponse;
    const content = data.message?.content?.trim();
    if (!content) {
      throw new Error('Ollama returned an empty response');
    }

    logger.debug('Ollama raw response:', content);

    // Strip markdown fences if present
    const jsonStr = content.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');

    try {
      const parsed = JSON.parse(jsonStr) as ReviewResult;
      return {
        summary: parsed.summary ?? 'No summary provided',
        comments: Array.isArray(parsed.comments) ? parsed.comments.map(normalizeComment) : [],
        approved: parsed.approved ?? true,
      };
    } catch {
      logger.error('Failed to parse Ollama response as JSON');
      return {
        summary: 'Failed to parse LLM review response',
        comments: [],
        approved: false,
      };
    }
  }
}
