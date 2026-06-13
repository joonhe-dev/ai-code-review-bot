import { vi } from 'vitest';
import { reviewPullRequest } from '../src/review/index';
import type { Config } from '../src/config/index';
import type { ReviewResult } from '../src/llm/types';

// Mock the LLM provider module
vi.mock('../src/llm/index', () => ({
  createLLMProvider: vi.fn(),
}));

// Mock the logger
vi.mock('../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import { createLLMProvider } from '../src/llm/index';

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    github: { webhookSecret: 'secret', token: 'ghp_test' },
    llm: {
      provider: 'openai',
      openai: { apiKey: 'sk-test', model: 'gpt-4o' },
      anthropic: { apiKey: '', model: 'claude-sonnet-4-20250514' },
      ollama: { baseUrl: 'http://localhost:11434', model: 'llama3' },
    },
    server: { port: 3000, host: '0.0.0.0' },
    review: { maxDiffSize: 10000, rulesPath: './review-rules.json' },
    ...overrides,
  };
}

const mockLLMResult: ReviewResult = {
  summary: 'Code looks generally good with minor issues.',
  comments: [
    { file: 'src/app.ts', line: 5, body: 'Consider extracting this logic', severity: 'suggestion' },
  ],
  approved: true,
};

describe('reviewPullRequest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('runs rule checks on diff', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({ ...mockLLMResult }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1 +1 @@',
      '+console.log("debug")',
    ].join('\n');

    const config = makeConfig();
    const result = await reviewPullRequest(diff, config);

    // LLM provider should be called
    expect(mockProvider.review).toHaveBeenCalled();
    // Rule violations should be merged in
    const consoleComment = result.comments.find((c) => c.body.includes('No Console'));
    expect(consoleComment).toBeDefined();
  });

  it('truncates large diffs', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({ ...mockLLMResult }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    const largeDiff = [
      'diff --git a/big.ts b/big.ts',
      '--- a/big.ts',
      '+++ b/big.ts',
      '@@ -1 +1 @@',
      ...Array(500).fill('+padding line with enough content to exceed limit'),
    ].join('\n');

    const config = makeConfig({ review: { maxDiffSize: 500, rulesPath: './review-rules.json' } });
    await reviewPullRequest(largeDiff, config);

    // The diff passed to the LLM provider should be truncated
    const calledDiff = mockProvider.review.mock.calls[0]![0] as string;
    expect(calledDiff.length).toBeLessThanOrEqual(1000); // truncated significantly
  });

  it('calls LLM provider with correct args', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({ ...mockLLMResult }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    const diff = 'simple diff content';
    const config = makeConfig();

    await reviewPullRequest(diff, config);

    expect(createLLMProvider).toHaveBeenCalledWith(config);
    expect(mockProvider.review).toHaveBeenCalledTimes(1);
    expect(mockProvider.review).toHaveBeenCalledWith(diff, expect.any(Array));
  });

  it('merges rule violations with LLM results', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({
        summary: 'LGTM',
        comments: [
          { file: 'src/app.ts', line: 5, body: 'Minor suggestion', severity: 'suggestion' },
        ],
        approved: true,
      }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    // Diff with console.log in a different file than LLM comment
    const diff = [
      'diff --git a/other.ts b/other.ts',
      '--- a/other.ts',
      '+++ b/other.ts',
      '@@ -1 +1 @@',
      '+console.log("here")',
    ].join('\n');

    const config = makeConfig();
    const result = await reviewPullRequest(diff, config);

    // Should have LLM comment + uncovered rule violation
    expect(result.comments.length).toBeGreaterThanOrEqual(2);
    const ruleComment = result.comments.find((c) => c.body.includes('No Console'));
    expect(ruleComment).toBeDefined();
    expect(ruleComment!.file).toBe('other.ts');
  });

  it('returns structured ReviewResult', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({ ...mockLLMResult }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    const config = makeConfig();
    const result = await reviewPullRequest('clean diff', config);

    expect(result).toHaveProperty('summary');
    expect(result).toHaveProperty('comments');
    expect(result).toHaveProperty('approved');
    expect(typeof result.summary).toBe('string');
    expect(Array.isArray(result.comments)).toBe(true);
    expect(typeof result.approved).toBe('boolean');
  });

  it('overrides approved to false when error-level violations exist', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({
        summary: 'Looks good',
        comments: [],
        approved: true,
      }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    // Diff with debugger (error severity)
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1 +1 @@',
      '+debugger;',
    ].join('\n');

    const config = makeConfig();
    const result = await reviewPullRequest(diff, config);

    expect(result.approved).toBe(false);
  });

  it('keeps approved true when only warning-level violations exist', async () => {
    const mockProvider = {
      review: vi.fn().mockResolvedValue({
        summary: 'Looks good',
        comments: [],
        approved: true,
      }),
    };
    vi.mocked(createLLMProvider).mockReturnValue(mockProvider);

    // Diff with console.log (warning severity)
    const diff = [
      'diff --git a/app.ts b/app.ts',
      '--- a/app.ts',
      '+++ b/app.ts',
      '@@ -1 +1 @@',
      '+console.log("debug")',
    ].join('\n');

    const config = makeConfig();
    const result = await reviewPullRequest(diff, config);

    expect(result.approved).toBe(true);
  });
});
