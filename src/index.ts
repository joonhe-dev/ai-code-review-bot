import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { loadConfig } from './config/index.js';
import { createLLMProvider } from './llm/index.js';
import { createWebhookRouter } from './webhook/index.js';
import { logger } from './utils/logger.js';

function start(): void {
  const config = loadConfig();

  // Validate LLM provider early
  createLLMProvider(config);

  const app = new Hono();
  app.route('/', createWebhookRouter(config));

  const { port, host } = config.server;

  logger.info('='.repeat(50));
  logger.info('AI Code Review Bot starting');
  logger.info(`  Server:   http://${host}:${port}`);
  logger.info(`  LLM:      ${config.llm.provider}`);
  logger.info(`  Rules:    ${config.review.rulesPath}`);
  logger.info(`  Max diff: ${config.review.maxDiffSize} chars`);
  logger.info('='.repeat(50));

  serve({ fetch: app.fetch, port, hostname: host }, () => {
    logger.info(`Server listening on http://${host}:${port}`);
  });
}

start();
