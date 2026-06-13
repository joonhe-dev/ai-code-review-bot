import { vi, beforeEach, afterEach } from 'vitest';
import { GitHubClient } from '../src/github/client';

describe('GitHubClient', () => {
  let client: GitHubClient;
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    client = new GitHubClient('ghp_test_token');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('getPullRequestDiff', () => {
    it('fetches diff correctly', async () => {
      const diffContent = 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1 +1 @@\n-old\n+new';
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve(diffContent),
      });

      const result = await client.getPullRequestDiff('owner', 'repo', 42);

      expect(result).toBe(diffContent);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/owner/repo/pulls/42',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer ghp_test_token',
            Accept: 'application/vnd.github.v3.diff',
          }),
        }),
      );
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
      });

      await expect(client.getPullRequestDiff('owner', 'repo', 42))
        .rejects.toThrow('GitHub API error fetching diff: 404 Not Found');
    });
  });

  describe('postReviewComment', () => {
    it('posts with correct body', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
      });

      const comment = {
        file: 'src/app.ts',
        line: 10,
        body: 'Consider refactoring this',
        severity: 'major' as const,
      };

      await client.postReviewComment('owner', 'repo', 42, comment);

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/owner/repo/pulls/42/comments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer ghp_test_token',
            'Content-Type': 'application/json',
          }),
        }),
      );

      const callArgs = mockFetch.mock.calls[0]![1] as RequestInit;
      const body = JSON.parse(callArgs.body as string);
      expect(body).toEqual({
        path: 'src/app.ts',
        line: 10,
        side: 'RIGHT',
        body: '**[MAJOR]** Consider refactoring this',
      });
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 422,
        text: () => Promise.resolve('Validation failed'),
      });

      const comment = {
        file: 'src/app.ts',
        line: 10,
        body: 'test',
        severity: 'minor' as const,
      };

      await expect(client.postReviewComment('owner', 'repo', 42, comment))
        .rejects.toThrow('GitHub API error posting comment: 422');
    });
  });

  describe('createReview', () => {
    it('creates review with comments', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
      });

      const comments = [
        { path: 'src/a.ts', line: 5, body: 'Issue A' },
        { path: 'src/b.ts', line: 10, body: 'Issue B' },
      ];

      await client.createReview('owner', 'repo', 42, 'Review summary', 'REQUEST_CHANGES', comments);

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.github.com/repos/owner/repo/pulls/42/reviews',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer ghp_test_token',
            'Content-Type': 'application/json',
          }),
        }),
      );

      const callArgs = mockFetch.mock.calls[0]![1] as RequestInit;
      const body = JSON.parse(callArgs.body as string);
      expect(body).toEqual({
        body: 'Review summary',
        event: 'REQUEST_CHANGES',
        comments: [
          { path: 'src/a.ts', line: 5, side: 'RIGHT', body: 'Issue A' },
          { path: 'src/b.ts', line: 10, side: 'RIGHT', body: 'Issue B' },
        ],
      });
    });

    it('creates review with approval event', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
      });

      await client.createReview('owner', 'repo', 42, 'LGTM', 'APPROVE', []);

      const callArgs = mockFetch.mock.calls[0]![1] as RequestInit;
      const body = JSON.parse(callArgs.body as string);
      expect(body.event).toBe('APPROVE');
      expect(body.comments).toEqual([]);
    });

    it('throws on non-ok response', async () => {
      mockFetch.mockResolvedValue({
        ok: false,
        status: 500,
        text: () => Promise.resolve('Internal server error'),
      });

      await expect(client.createReview('owner', 'repo', 42, 'Review', 'COMMENT', []))
        .rejects.toThrow('GitHub API error creating review: 500');
    });
  });

  describe('request headers', () => {
    it('includes GitHub API version header', async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        text: () => Promise.resolve('diff content'),
      });

      await client.getPullRequestDiff('owner', 'repo', 1);

      const callArgs = mockFetch.mock.calls[0]![1] as RequestInit;
      const headers = callArgs.headers as Record<string, string>;
      expect(headers['X-GitHub-Api-Version']).toBe('2022-11-28');
    });
  });
});
