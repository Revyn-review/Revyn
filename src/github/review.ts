import type { Octokit } from "octokit";
import type { FileReviewResult } from "../ai/groq.js";

interface PostReviewParams {
  octokit: Octokit;
  owner: string;
  repo: string;
  pullNumber: number;
  commitId: string; // head SHA, required by createReview to anchor line comments
  reviews: Array<{ filename: string; result: FileReviewResult }>;
}

export async function postReviewToGitHub(params: PostReviewParams) {
  const { octokit, owner, repo, pullNumber, commitId, reviews } = params;

  const comments = reviews.flatMap(({ filename, result }) =>
    result.issues.map((issue) => ({
      path: filename,
      line: issue.line,
      side: "RIGHT" as const,
      body: `**${issue.severity.toUpperCase()}**: ${issue.comment}`,
    })),
  );

  await octokit.rest.pulls.createReview({
    owner,
    repo,
    pull_number: pullNumber,
    commit_id: commitId,
    event: "COMMENT",
    body: buildSummaryBody(reviews),
    comments: comments.length > 0 ? comments : undefined,
  });
}

function buildSummaryBody(reviews: Array<{ filename: string; result: FileReviewResult }>): string {
  const header = "## 🤖 Revyn AI Review\n";
  const fileSummaries = reviews
    .map(({ filename, result }) => `**\`${filename}\`**: ${result.summary}`)
    .join("\n\n");

  const totalIssues = reviews.reduce((sum, r) => sum + r.result.issues.length, 0);
  const issueLine =
    totalIssues > 0
      ? `\n\n Found **${totalIssues}** item(s) to review. See inline comments below.`
      : "\n\n No issues found. Looks good!";

  return `${header}\n${fileSummaries}${issueLine}`;
}