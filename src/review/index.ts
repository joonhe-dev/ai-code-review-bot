import type { Config } from '../config/index.js';
import type { ReviewResult } from '../llm/types.js';
import { truncateDiff } from '../utils/diff.js';
import { loadRules, checkRules } from '../rules/index.js';
import { createLLMProvider } from '../llm/index.js';
import { logger } from '../utils/logger.js';

export async function reviewPullRequest(diff: string, config: Config): Promise<ReviewResult> {
  // 1. Truncate diff if too large
  const maxDiffSize = config.review.maxDiffSize;
  const processedDiff = diff.length > maxDiffSize
    ? (() => {
        logger.warn(`Diff size ${diff.length} exceeds max ${maxDiffSize}, truncating`);
        return truncateDiff(diff, maxDiffSize);
      })()
    : diff;

  logger.info(`Processing diff: ${processedDiff.length} characters (original: ${diff.length})`);

  // 2. Run static rule checks
  const rules = loadRules(config.review.rulesPath);
  const violations = checkRules(processedDiff, rules);
  logger.info(`Static analysis found ${violations.length} rule violation(s)`);

  for (const v of violations) {
    logger.debug(`  [${v.rule.severity}] ${v.rule.name}: ${v.match} in ${v.file ?? 'unknown'}:${v.line ?? '?'}`);
  }

  // 3. Send to LLM for deep review
  const provider = createLLMProvider(config);
  const result = await provider.review(processedDiff, violations);

  logger.info(`Review complete: ${result.comments.length} comment(s), approved=${result.approved}`);

  // 4. Augment with static violations that the LLM may not have covered
  const llmFiles = new Set(result.comments.map((c) => c.file));
  const uncoveredViolations = violations.filter(
    (v) => !v.file || !llmFiles.has(v.file),
  );

  if (uncoveredViolations.length > 0) {
    for (const v of uncoveredViolations) {
      result.comments.push({
        file: v.file ?? 'unknown',
        line: v.line ?? 0,
        body: `[${v.rule.name}] ${v.rule.message} (matched: \`${v.match}\`)`,
        severity: v.rule.severity === 'error' ? 'major' : 'minor',
      });
    }
  }

  // If any error-level rule violations exist, override approval to false
  const hasErrorViolations = violations.some((v) => v.rule.severity === 'error');
  if (hasErrorViolations && result.approved) {
    result.approved = false;
  }

  return result;
}
