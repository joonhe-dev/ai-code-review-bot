import { loadConfig } from '../src/config/index';

describe('loadConfig', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns correct defaults when only required env vars are set', () => {
    process.env.GITHUB_TOKEN = 'ghp_test123';
    process.env.GITHUB_WEBHOOK_SECRET = 'secret123';
    // Clear optional env vars
    delete process.env.LLM_PROVIDER;
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_MODEL;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_MODEL;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_MODEL;
    delete process.env.PORT;
    delete process.env.HOST;
    delete process.env.MAX_DIFF_SIZE;
    delete process.env.REVIEW_RULES_PATH;

    const config = loadConfig();

    expect(config.github).toEqual({
      webhookSecret: 'secret123',
      token: 'ghp_test123',
    });
    expect(config.llm.provider).toBe('openai');
    expect(config.llm.openai).toEqual({ apiKey: '', model: 'gpt-4o' });
    expect(config.llm.anthropic).toEqual({ apiKey: '', model: 'claude-sonnet-4-20250514' });
    expect(config.llm.ollama).toEqual({ baseUrl: 'http://localhost:11434', model: 'llama3' });
    expect(config.server).toEqual({ port: 3000, host: '0.0.0.0' });
    expect(config.review).toEqual({ maxDiffSize: 10000, rulesPath: './review-rules.json' });
  });

  it('overrides defaults with env vars', () => {
    process.env.GITHUB_TOKEN = 'ghp_override';
    process.env.GITHUB_WEBHOOK_SECRET = 'webhook_override';
    process.env.LLM_PROVIDER = 'anthropic';
    process.env.OPENAI_API_KEY = 'sk-override';
    process.env.OPENAI_MODEL = 'gpt-4o-mini';
    process.env.ANTHROPIC_API_KEY = 'ant-override';
    process.env.ANTHROPIC_MODEL = 'claude-3-haiku-20240307';
    process.env.OLLAMA_BASE_URL = 'http://custom:11434';
    process.env.OLLAMA_MODEL = 'codellama';
    process.env.PORT = '8080';
    process.env.HOST = '127.0.0.1';
    process.env.MAX_DIFF_SIZE = '5000';
    process.env.REVIEW_RULES_PATH = './custom-rules.json';

    const config = loadConfig();

    expect(config.github.token).toBe('ghp_override');
    expect(config.github.webhookSecret).toBe('webhook_override');
    expect(config.llm.provider).toBe('anthropic');
    expect(config.llm.openai.apiKey).toBe('sk-override');
    expect(config.llm.openai.model).toBe('gpt-4o-mini');
    expect(config.llm.anthropic.apiKey).toBe('ant-override');
    expect(config.llm.anthropic.model).toBe('claude-3-haiku-20240307');
    expect(config.llm.ollama.baseUrl).toBe('http://custom:11434');
    expect(config.llm.ollama.model).toBe('codellama');
    expect(config.server.port).toBe(8080);
    expect(config.server.host).toBe('127.0.0.1');
    expect(config.review.maxDiffSize).toBe(5000);
    expect(config.review.rulesPath).toBe('./custom-rules.json');
  });

  it('throws when GITHUB_TOKEN is missing', () => {
    delete process.env.GITHUB_TOKEN;
    process.env.GITHUB_WEBHOOK_SECRET = 'secret123';

    expect(() => loadConfig()).toThrow('Missing required environment variable: GITHUB_TOKEN');
  });

  it('throws when GITHUB_WEBHOOK_SECRET is missing', () => {
    process.env.GITHUB_TOKEN = 'ghp_test';
    delete process.env.GITHUB_WEBHOOK_SECRET;

    expect(() => loadConfig()).toThrow('Missing required environment variable: GITHUB_WEBHOOK_SECRET');
  });

  it('throws when both required env vars are missing', () => {
    delete process.env.GITHUB_TOKEN;
    delete process.env.GITHUB_WEBHOOK_SECRET;

    expect(() => loadConfig()).toThrow();
  });
});
