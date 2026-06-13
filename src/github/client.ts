import type { ReviewComment } from '../llm/types.js';
import { logger } from '../utils/logger.js';

const GITHUB_API_BASE = 'https://api.github.com';

interface GitHubReviewComment {
  path: string;
  line: number;
  body: string;
  side?: 'LEFT' | 'RIGHT';
}

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github.v3+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

export class GitHubClient {
  private token: string;

  constructor(token: string) {
    this.token = token;
  }

  async getPullRequestDiff(owner: string, repo: string, prNumber: number): Promise<string> {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}`;
    logger.info(`GitHub: fetching diff for ${owner}/${repo}#${prNumber}`);

    const response = await fetch(url, {
      headers: {
        ...githubHeaders(this.token),
        Accept: 'application/vnd.github.v3.diff',
      },
    });

    if (!response.ok) {
      throw new Error(`GitHub API error fetching diff: ${response.status} ${response.statusText}`);
    }

    return response.text();
  }

  async postReviewComment(
    owner: string,
    repo: string,
    prNumber: number,
    comment: ReviewComment,
  ): Promise<void> {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}/comments`;
    logger.info(`GitHub: posting review comment on ${comment.file}:${comment.line}`);

    const body: GitHubReviewComment = {
      path: comment.file,
      line: comment.line,
      side: 'RIGHT',
      body: `**[${comment.severity.toUpperCase()}]** ${comment.body}`,
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        ...githubHeaders(this.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error(`GitHub: failed to post comment: ${response.status} ${errorText}`);
      throw new Error(`GitHub API error posting comment: ${response.status}`);
    }
  }

  async createReview(
    owner: string,
    repo: string,
    prNumber: number,
    body: string,
    event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT',
    comments: Array<{ path: string; line: number; body: string }>,
  ): Promise<void> {
    const url = `${GITHUB_API_BASE}/repos/${owner}/${repo}/pulls/${prNumber}/reviews`;
    logger.info(`GitHub: creating review on ${owner}/${repo}#${prNumber} (event=${event}, comments=${comments.length})`);

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        ...githubHeaders(this.token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        body,
        event,
        comments: comments.map((c) => ({
          path: c.path,
          line: c.line,
          side: 'RIGHT' as const,
          body: c.body,
        })),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      logger.error(`GitHub: failed to create review: ${response.status} ${errorText}`);
      throw new Error(`GitHub API error creating review: ${response.status}`);
    }
  }
}
