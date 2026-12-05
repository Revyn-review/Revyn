import { Worker } from "bullmq";
import { redisConnection } from "./connection.js";
import { getInstallationOctokit } from "../github/client.js";
import { reviewFileDiff, type FileReviewResult } from "../ai/groq.js";
import { postReviewToGitHub } from "../github/review.js";
import { shouldReviewFile } from "../utils/fileFilters.js";
import { prisma } from "../db/client.js";
import type { ReviewJobData } from "./reviewQueue.js";

type Octo = Awaited<ReturnType<typeof getInstallationOctokit>>;

async function getPrState(
  octokit: Octo,
  owner: string,
  repo: string,
  pullNumber: number,
  headSha: string,
) {
  const { data: pr } = await octokit.rest.pulls.get({
    owner,
    repo,
    pull_number: pullNumber,
  });
  return {
    stale: pr.state !== "open" || pr.head.sha !== headSha,
    title: pr.title,
  };
}

const worker = new Worker<ReviewJobData>(
  "pr-review",
  async (job) => {
    const { installationId, owner, repo, pullNumber, headSha } = job.data;
    const octokit = await getInstallationOctokit(installationId);

    const start = await getPrState(octokit, owner, repo, pullNumber, headSha);
    if (start.stale) return { skipped: "superseded" };

    // paginate: the default page size is 30 files
    const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
    });

    const reviews: Array<{ filename: string; result: FileReviewResult }> = [];
    let failed = 0;

    for (const file of files) {
      if (!shouldReviewFile(file.filename, file.patch)) continue;
      try {
        const result = await reviewFileDiff({
          filename: file.filename,
          patch: file.patch!,
        });
        reviews.push({ filename: file.filename, result });
      } catch (err) {
        failed++;
        console.error(
          `[review] ${owner}/${repo}#${pullNumber} ${file.filename} failed`,
          err,
        );
      }
    }

    if (reviews.length === 0) {
      // Throwing is what triggers the retry and backoff. Before, this "completed" silently.
      if (failed > 0) throw new Error(`All ${failed} file reviews failed`);
      return { reviewedFiles: 0 };
    }

    // A newer commit may have landed while the model was working
    const end = await getPrState(octokit, owner, repo, pullNumber, headSha);
    if (end.stale) return { skipped: "superseded" };

    await postReviewToGitHub({
      octokit,
      owner,
      repo,
      pullNumber,
      commitId: headSha,
      reviews,
    });

    // After this point nothing may throw, or a retry would post the review twice.
    // Step 2 (ReviewRun) makes posting properly idempotent.
    try {
      const record = await prisma.installation.findUnique({
        where: { installationId },
      });
      if (record) {
        await prisma.review.create({
          data: {
            installationId: record.id,
            repoFullName: `${owner}/${repo}`,
            prNumber: pullNumber,
            prTitle: end.title,
            headSha,
            summary: reviews
              .map((r) => `${r.filename}: ${r.result.summary}`)
              .join(" | "),
            issuesFound: reviews.reduce(
              (n, r) => n + r.result.issues.length,
              0,
            ),
            details: reviews.map((r) => ({
              filename: r.filename,
              summary: r.result.summary,
              issues: r.result.issues,
            })),
          },
        });
      }
    } catch (err) {
      console.error("[review] posted to GitHub but DB write failed", err);
    }

    return { reviewedFiles: reviews.length, failedFiles: failed };
  },
  { connection: redisConnection },
);

worker.on("completed", (job) =>
  console.log(`Job ${job.id} completed:`, job.returnvalue),
);
worker.on("failed", (job, err) =>
  console.error(
    `Job ${job?.id} failed (attempt ${job?.attemptsMade}/${job?.opts.attempts}):`,
    err.message,
  ),
);

console.log("Review worker started, waiting for jobs...");
