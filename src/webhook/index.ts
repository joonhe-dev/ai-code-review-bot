import { Hono } from 'hono';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Config } from '../config/index.js';
import { reviewPullRequest } from '../review/index.js';
import { GitHubClient } from '../github/client.js';
import { logger } from '../utils/logger.js';

function verifySignature(payload: string, signature: string, secret: string): boolean {
  const expected = createHmac('sha256', secret).update(payload).digest('hex');
  const provided = signature.replace('sha256=', '');
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

interface PullRequestPayload {
  action: string;
  number: number;
  pull_request: {
    html_url: string;
  };
  repository: {
    owner: {
      login: string;
    };
    name: string;
  };
}

function isRelevantAction(action: string): boolean {
  return action === 'opened' || action === 'synchronize';
}

export function createWebhookRouter(config: Config): Hono {
  const router = new Hono();

  router.post('/webhook', async (c) => {
    const signature = c.req.header('x-hub-signature-256') ?? '';
    const body = await c.req.text();

    // Verify webhook signature
    if (!verifySignature(body, signature, config.github.webhookSecret)) {
      logger.warn('Webhook signature verification failed');
      return c.json({ error: 'Invalid signature' }, 403);
    }

    const event = c.req.header('x-github-event');
    if (event !== 'pull_request') {
      logger.debug(`Ignoring event: ${event}`);
      return c.json({ message: 'Event ignored' }, 200);
    }

    const payload = JSON.parse(body) as PullRequestPayload;

    if (!isRelevantAction(payload.action)) {
      logger.debug(`Ignoring pull_request action: ${payload.action}`);
      return c.json({ message: 'Action ignored' }, 200);
    }

    const owner = payload.repository.owner.login;
    const repo = payload.repository.name;
    const prNumber = payload.number;

    logger.info(`Processing PR ${owner}/${repo}#${prNumber} (action=${payload.action})`);

    try {
      // Get PR diff
      const github = new GitHubClient(config.github.token);
      const diff = await github.getPullRequestDiff(owner, repo, prNumber);

      // Run review pipeline
      const result = await reviewPullRequest(diff, config);

      // Post results back to GitHub
      const reviewEvent = result.approved ? 'APPROVE' : 'REQUEST_CHANGES';
      const reviewComments = result.comments.map((c) => ({
        path: c.file,
        line: c.line,
        body: `**[${c.severity.toUpperCase()}]** ${c.body}`,
      }));

      await github.createReview(
        owner,
        repo,
        prNumber,
        result.summary,
        reviewEvent,
        reviewComments,
      );

      logger.info(`Review posted on ${owner}/${repo}#${prNumber}: ${reviewEvent}`);
      return c.json({ message: 'Review completed', result }, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`Review failed for ${owner}/${repo}#${prNumber}: ${message}`);
      return c.json({ error: 'Review failed', message }, 500);
    }
  });

  router.get('/health', (c) => {
    return c.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  return router;
}
