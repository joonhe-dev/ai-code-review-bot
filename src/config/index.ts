import 'dotenv/config';

export interface Config {
  github: {
    webhookSecret: string;
    token: string;
  };
  llm: {
    provider: 'openai' | 'anthropic' | 'ollama';
    openai: {
      apiKey: string;
      model: string;
    };
    anthropic: {
      apiKey: string;
      model: string;
    };
    ollama: {
      baseUrl: string;
      model: string;
    };
  };
  server: {
    port: number;
    host: string;
  };
  review: {
    maxDiffSize: number;
    rulesPath: string;
  };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function loadConfig(): Config {
  return {
    github: {
      webhookSecret: requireEnv('GITHUB_WEBHOOK_SECRET'),
      token: requireEnv('GITHUB_TOKEN'),
    },
    llm: {
      provider: (process.env['LLM_PROVIDER'] as Config['llm']['provider']) || 'openai',
      openai: {
        apiKey: process.env['OPENAI_API_KEY'] ?? '',
        model: process.env['OPENAI_MODEL'] ?? 'gpt-4o',
      },
      anthropic: {
        apiKey: process.env['ANTHROPIC_API_KEY'] ?? '',
        model: process.env['ANTHROPIC_MODEL'] ?? 'claude-sonnet-4-20250514',
      },
      ollama: {
        baseUrl: process.env['OLLAMA_BASE_URL'] ?? 'http://localhost:11434',
        model: process.env['OLLAMA_MODEL'] ?? 'llama3',
      },
    },
    server: {
      port: parseInt(process.env['PORT'] ?? '3000', 10),
      host: process.env['HOST'] ?? '0.0.0.0',
    },
    review: {
      maxDiffSize: parseInt(process.env['MAX_DIFF_SIZE'] ?? '10000', 10),
      rulesPath: process.env['REVIEW_RULES_PATH'] ?? './review-rules.json',
    },
  };
}
