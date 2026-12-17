import { assertCommentPostingAllowed } from "../config/index.js";
import { adoRequest } from "../client/adoClient.js";
import {
  AI_COMMENT_PREFIX,
  commentStartsWithAiGeneratedPrefix,
  formatAiGeneratedWorkItemComment,
} from "../formatters/comment.js";
import type {
  CollectionListResponse,
  CommentListResponse,
  CommentResponse,
  PullRequestCommitResponse,
  PullRequestRelatedWorkItemSummary,
  PullRequestWorkItemRefResponse,
  ServerConfig,
  WiqlResponse,
  WorkItemRelationResponse,
  WorkItemResponse,
  WorkItemUpdateRevision,
} from "../types/index.js";
import { encodePathSegment } from "../utils/text.js";
import {
  collectPullRequestReviewCommitIds,
  getPullRequest,
  getPullRequestDeduplicationKeys,
  getPullRequestSortTimestamp,
  isGitCommitId,
  mapPullRequest,
  normalizeCommitId,
} from "./prService.js";
import { getCommit } from "./gitService.js";

export function getWorkItemStringField(workItem: WorkItemResponse, fieldName: string): string | undefined {
  const value = workItem.fields?.[fieldName];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

export function sanitizeWorkItemText(value: string | undefined, maxLength = 1200): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}...` : normalized;
}

export function summarizePullRequestWorkItem(workItem: WorkItemResponse): PullRequestRelatedWorkItemSummary {
  return {
    id: workItem.id,
    title: getWorkItemStringField(workItem, "System.Title"),
    state: getWorkItemStringField(workItem, "System.State"),
    type: getWorkItemStringField(workItem, "System.WorkItemType"),
    assignedTo: getWorkItemStringField(workItem, "System.AssignedTo"),
    description: sanitizeWorkItemText(getWorkItemStringField(workItem, "System.Description")),
    acceptanceCriteria: sanitizeWorkItemText(
      getWorkItemStringField(workItem, "Microsoft.VSTS.Common.AcceptanceCriteria"),
    ),
    reproductionSteps: sanitizeWorkItemText(getWorkItemStringField(workItem, "Microsoft.VSTS.TCM.ReproSteps")),
  };
}

export function mapWorkItemRelation(relation: WorkItemRelationResponse) {
  return {
    rel: relation.rel,
    name: relation.attributes?.name,
    url: relation.url,
    attributes: relation.attributes ?? {},
  };
}

export function mapWorkItem(workItem: WorkItemResponse, includeRelations = false) {
  return {
    id: workItem.id,
    rev: workItem.rev,
    url: workItem.url,
    fields: workItem.fields ?? {},
    relations: includeRelations ? (workItem.relations ?? []).map(mapWorkItemRelation) : undefined,
  };
}

export function parseGitArtifactUrl(url: string | undefined) {
  if (!url) {
    return undefined;
  }

  const decoded = decodeURIComponent(url);

  if (decoded.startsWith("vstfs:///Git/PullRequestId/")) {
    const payload = decoded.slice("vstfs:///Git/PullRequestId/".length).split("/");
    if (payload.length >= 3) {
      const pullRequestId = Number(payload[2]);
      if (Number.isFinite(pullRequestId) && pullRequestId > 0) {
        return {
          artifactType: "pullRequest" as const,
          projectId: payload[0],
          repositoryId: payload[1],
          pullRequestId,
        };
      }
    }
  }

  if (decoded.startsWith("vstfs:///Git/Commit/")) {
    const payload = decoded.slice("vstfs:///Git/Commit/".length).split("/");
    if (payload.length >= 3) {
      return {
        artifactType: "commit" as const,
        projectId: payload[0],
        repositoryId: payload[1],
        commitId: payload.slice(2).join("/"),
      };
    }
  }

  return undefined;
}

export async function getWorkItem(
  config: ServerConfig,
  _project: string,
  workItemId: number,
  expand?: string,
): Promise<WorkItemResponse> {
  return adoRequest<WorkItemResponse>(
    config,
    `/_apis/wit/workitems/${workItemId}`,
    undefined,
    expand ? { "$expand": expand } : undefined,
  );
}

export async function getWorkItems(
  config: ServerConfig,
  ids: number[],
  fields?: string[],
  expand?: string,
): Promise<WorkItemResponse[]> {
  const response = await adoRequest<CollectionListResponse<WorkItemResponse>>(
    config,
    "/_apis/wit/workitems",
    undefined,
    {
      ids: ids.join(","),
      fields: fields?.join(","),
      "$expand": expand,
    },
  );

  return response.value ?? [];
}

export async function listPullRequestWorkItems(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
): Promise<PullRequestRelatedWorkItemSummary[]> {
  const response = await adoRequest<CollectionListResponse<PullRequestWorkItemRefResponse> | PullRequestWorkItemRefResponse[]>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/workitems`,
  );

  const workItemRefs = Array.isArray(response) ? response : (response.value ?? []);
  const ids = workItemRefs
    .map((item) => (typeof item.id === "number" ? item.id : Number(item.id)))
    .filter((id): id is number => Number.isFinite(id) && id > 0);

  if (ids.length === 0) {
    return [];
  }

  const workItems = await getWorkItems(config, ids);
  return workItems.map(summarizePullRequestWorkItem);
}

export async function queryWiql(
  config: ServerConfig,
  project: string,
  query: string,
): Promise<WiqlResponse> {
  return adoRequest<WiqlResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/wit/wiql`,
    {
      method: "POST",
      body: JSON.stringify({ query }),
    },
  );
}

export async function searchWorkItems(
  config: ServerConfig,
  project: string,
  options: {
    text?: string;
    state?: string;
    assignedTo?: string;
    workItemType?: string;
    top?: number;
  } = {},
): Promise<PullRequestRelatedWorkItemSummary[]> {
  const clauses: string[] = [`[System.TeamProject] = '${project.replace(/'/g, "''")}'`];

  if (options.state) {
    clauses.push(`[System.State] = '${options.state.replace(/'/g, "''")}'`);
  }

  if (options.workItemType) {
    clauses.push(`[System.WorkItemType] = '${options.workItemType.replace(/'/g, "''")}'`);
  }

  if (options.assignedTo) {
    clauses.push(`[System.AssignedTo] CONTAINS '${options.assignedTo.replace(/'/g, "''")}'`);
  }

  if (options.text) {
    clauses.push(
      `([System.Title] CONTAINS '${options.text.replace(/'/g, "''")}' OR [System.Description] CONTAINS '${options.text.replace(/'/g, "''")}')`,
    );
  }

  const top = Math.min(options.top ?? 25, 100);
  const wiql = `SELECT [System.Id] FROM WorkItems WHERE ${clauses.join(" AND ")} ORDER BY [System.ChangedDate] DESC`;

  const wiqlResult = await queryWiql(config, project, wiql);
  const ids = (wiqlResult.workItems ?? []).map((wi) => wi.id).slice(0, top);

  if (ids.length === 0) {
    return [];
  }

  const workItems = await getWorkItems(config, ids);
  return workItems.map(summarizePullRequestWorkItem);
}

export async function getWorkItemHistory(
  config: ServerConfig,
  workItemId: number,
  top = 20,
): Promise<WorkItemUpdateRevision[]> {
  const response = await adoRequest<CollectionListResponse<WorkItemUpdateRevision>>(
    config,
    `/_apis/wit/workItems/${workItemId}/revisions`,
    undefined,
    {
      "$top": top,
    },
  );

  return (response.value ?? []).reverse();
}

export async function listWorkItemComments(
  config: ServerConfig,
  project: string,
  workItemId: number,
  top = 50,
  includeDeleted = false,
): Promise<CommentListResponse> {
  return adoRequest<CommentListResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/wit/workItems/${workItemId}/comments`,
    undefined,
    {
      "api-version": config.commentsApiVersion,
      "$top": top,
      includeDeleted: includeDeleted ? "true" : undefined,
    },
  );
}

export async function getWorkItemComment(
  config: ServerConfig,
  project: string,
  workItemId: number,
  commentId: number,
): Promise<CommentResponse> {
  return adoRequest<CommentResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/wit/workItems/${workItemId}/comments/${commentId}`,
    undefined,
    {
      "api-version": config.commentsApiVersion,
    },
  );
}

export async function assertWorkItemCommentIsAiGenerated(
  config: ServerConfig,
  project: string,
  workItemId: number,
  commentId: number,
): Promise<void> {
  const comment = await getWorkItemComment(config, project, workItemId, commentId);

  if (comment.isDeleted) {
    throw new Error("Kunde inte hitta kommentaren som skulle uppdateras.");
  }

  if (!commentStartsWithAiGeneratedPrefix(comment.text)) {
    throw new Error("Bara AI-genererade kommentarer som börjar med 'AI-genererad kommentar:' får uppdateras.");
  }
}

export async function addWorkItemComment(
  config: ServerConfig,
  project: string,
  workItemId: number,
  title: string,
  text: string,
): Promise<CommentResponse> {
  assertCommentPostingAllowed(config);
  return adoRequest<CommentResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/wit/workItems/${workItemId}/comments`,
    {
      method: "POST",
      body: JSON.stringify({
        text: formatAiGeneratedWorkItemComment(title, text),
      }),
    },
    {
      "api-version": config.commentsApiVersion,
    },
  );
}

export async function updateWorkItemComment(
  config: ServerConfig,
  project: string,
  workItemId: number,
  commentId: number,
  title: string,
  text: string,
): Promise<CommentResponse> {
  assertCommentPostingAllowed(config);
  await assertWorkItemCommentIsAiGenerated(config, project, workItemId, commentId);

  return adoRequest<CommentResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/wit/workItems/${workItemId}/comments/${commentId}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        text: formatAiGeneratedWorkItemComment(title, text),
      }),
    },
    {
      "api-version": config.commentsApiVersion,
    },
  );
}

export async function getWorkItemCodeLinks(
  config: ServerConfig,
  resolvedProject: string,
  workItemId: number,
  includeActivePullRequests = false,
) {
  const workItem = await getWorkItem(config, resolvedProject, workItemId, "relations");
  const relations = workItem.relations ?? [];

  const directCommitLinks = new Map<
    string,
    { repositoryId: string; projectId: string; commitId: string; relation: WorkItemRelationResponse }
  >();
  const pullRequestLinks = new Map<
    string,
    { repositoryId: string; projectId: string; pullRequestId: number; relation: WorkItemRelationResponse }
  >();
  const invalidDirectCommitLinks: Array<{
    relationName: string | undefined;
    repositoryId: string;
    commitId: string;
    reason: string;
  }> = [];

  for (const relation of relations) {
    const parsed = parseGitArtifactUrl(relation.url);
    if (!parsed) {
      continue;
    }

    if (parsed.artifactType === "commit" && parsed.commitId) {
      const normalizedCommitId = normalizeCommitId(parsed.commitId);
      if (!isGitCommitId(normalizedCommitId)) {
        invalidDirectCommitLinks.push({
          relationName: relation.attributes?.name,
          repositoryId: parsed.repositoryId,
          commitId: parsed.commitId,
          reason: "Ogiltigt commit-id i work item-relation.",
        });
        continue;
      }

      directCommitLinks.set(`${parsed.repositoryId}:${normalizedCommitId}`, {
        repositoryId: parsed.repositoryId,
        projectId: parsed.projectId,
        commitId: normalizedCommitId!,
        relation,
      });
    }

    if (parsed.artifactType === "pullRequest") {
      pullRequestLinks.set(`${parsed.repositoryId}:${parsed.pullRequestId}`, {
        repositoryId: parsed.repositoryId,
        projectId: parsed.projectId,
        pullRequestId: parsed.pullRequestId,
        relation,
      });
    }
  }

  const pullRequestResults = await Promise.all(
    [...pullRequestLinks.values()].map(async (link) => {
      const pullRequest = await getPullRequest(config, resolvedProject, link.repositoryId, link.pullRequestId);
      const status = (pullRequest.status ?? "").toLowerCase();
      const include = status === "completed" || (includeActivePullRequests && status === "active");
      const commitsResponse = include
        ? await adoRequest<CollectionListResponse<PullRequestCommitResponse> | PullRequestCommitResponse[]>(
            config,
            `/${encodePathSegment(resolvedProject)}/_apis/git/repositories/${encodePathSegment(link.repositoryId)}/pullRequests/${link.pullRequestId}/commits`,
            undefined,
            {
              "$top": 200,
            },
          )
        : [];
      const commits = Array.isArray(commitsResponse) ? commitsResponse : (commitsResponse.value ?? []);
      const reviewCommitIds = include ? collectPullRequestReviewCommitIds(pullRequest, commits) : [];

      return {
        include,
        status,
        relationName: link.relation.attributes?.name,
        repositoryId: link.repositoryId,
        sortTimestamp: getPullRequestSortTimestamp(pullRequest),
        reviewCommitIds,
        deduplicationKeys: include ? getPullRequestDeduplicationKeys(pullRequest, reviewCommitIds) : [],
        pullRequest: mapPullRequest(pullRequest),
        commits: commits.map((commit) => ({
          commitId: commit.commitId,
          comment: commit.comment,
          author: commit.author,
          committer: commit.committer,
          remoteUrl: commit.remoteUrl,
          url: commit.url,
        })),
      };
    }),
  );

  const deduplicationRepresentatives = new Map<string, { pullRequestId: number | undefined; title: string | undefined }>();
  const coveredCommitIds = new Map<string, number[]>();
  const duplicatePullRequests: Array<{
    relationName: string | undefined;
    repositoryId: string;
    pullRequestId: number | undefined;
    title: string | undefined;
    status: string;
    duplicateOfPullRequestId: number | undefined;
    duplicateOfTitle: string | undefined;
    matchedBy: string[];
  }> = [];

  const completedPullRequestResults = pullRequestResults.filter((item) => item.include);
  const optimizedPullRequestResults = completedPullRequestResults
    .sort((left, right) => {
      if (right.sortTimestamp !== left.sortTimestamp) {
        return right.sortTimestamp - left.sortTimestamp;
      }

      return (right.pullRequest.id ?? 0) - (left.pullRequest.id ?? 0);
    })
    .filter((item) => {
      const matchedBy = item.deduplicationKeys.filter((key) => deduplicationRepresentatives.has(key));
      if (matchedBy.length === 0) {
        for (const key of item.deduplicationKeys) {
          deduplicationRepresentatives.set(key, {
            pullRequestId: item.pullRequest.id,
            title: item.pullRequest.title,
          });
        }

        for (const commitId of item.reviewCommitIds) {
          const existingPullRequestIds = coveredCommitIds.get(commitId) ?? [];
          coveredCommitIds.set(
            commitId,
            item.pullRequest.id ? [...new Set([...existingPullRequestIds, item.pullRequest.id])] : existingPullRequestIds,
          );
        }

        return true;
      }

      const representative = deduplicationRepresentatives.get(matchedBy[0]);
      duplicatePullRequests.push({
        relationName: item.relationName,
        repositoryId: item.repositoryId,
        pullRequestId: item.pullRequest.id,
        title: item.pullRequest.title,
        status: item.status,
        duplicateOfPullRequestId: representative?.pullRequestId,
        duplicateOfTitle: representative?.title,
        matchedBy,
      });
      return false;
    });

  const directCommitLinksToReview = [...directCommitLinks.values()];
  const skippedDirectCommits = directCommitLinksToReview
    .filter((link) => coveredCommitIds.has(link.commitId))
    .map((link) => ({
      relationName: link.relation.attributes?.name,
      repositoryId: link.repositoryId,
      commitId: link.commitId,
      coveredByPullRequestIds: coveredCommitIds.get(link.commitId) ?? [],
      reason: "Commiten täcks redan av en vald pull request.",
    }));

  const directCommitResults = await Promise.all(
    directCommitLinksToReview
      .filter((link) => !coveredCommitIds.has(link.commitId))
      .map(async (link) => {
        const commit = await getCommit(config, resolvedProject, link.repositoryId, link.commitId);
        return {
          relationName: link.relation.attributes?.name,
          repositoryId: link.repositoryId,
          commitId: commit.commitId,
          comment: commit.comment,
          author: commit.author,
          committer: commit.committer,
          parents: commit.parents ?? [],
          remoteUrl: commit.remoteUrl,
          url: commit.url,
        };
      }),
  );

  return {
    workItem: mapWorkItem(workItem, true),
    optimization: {
      completedPullRequestsBeforeDeduplication: completedPullRequestResults.length,
      completedPullRequestsAfterDeduplication: optimizedPullRequestResults.length,
      duplicatePullRequestsSkipped: duplicatePullRequests.length,
      directCommitsBeforeDeduplication: directCommitLinks.size,
      directCommitsAfterDeduplication: directCommitResults.length,
      directCommitsSkippedBecauseCoveredByPullRequest: skippedDirectCommits.length,
      directCommitsSkippedBecauseInvalidRelation: invalidDirectCommitLinks.length,
    },
    completedPullRequests: optimizedPullRequestResults.map((item) => ({
      relationName: item.relationName,
      repositoryId: item.repositoryId,
      pullRequest: item.pullRequest,
      commits: item.commits,
      reviewCommitIds: item.reviewCommitIds,
    })),
    skippedPullRequests: pullRequestResults
      .filter((item) => !item.include)
      .map((item) => ({
        relationName: item.relationName,
        repositoryId: item.repositoryId,
        pullRequestId: item.pullRequest.id,
        title: item.pullRequest.title,
        status: item.status,
      })),
    duplicatePullRequests,
    directCommits: directCommitResults,
    skippedDirectCommits: [...skippedDirectCommits, ...invalidDirectCommitLinks],
  };
}
