import { vi } from 'vitest';
import { createWebhookRouter } from '../src/webhook/index';
import type { Config } from '../src/config/index';
import { createHmac } from 'node:crypto';

// Mock dependencies
vi.mock('../src/review/index', () => ({
  reviewPullRequest: vi.fn().mockResolvedValue({
    summary: 'Looks good',
    comments: [],
    approved: true,
  }),
}));

vi.mock('../src/github/client', () => ({
  GitHubClient: vi.fn().mockImplementation(() => ({
    getPullRequestDiff: vi.fn().mockResolvedValue('mock diff'),
    createReview: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeConfig(): Config {
  return {
    github: { webhookSecret: 'test-secret', token: 'ghp_test' },
    llm: {
      provider: 'openai',
      openai: { apiKey: 'sk-test', model: 'gpt-4o' },
      anthropic: { apiKey: '', model: 'claude-sonnet-4-20250514' },
      ollama: { baseUrl: 'http://localhost:11434', model: 'llama3' },
    },
    server: { port: 3000, host: '0.0.0.0' },
    review: { maxDiffSize: 10000, rulesPath: './review-rules.json' },
  };
}

function signPayload(payload: string, secret: string): string {
  return 'sha256=' + createHmac('sha256', secret).update(payload).digest('hex');
}

function makePREvent(action: string, overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    action,
    number: 42,
    pull_request: { html_url: 'https://github.com/owner/repo/pull/42' },
    repository: {
      owner: { login: 'owner' },
      name: 'repo',
    },
    ...overrides,
  });
}

describe('webhook handler', () => {
  const config = makeConfig();
  const app = createWebhookRouter(config);

  it('POST /webhook rejects requests without signature', async () => {
    const payload = makePREvent('opened');
    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
      },
      body: payload,
    });

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('Invalid signature');
  });

  it('POST /webhook rejects invalid signature', async () => {
    const payload = makePREvent('opened');
    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-hub-signature-256': 'sha256=invalidsignature',
      },
      body: payload,
    });

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('Invalid signature');
  });

  it('POST /webhook processes valid pull_request opened event', async () => {
    const payload = makePREvent('opened');
    const signature = signPayload(payload, config.github.webhookSecret);

    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-hub-signature-256': signature,
      },
      body: payload,
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Review completed');
  });

  it('POST /webhook processes valid pull_request synchronize event', async () => {
    const payload = makePREvent('synchronize');
    const signature = signPayload(payload, config.github.webhookSecret);

    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-hub-signature-256': signature,
      },
      body: payload,
    });

    expect(res.status).toBe(200);
  });

  it('POST /webhook ignores non-pull_request events', async () => {
    const payload = JSON.stringify({ action: 'completed' });
    const signature = signPayload(payload, config.github.webhookSecret);

    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'workflow_run',
        'x-hub-signature-256': signature,
      },
      body: payload,
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Event ignored');
  });

  it('POST /webhook ignores non-relevant pull_request actions', async () => {
    const payload = makePREvent('closed');
    const signature = signPayload(payload, config.github.webhookSecret);

    const res = await app.request('/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-github-event': 'pull_request',
        'x-hub-signature-256': signature,
      },
      body: payload,
    });

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toBe('Action ignored');
  });

  it('GET /health returns 200', async () => {
    const res = await app.request('/health');

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe('ok');
    expect(json.timestamp).toBeTruthy();
  });
});
