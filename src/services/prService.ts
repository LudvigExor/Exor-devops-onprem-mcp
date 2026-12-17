import { assertCommentPostingAllowed } from "../config/index.js";
import { adoRequest } from "../client/adoClient.js";
import {
  AI_COMMENT_PREFIX,
  commentStartsWithAiGeneratedPrefix,
  DEFAULT_PR_REVIEW_TITLE,
  formatAiGeneratedPullRequestComment,
} from "../formatters/comment.js";
import type {
  CollectionListResponse,
  PullRequestCommitResponse,
  PullRequestCommentResponse,
  PullRequestResponse,
  PullRequestThreadResponse,
  ServerConfig,
} from "../types/index.js";
import { encodePathSegment } from "../utils/text.js";

export function mapPullRequest(pullRequest: PullRequestResponse) {
  return {
    id: pullRequest.pullRequestId,
    title: pullRequest.title,
    description: pullRequest.description,
    status: pullRequest.status,
    isDraft: pullRequest.isDraft ?? false,
    mergeStatus: pullRequest.mergeStatus,
    creationDate: pullRequest.creationDate,
    closedDate: pullRequest.closedDate,
    sourceRefName: pullRequest.sourceRefName,
    targetRefName: pullRequest.targetRefName,
    createdBy: pullRequest.createdBy?.displayName ?? pullRequest.createdBy?.uniqueName,
    repository: {
      id: pullRequest.repository?.id,
      name: pullRequest.repository?.name,
    },
    lastMergeSourceCommitId: pullRequest.lastMergeSourceCommit?.commitId,
    lastMergeTargetCommitId: pullRequest.lastMergeTargetCommit?.commitId,
    lastMergeCommitId: pullRequest.lastMergeCommit?.commitId,
    reviewers: (pullRequest.reviewers ?? []).map((reviewer) => ({
      name: reviewer.displayName,
      vote: reviewer.vote,
    })),
    url: pullRequest.url,
  };
}

export function mapPullRequestComment(comment: PullRequestCommentResponse) {
  return {
    id: comment.id,
    parentCommentId: comment.parentCommentId,
    content: comment.content,
    publishedDate: comment.publishedDate,
    lastUpdatedDate: comment.lastUpdatedDate,
    isDeleted: comment.isDeleted ?? false,
    author: comment.author?.displayName ?? comment.author?.uniqueName,
    commentType: comment.commentType,
  };
}

export function mapPullRequestThread(thread: PullRequestThreadResponse) {
  return {
    id: thread.id,
    status: thread.status,
    isDeleted: thread.isDeleted ?? false,
    publishedDate: thread.publishedDate,
    lastUpdatedDate: thread.lastUpdatedDate,
    filePath: thread.threadContext?.filePath ?? null,
    comments: (thread.comments ?? []).map(mapPullRequestComment),
  };
}

export function normalizeCommitId(commitId: string | undefined): string | undefined {
  const normalized = commitId?.trim().toLowerCase();
  return normalized && normalized.length > 0 ? normalized : undefined;
}

export function isGitCommitId(commitId: string | undefined): boolean {
  const normalized = normalizeCommitId(commitId);
  return normalized ? /^[0-9a-f]{40}$/i.test(normalized) : false;
}

export function collectPullRequestReviewCommitIds(
  pullRequest: PullRequestResponse,
  commits: PullRequestCommitResponse[],
): string[] {
  const commitIds = new Set<string>();

  for (const commitId of [
    pullRequest.lastMergeSourceCommit?.commitId,
    pullRequest.lastMergeCommit?.commitId,
    ...commits.map((commit) => commit.commitId),
  ]) {
    if (!isGitCommitId(commitId)) {
      continue;
    }

    commitIds.add(normalizeCommitId(commitId)!);
  }

  return [...commitIds].sort();
}

export function getPullRequestDeduplicationKeys(
  pullRequest: PullRequestResponse,
  reviewCommitIds: string[],
): string[] {
  const keys: string[] = [];
  const sourceCommitId = normalizeCommitId(pullRequest.lastMergeSourceCommit?.commitId);
  const mergeCommitId = normalizeCommitId(pullRequest.lastMergeCommit?.commitId);

  if (isGitCommitId(sourceCommitId)) {
    keys.push(`source:${sourceCommitId}`);
  }

  if (reviewCommitIds.length > 0) {
    keys.push(`commits:${reviewCommitIds.join(",")}`);
  }

  if (isGitCommitId(mergeCommitId)) {
    keys.push(`merge:${mergeCommitId}`);
  }

  return keys;
}

export function getPullRequestSortTimestamp(pullRequest: PullRequestResponse): number {
  const timestamps = [pullRequest.closedDate, pullRequest.creationDate]
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter(Number.isFinite);

  return timestamps.length > 0 ? Math.max(...timestamps) : 0;
}

export async function getPullRequest(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
): Promise<PullRequestResponse> {
  return adoRequest<PullRequestResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}`,
  );
}

export async function listPullRequests(
  config: ServerConfig,
  project: string,
  repository: string,
  options: {
    status?: string;
    sourceRefName?: string;
    top?: number;
  } = {},
): Promise<PullRequestResponse[]> {
  const response = await adoRequest<CollectionListResponse<PullRequestResponse> | PullRequestResponse[]>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests`,
    undefined,
    {
      "searchCriteria.status": options.status ?? "active",
      "searchCriteria.sourceRefName": options.sourceRefName,
      "$top": options.top ?? 25,
    },
  );

  return Array.isArray(response) ? response : (response.value ?? []);
}

export async function listPullRequestCommits(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  top = 100,
): Promise<PullRequestCommitResponse[]> {
  const response = await adoRequest<CollectionListResponse<PullRequestCommitResponse> | PullRequestCommitResponse[]>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/commits`,
    undefined,
    {
      "$top": top,
    },
  );

  return Array.isArray(response) ? response : (response.value ?? []);
}

export async function listPullRequestThreads(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
): Promise<PullRequestThreadResponse[]> {
  const response = await adoRequest<CollectionListResponse<PullRequestThreadResponse> | PullRequestThreadResponse[]>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/threads`,
  );

  return Array.isArray(response) ? response : (response.value ?? []);
}

export async function assertPullRequestCommentIsAiGenerated(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  threadId: number,
  commentId: number,
): Promise<void> {
  const threads = await listPullRequestThreads(config, project, repository, pullRequestId);
  const thread = threads.find((entry) => entry.id === threadId);
  const comment = thread?.comments?.find((entry) => entry.id === commentId);

  if (!thread || !comment || thread.isDeleted || comment.isDeleted) {
    throw new Error("Kunde inte hitta kommentaren som skulle uppdateras.");
  }

  if (!commentStartsWithAiGeneratedPrefix(comment.content)) {
    throw new Error("Bara AI-genererade kommentarer som börjar med 'AI-genererad kommentar:' får uppdateras.");
  }
}

export async function addPullRequestComment(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  title: string,
  text: string,
): Promise<PullRequestThreadResponse> {
  assertCommentPostingAllowed(config);
  return adoRequest<PullRequestThreadResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/threads`,
    {
      method: "POST",
      body: JSON.stringify({
        comments: [
          {
            parentCommentId: 0,
            content: formatAiGeneratedPullRequestComment(title, text),
            commentType: 1,
          },
        ],
        status: 1,
      }),
    },
  );
}

export async function updatePullRequestComment(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  threadId: number,
  commentId: number,
  title: string,
  text: string,
): Promise<PullRequestCommentResponse> {
  assertCommentPostingAllowed(config);
  return adoRequest<PullRequestCommentResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/threads/${threadId}/comments/${commentId}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        content: formatAiGeneratedPullRequestComment(title, text),
      }),
    },
  );
}

export async function replyPullRequestThread(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  threadId: number,
  title: string,
  text: string,
  parentCommentId?: number,
): Promise<PullRequestCommentResponse> {
  assertCommentPostingAllowed(config);
  return adoRequest<PullRequestCommentResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/threads/${threadId}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        content: formatAiGeneratedPullRequestComment(title, text),
        parentCommentId: parentCommentId ?? 0,
        commentType: 1,
      }),
    },
  );
}

export async function waitForActivePullRequestOnBranch(
  config: ServerConfig,
  project: string,
  repository: string,
  sourceRefName: string,
  retries = 6,
  delayMs = 2000,
): Promise<PullRequestResponse | undefined> {
  for (let attempt = 0; attempt < retries; attempt++) {
    const pullRequests = await listPullRequests(config, project, repository, {
      status: "active",
      sourceRefName,
      top: 10,
    });

    if (pullRequests.length > 0) {
      return pullRequests[0];
    }

    if (attempt < retries - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return undefined;
}

export async function waitForPullRequestSourceCommit(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  expectedCommitId: string,
  retries = 6,
  delayMs = 2000,
): Promise<PullRequestResponse> {
  const normalizedExpected = normalizeCommitId(expectedCommitId);

  for (let attempt = 0; attempt < retries; attempt++) {
    const pullRequest = await getPullRequest(config, project, repository, pullRequestId);
    const currentCommit = normalizeCommitId(pullRequest.lastMergeSourceCommit?.commitId);

    if (currentCommit === normalizedExpected) {
      return pullRequest;
    }

    if (attempt < retries - 1) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  return getPullRequest(config, project, repository, pullRequestId);
}
