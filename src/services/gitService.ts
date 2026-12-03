import { createTwoFilesPatch } from "diff";
import { adoRequest } from "../client/adoClient.js";
import type {
  CollectionListResponse,
  GitBranchResponse,
  GitCommitChangesResponse,
  GitCommitDiffsResponse,
  GitCommitResponse,
  GitDiffChangeResponse,
  GitItemResponse,
  PullRequestCommitResponse,
  PullRequestResponse,
  ServerConfig,
} from "../types/index.js";
import { encodePathSegment, truncateLines } from "../utils/text.js";
import { pLimit } from "../utils/throttle.js";

export function isTextReviewableItem(item: GitItemResponse | undefined): boolean {
  if (!item || item.isFolder) {
    return false;
  }

  if (item.contentMetadata?.isBinary || item.contentMetadata?.isImage) {
    return false;
  }

  return typeof item.content === "string";
}

export async function getGitItemAtCommit(
  config: ServerConfig,
  project: string,
  repository: string,
  path: string,
  commitId: string,
): Promise<GitItemResponse> {
  return adoRequest<GitItemResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/items`,
    undefined,
    {
      path,
      includeContent: "true",
      includeContentMetadata: "true",
      "$format": "json",
      "versionDescriptor.version": commitId,
      "versionDescriptor.versionType": "commit",
    },
  );
}

export async function getFileContent(
  config: ServerConfig,
  project: string,
  repository: string,
  filePath: string,
  version?: string,
  versionType: "branch" | "commit" | "tag" = "branch",
): Promise<{
  path: string;
  commitId?: string;
  content: string;
  isBinary: boolean;
  contentType?: string;
  size?: number;
}> {
  const query: Record<string, string> = {
    path: filePath,
    includeContent: "true",
    includeContentMetadata: "true",
    "$format": "json",
  };

  if (version) {
    query["versionDescriptor.version"] = version;
    query["versionDescriptor.versionType"] = versionType;
  }

  const item = await adoRequest<GitItemResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/items`,
    undefined,
    query,
  );

  const isBinary = Boolean(item.contentMetadata?.isBinary || item.contentMetadata?.isImage);

  return {
    path: item.path ?? filePath,
    commitId: item.commitId,
    content: isBinary ? "[Binärt innehåll]" : (item.content ?? ""),
    isBinary,
    contentType: item.contentMetadata?.contentType,
  };
}

export async function getCommit(
  config: ServerConfig,
  project: string,
  repository: string,
  commitId: string,
): Promise<GitCommitResponse> {
  return adoRequest<GitCommitResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/commits/${encodePathSegment(commitId)}`,
  );
}

export async function getCommitChanges(
  config: ServerConfig,
  project: string,
  repository: string,
  commitId: string,
  top = 200,
): Promise<GitCommitChangesResponse> {
  return adoRequest<GitCommitChangesResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/commits/${encodePathSegment(commitId)}/changes`,
    undefined,
    {
      top,
    },
  );
}

export async function listBranches(
  config: ServerConfig,
  project: string,
  repository: string,
): Promise<GitBranchResponse[]> {
  const response = await adoRequest<CollectionListResponse<{ name: string; objectId: string; creator?: unknown }>>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/refs`,
    undefined,
    {
      filter: "heads/",
    },
  );

  return (response.value ?? []).map((ref) => ({
    name: ref.name.replace(/^refs\/heads\//, ""),
    objectId: ref.objectId,
    creator: ref.creator as GitBranchResponse["creator"],
  }));
}

export async function listCommits(
  config: ServerConfig,
  project: string,
  repository: string,
  options: {
    top?: number;
    branch?: string;
    author?: string;
  } = {},
): Promise<GitCommitResponse[]> {
  const query: Record<string, string | number> = {
    "$top": options.top ?? 25,
  };

  if (options.branch) {
    query["searchCriteria.itemVersion.version"] = options.branch;
    query["searchCriteria.itemVersion.versionType"] = "branch";
  }

  if (options.author) {
    query["searchCriteria.author"] = options.author;
  }

  const response = await adoRequest<CollectionListResponse<GitCommitResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/commits`,
    undefined,
    query,
  );

  return response.value ?? [];
}

export async function buildReviewDiffFiles(
  config: ServerConfig,
  project: string,
  repository: string,
  changes: GitDiffChangeResponse[],
  oldCommitId: string | undefined,
  newCommitId: string,
  maxFiles: number,
  maxPatchLines: number,
) {
  const candidateChanges = changes.filter((change) => !change.item?.isFolder).slice(0, maxFiles);

  // Använd pLimit(4) för att förhindra process-exhaustion vid Windows/PowerShell-autentisering
  const limit = pLimit(4);

  return Promise.all(
    candidateChanges.map((change) =>
      limit(async () => {
        const currentPath = change.item?.path;
        const originalPath = change.originalPath ?? currentPath;
        const changeType = change.changeType ?? "unknown";

        if (!currentPath && !originalPath) {
          return {
            path: null,
            originalPath: null,
            changeType,
            skipped: true,
            skippedReason: "Changed item saknar path.",
          };
        }

        const isAdd = changeType.includes("add");
        const isDelete = changeType.includes("delete");
        const shouldReadOld = !isAdd && !!oldCommitId;
        const shouldReadNew = !isDelete;

        const [oldItem, newItem] = await Promise.all([
          shouldReadOld && originalPath && oldCommitId
            ? getGitItemAtCommit(config, project, repository, originalPath, oldCommitId).catch(() => undefined)
            : Promise.resolve(undefined),
          shouldReadNew && currentPath
            ? getGitItemAtCommit(config, project, repository, currentPath, newCommitId).catch(() => undefined)
            : Promise.resolve(undefined),
        ]);

        if ((oldItem && !isTextReviewableItem(oldItem)) || (newItem && !isTextReviewableItem(newItem))) {
          return {
            path: currentPath ?? originalPath ?? null,
            originalPath: originalPath ?? null,
            changeType,
            skipped: true,
            skippedReason: "Filen verkar vara binär, bild eller saknar textinnehåll.",
          };
        }

        const oldContent = oldItem?.content ?? "";
        const newContent = newItem?.content ?? "";
        const patch = createTwoFilesPatch(
          originalPath ?? currentPath ?? "before",
          currentPath ?? originalPath ?? "after",
          oldContent,
          newContent,
          oldCommitId ?? "",
          newCommitId,
        );
        const truncatedPatch = truncateLines(patch, maxPatchLines);

        return {
          path: currentPath ?? originalPath ?? null,
          originalPath: originalPath ?? null,
          changeType,
          skipped: false,
          patch: truncatedPatch.text,
          patchTruncated: truncatedPatch.truncated,
        };
      }),
    ),
  );
}

export async function getPullRequestDiffResult(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  options: {
    top?: number;
    maxFiles?: number;
    maxPatchLines?: number;
  } = {},
) {
  const maxFiles = Math.min(options.maxFiles ?? 20, 100);
  const maxPatchLines = Math.min(options.maxPatchLines ?? 400, 2000);

  // Hämta PR
  const pullRequest = await adoRequest<PullRequestResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}`,
  );

  let sourceCommitId = pullRequest.lastMergeSourceCommit?.commitId;
  let targetCommitId = pullRequest.lastMergeTargetCommit?.commitId;

  // Fallback om merge-commits inte genererats ännu (t.ex. vid merge-konflikter eller ny PR)
  if (!sourceCommitId || !targetCommitId) {
    const commitsResponse = await adoRequest<CollectionListResponse<PullRequestCommitResponse> | PullRequestCommitResponse[]>(
      config,
      `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}/commits`,
      undefined,
      { "$top": 1 },
    );
    const commits = Array.isArray(commitsResponse) ? commitsResponse : (commitsResponse.value ?? []);
    if (!sourceCommitId && commits.length > 0 && commits[0].commitId) {
      sourceCommitId = commits[0].commitId;
    }

    if (!targetCommitId && pullRequest.targetRefName) {
      const cleanRef = pullRequest.targetRefName.replace(/^refs\//, "");
      const targetRef = await adoRequest<CollectionListResponse<{ objectId: string }>>(
        config,
        `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/refs`,
        undefined,
        { filter: cleanRef },
      ).catch(() => ({ value: [] }));
      if (targetRef.value && targetRef.value.length > 0) {
        targetCommitId = targetRef.value[0].objectId;
      }
    }
  }

  if (!sourceCommitId || !targetCommitId) {
    throw new Error(
      "Pull request saknar commit-information för diff. lastMergeSourceCommit och lastMergeTargetCommit krävs.",
    );
  }

  const diffResponse = await adoRequest<GitCommitDiffsResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/diffs/commits`,
    undefined,
    {
      "$top": options.top ?? 200,
      diffCommonCommit: "true",
      baseVersion: targetCommitId,
      baseVersionType: "commit",
      targetVersion: sourceCommitId,
      targetVersionType: "commit",
    },
  );

  const files = await buildReviewDiffFiles(
    config,
    project,
    repository,
    diffResponse.changes ?? [],
    targetCommitId,
    sourceCommitId,
    maxFiles,
    maxPatchLines,
  );

  return {
    pullRequest,
    sourceCommitId,
    targetCommitId,
    diffSummary: {
      allChangesIncluded: diffResponse.allChangesIncluded ?? false,
      changeCounts: diffResponse.changeCounts ?? {},
      commonCommit: diffResponse.commonCommit,
      aheadCount: diffResponse.aheadCount,
      behindCount: diffResponse.behindCount,
    },
    includedFileCount: files.length,
    files,
  };
}

export async function getPullRequestChangesSummary(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  top = 200,
) {
  const pullRequest = await adoRequest<PullRequestResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}`,
  );

  const sourceCommitId = pullRequest.lastMergeSourceCommit?.commitId;
  const targetCommitId = pullRequest.lastMergeTargetCommit?.commitId;

  if (!sourceCommitId || !targetCommitId) {
    throw new Error("Pull request saknar commit-information.");
  }

  const diffResponse = await adoRequest<GitCommitDiffsResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/diffs/commits`,
    undefined,
    {
      "$top": top,
      diffCommonCommit: "true",
      baseVersion: targetCommitId,
      baseVersionType: "commit",
      targetVersion: sourceCommitId,
      targetVersionType: "commit",
    },
  );

  const changes = (diffResponse.changes ?? []).map((change) => ({
    path: change.item?.path ?? change.originalPath ?? null,
    changeType: change.changeType ?? "unknown",
    isFolder: Boolean(change.item?.isFolder),
  }));

  return {
    pullRequestId,
    sourceCommitId,
    targetCommitId,
    changeCounts: diffResponse.changeCounts ?? {},
    allChangesIncluded: diffResponse.allChangesIncluded ?? false,
    changes,
  };
}

export async function getPullRequestFileDiff(
  config: ServerConfig,
  project: string,
  repository: string,
  pullRequestId: number,
  filePath: string,
  maxPatchLines = 1000,
) {
  const pullRequest = await adoRequest<PullRequestResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories/${encodePathSegment(repository)}/pullRequests/${pullRequestId}`,
  );

  const sourceCommitId = pullRequest.lastMergeSourceCommit?.commitId;
  const targetCommitId = pullRequest.lastMergeTargetCommit?.commitId;

  if (!sourceCommitId || !targetCommitId) {
    throw new Error("Pull request saknar commit-information.");
  }

  const [oldItem, newItem] = await Promise.all([
    getGitItemAtCommit(config, project, repository, filePath, targetCommitId).catch(() => undefined),
    getGitItemAtCommit(config, project, repository, filePath, sourceCommitId).catch(() => undefined),
  ]);

  if (!oldItem && !newItem) {
    throw new Error(`Filen '${filePath}' hittades inte i pull requestens commits.`);
  }

  const oldContent = oldItem?.content ?? "";
  const newContent = newItem?.content ?? "";
  const patch = createTwoFilesPatch(
    filePath,
    filePath,
    oldContent,
    newContent,
    targetCommitId,
    sourceCommitId,
  );

  return {
    filePath,
    sourceCommitId,
    targetCommitId,
    patch: truncateLines(patch, maxPatchLines).text,
  };
}
