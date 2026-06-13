import type { Config } from '../config/index.js';
import type { LLMProvider } from './types.js';
import { OpenAIProvider } from './openai.js';
import { AnthropicProvider } from './anthropic.js';
import { OllamaProvider } from './ollama.js';
import { logger } from '../utils/logger.js';

export function createLLMProvider(config: Config): LLMProvider {
  const { provider } = config.llm;

  switch (provider) {
    case 'openai': {
      if (!config.llm.openai.apiKey) {
        throw new Error('OPENAI_API_KEY is required when LLM_PROVIDER is openai');
      }
      logger.info(`Creating OpenAI provider (model=${config.llm.openai.model})`);
      return new OpenAIProvider(config.llm.openai.apiKey, config.llm.openai.model);
    }
    case 'anthropic': {
      if (!config.llm.anthropic.apiKey) {
        throw new Error('ANTHROPIC_API_KEY is required when LLM_PROVIDER is anthropic');
      }
      logger.info(`Creating Anthropic provider (model=${config.llm.anthropic.model})`);
      return new AnthropicProvider(config.llm.anthropic.apiKey, config.llm.anthropic.model);
    }
    case 'ollama': {
      logger.info(`Creating Ollama provider (model=${config.llm.ollama.model}, baseUrl=${config.llm.ollama.baseUrl})`);
      return new OllamaProvider(config.llm.ollama.baseUrl, config.llm.ollama.model);
    }
    default:
      throw new Error(`Unknown LLM provider: ${provider}`);
  }
}

export type { LLMProvider, ReviewComment, ReviewResult } from './types.js';
