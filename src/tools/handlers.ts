import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { adoRequest } from "../client/adoClient.js";
import { assertCommentPostingAllowed, ensureProject, readConfig, SERVER_NAME } from "../config/index.js";
import { DEFAULT_PR_REVIEW_TITLE, mapComment } from "../formatters/comment.js";
import {
  buildReviewDiffFiles,
  getCommit,
  getCommitChanges,
  getFileContent,
  getPullRequestChangesSummary,
  getPullRequestDiffResult,
  getPullRequestFileDiff,
  listBranches,
  listCommits,
} from "../services/gitService.js";
import {
  addPullRequestComment,
  assertPullRequestCommentIsAiGenerated,
  getPullRequest,
  listPullRequestCommits,
  listPullRequests,
  listPullRequestThreads,
  mapPullRequest,
  mapPullRequestComment,
  mapPullRequestThread,
  replyPullRequestThread,
  updatePullRequestComment,
} from "../services/prService.js";
import {
  addWorkItemComment,
  getWorkItemCodeLinks,
  getWorkItemHistory,
  getWorkItems,
  listPullRequestWorkItems,
  listWorkItemComments,
  mapWorkItem,
  queryWiql,
  searchWorkItems,
  updateWorkItemComment,
} from "../services/workItemService.js";
import { getBuild, getBuildLog, getBuildTimeline, listBuilds } from "../services/buildService.js";
import {
  getTestRunResults,
  listPlanTestPoints,
  listSuiteTestCases,
  listTestPlans,
  listTestSuites,
  mapSuiteTestCase,
  mapTestPlan,
  mapTestRunResult,
  mapTestSuite,
} from "../services/testPlanService.js";
import type { CollectionListResponse, ProjectResponse, RepositoryResponse } from "../types/index.js";
import {
  asNumber,
  asNumberArray,
  asString,
  asStringArray,
  encodePathSegment,
  toErrorResult,
  toTextResult,
} from "../utils/text.js";
import { tools } from "./definitions.js";

export async function handleToolCall(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  try {
    return await dispatchTool(name, args);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return toErrorResult(`Fel vid anrop av ${name}: ${message}`);
  }
}

async function dispatchTool(name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  switch (name) {
    case "ado_connection_info": {
      const config = readConfig();

      return toTextResult({
        server: SERVER_NAME,
        readonly: config.allowPostingComments === false,
        commentWriteEnabled: config.allowPostingComments !== false,
        pullRequestCommentWriteEnabled: config.allowPostingComments !== false,
        pullRequestApprovalEnabled: false,
        pullRequestDeclineEnabled: false,
        pullRequestVoteEnabled: false,
        workItemCodeReviewLookupEnabled: true,
        workItemFieldWriteEnabled: false,
        testPlanReadEnabled: true,
        baseUrl: config.baseUrl,
        apiVersion: config.apiVersion,
        commentsApiVersion: config.commentsApiVersion,
        defaultProject: config.defaultProject ?? null,
        authMode: config.authMode,
        authConfigured: config.authMode !== "anonymous",
        requestTimeoutMs: config.requestTimeoutMs,
        tools: tools.map((tool) => tool.name),
      });
    }

    case "ado_list_projects": {
      const config = readConfig();
      const response = await adoRequest<CollectionListResponse<ProjectResponse>>(config, "/_apis/projects");

      return toTextResult({
        count: response.count ?? response.value?.length ?? 0,
        projects: (response.value ?? []).map((project) => ({
          id: project.id,
          name: project.name,
          state: project.state,
          visibility: project.visibility,
          lastUpdateTime: project.lastUpdateTime,
          description: project.description,
        })),
      });
    }

    case "ado_list_repositories": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const response = await adoRequest<CollectionListResponse<RepositoryResponse>>(
        config,
        `/${encodePathSegment(resolvedProject)}/_apis/git/repositories`,
      );

      return toTextResult({
        project: resolvedProject,
        count: response.count ?? response.value?.length ?? 0,
        repositories: (response.value ?? []).map((repository) => ({
          id: repository.id,
          name: repository.name,
          defaultBranch: repository.defaultBranch,
          size: repository.size,
          remoteUrl: repository.remoteUrl,
          webUrl: repository.webUrl,
        })),
      });
    }

    case "ado_list_pull_requests": {
      const config = readConfig();
      const repository = asString(args.repository);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const response = await listPullRequests(config, resolvedProject, repository, {
        status: asString(args.status) ?? "active",
        sourceRefName: asString(args.sourceRefName),
        top: asNumber(args.top) ?? 25,
      });

      return toTextResult({
        project: resolvedProject,
        repository,
        count: response.length,
        pullRequests: response.map((pullRequest) => ({
          id: pullRequest.pullRequestId,
          title: pullRequest.title,
          status: pullRequest.status,
          isDraft: pullRequest.isDraft ?? false,
          creationDate: pullRequest.creationDate,
          sourceRefName: pullRequest.sourceRefName,
          targetRefName: pullRequest.targetRefName,
          createdBy: pullRequest.createdBy?.displayName ?? pullRequest.createdBy?.uniqueName,
          reviewers: (pullRequest.reviewers ?? []).map((reviewer) => ({
            name: reviewer.displayName,
            vote: reviewer.vote,
          })),
        })),
      });
    }

    case "ado_get_pull_request": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const pullRequest = await getPullRequest(config, resolvedProject, repository, pullRequestId);
      const relatedWorkItems = await listPullRequestWorkItems(config, resolvedProject, repository, pullRequestId);

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequest: mapPullRequest(pullRequest),
        relatedWorkItems,
      });
    }

    case "ado_get_pull_request_work_items": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const relatedWorkItems = await listPullRequestWorkItems(config, resolvedProject, repository, pullRequestId);

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequestId,
        count: relatedWorkItems.length,
        workItems: relatedWorkItems,
      });
    }

    case "ado_list_pull_request_commits": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const commits = await listPullRequestCommits(config, resolvedProject, repository, pullRequestId, asNumber(args.top) ?? 100);

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequestId,
        count: commits.length,
        commits: commits.map((commit) => ({
          commitId: commit.commitId,
          comment: commit.comment,
          author: commit.author,
          committer: commit.committer,
          changeCounts: commit.changeCounts ?? {},
          remoteUrl: commit.remoteUrl,
          url: commit.url,
        })),
      });
    }

    case "ado_get_pull_request_diff": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const diffResult = await getPullRequestDiffResult(config, resolvedProject, repository, pullRequestId, {
        top: asNumber(args.top) ?? 200,
        maxFiles: asNumber(args.maxFiles) ?? 20,
        maxPatchLines: asNumber(args.maxPatchLines) ?? 400,
      });

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequestId,
        title: diffResult.pullRequest.title,
        sourceCommitId: diffResult.sourceCommitId,
        targetCommitId: diffResult.targetCommitId,
        diffSummary: diffResult.diffSummary,
        includedFileCount: diffResult.files.length,
        files: diffResult.files,
      });
    }

    case "ado_list_pull_request_changes": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const summary = await getPullRequestChangesSummary(
        config,
        resolvedProject,
        repository,
        pullRequestId,
        asNumber(args.top) ?? 200,
      );

      return toTextResult({
        project: resolvedProject,
        repository,
        ...summary,
      });
    }

    case "ado_get_pull_request_file_diff": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      const filePath = asString(args.filePath);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }
      if (!filePath) {
        throw new Error("filePath är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const fileDiff = await getPullRequestFileDiff(
        config,
        resolvedProject,
        repository,
        pullRequestId,
        filePath,
        asNumber(args.maxPatchLines) ?? 1000,
      );

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequestId,
        ...fileDiff,
      });
    }

    case "ado_list_pull_request_threads": {
      const config = readConfig();
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const threads = await listPullRequestThreads(config, resolvedProject, repository, pullRequestId);

      return toTextResult({
        project: resolvedProject,
        repository,
        pullRequestId,
        count: threads.length,
        threads: threads.map(mapPullRequestThread),
      });
    }

    case "ado_add_pull_request_comment": {
      const config = readConfig();
      assertCommentPostingAllowed(config);
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      const title = asString(args.title) ?? DEFAULT_PR_REVIEW_TITLE;
      const text = asString(args.text);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }
      if (!text) {
        throw new Error("text är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const response = await addPullRequestComment(config, resolvedProject, repository, pullRequestId, title, text);

      return toTextResult({
        action: "created",
        project: resolvedProject,
        repository,
        pullRequestId,
        thread: mapPullRequestThread(response),
      });
    }

    case "ado_update_pull_request_comment": {
      const config = readConfig();
      assertCommentPostingAllowed(config);
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      const threadId = asNumber(args.threadId);
      const commentId = asNumber(args.commentId);
      const title = asString(args.title) ?? DEFAULT_PR_REVIEW_TITLE;
      const text = asString(args.text);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }
      if (!threadId || threadId < 1) {
        throw new Error("threadId måste vara ett positivt tal.");
      }
      if (!commentId || commentId < 1) {
        throw new Error("commentId måste vara ett positivt tal.");
      }
      if (!text) {
        throw new Error("text är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      await assertPullRequestCommentIsAiGenerated(config, resolvedProject, repository, pullRequestId, threadId, commentId);
      const response = await updatePullRequestComment(
        config,
        resolvedProject,
        repository,
        pullRequestId,
        threadId,
        commentId,
        title,
        text,
      );

      return toTextResult({
        action: "updated",
        project: resolvedProject,
        repository,
        pullRequestId,
        threadId,
        comment: mapPullRequestComment(response),
      });
    }

    case "ado_reply_pull_request_thread": {
      const config = readConfig();
      assertCommentPostingAllowed(config);
      const repository = asString(args.repository);
      const pullRequestId = asNumber(args.pullRequestId);
      const threadId = asNumber(args.threadId);
      const parentCommentId = asNumber(args.parentCommentId);
      const title = asString(args.title);
      const text = asString(args.text);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!pullRequestId || pullRequestId < 1) {
        throw new Error("pullRequestId måste vara ett positivt tal.");
      }
      if (!threadId || threadId < 1) {
        throw new Error("threadId måste vara ett positivt tal.");
      }
      if (!title || !text) {
        throw new Error("title och text är obligatoriska.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const response = await replyPullRequestThread(
        config,
        resolvedProject,
        repository,
        pullRequestId,
        threadId,
        title,
        text,
        parentCommentId,
      );

      return toTextResult({
        action: "replied",
        project: resolvedProject,
        repository,
        pullRequestId,
        threadId,
        comment: mapPullRequestComment(response),
      });
    }

    case "ado_get_file_content": {
      const config = readConfig();
      const repository = asString(args.repository);
      const filePath = asString(args.filePath);
      const version = asString(args.version);
      const versionType = (asString(args.versionType) ?? "branch") as "branch" | "commit" | "tag";

      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!filePath) {
        throw new Error("filePath är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const fileData = await getFileContent(config, resolvedProject, repository, filePath, version, versionType);

      return toTextResult({
        project: resolvedProject,
        repository,
        ...fileData,
      });
    }

    case "ado_list_branches": {
      const config = readConfig();
      const repository = asString(args.repository);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const branches = await listBranches(config, resolvedProject, repository);

      return toTextResult({
        project: resolvedProject,
        repository,
        count: branches.length,
        branches,
      });
    }

    case "ado_list_commits": {
      const config = readConfig();
      const repository = asString(args.repository);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const commits = await listCommits(config, resolvedProject, repository, {
        top: asNumber(args.top) ?? 25,
        branch: asString(args.branch),
        author: asString(args.author),
      });

      return toTextResult({
        project: resolvedProject,
        repository,
        count: commits.length,
        commits: commits.map((commit) => ({
          commitId: commit.commitId,
          comment: commit.comment,
          author: commit.author,
          committer: commit.committer,
          remoteUrl: commit.remoteUrl,
          url: commit.url,
        })),
      });
    }

    case "ado_get_commit_diff": {
      const config = readConfig();
      const repository = asString(args.repository);
      const commitId = asString(args.commitId);
      if (!repository) {
        throw new Error("repository är obligatorisk.");
      }
      if (!commitId) {
        throw new Error("commitId är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const maxFiles = Math.min(asNumber(args.maxFiles) ?? 20, 100);
      const maxPatchLines = Math.min(asNumber(args.maxPatchLines) ?? 400, 2000);
      const commit = await getCommit(config, resolvedProject, repository, commitId);
      const commitChanges = await getCommitChanges(config, resolvedProject, repository, commitId, asNumber(args.top) ?? 200);
      const parentCommitId = commit.parents?.[0];
      const files = await buildReviewDiffFiles(
        config,
        resolvedProject,
        repository,
        commitChanges.changes ?? commit.changes ?? [],
        parentCommitId,
        commitId,
        maxFiles,
        maxPatchLines,
      );

      return toTextResult({
        project: resolvedProject,
        repository,
        commit: {
          commitId: commit.commitId,
          comment: commit.comment,
          author: commit.author,
          committer: commit.committer,
          parents: commit.parents ?? [],
          remoteUrl: commit.remoteUrl,
          url: commit.url,
          changeCounts: commitChanges.changeCounts ?? commit.changeCounts ?? {},
        },
        files,
      });
    }

    case "ado_query_wiql": {
      const config = readConfig();
      const query = asString(args.query);
      if (!query) {
        throw new Error("query är obligatorisk.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const response = await queryWiql(config, resolvedProject, query);

      return toTextResult({
        project: resolvedProject,
        queryType: response.queryType,
        queryResultType: response.queryResultType,
        asOf: response.asOf,
        columns: (response.columns ?? []).map((column) => ({
          name: column.name,
          referenceName: column.referenceName,
        })),
        workItemIds: (response.workItems ?? []).map((workItem) => workItem.id),
      });
    }

    case "ado_search_work_items": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const workItems = await searchWorkItems(config, resolvedProject, {
        text: asString(args.text),
        state: asString(args.state),
        workItemType: asString(args.workItemType),
        assignedTo: asString(args.assignedTo),
        top: asNumber(args.top) ?? 25,
      });

      return toTextResult({
        project: resolvedProject,
        count: workItems.length,
        workItems,
      });
    }

    case "ado_get_work_items": {
      const config = readConfig();
      const ids = asNumberArray(args.ids);
      if (!ids || ids.length === 0) {
        throw new Error("ids måste innehålla minst ett work item-id.");
      }

      const fields = asStringArray(args.fields);
      const expand = asString(args.expand);
      const workItems = await getWorkItems(config, ids, fields, expand);

      return toTextResult({
        count: workItems.length,
        workItems: workItems.map((workItem) => mapWorkItem(workItem, expand === "relations" || expand === "all")),
      });
    }

    case "ado_get_work_item_history": {
      const config = readConfig();
      const workItemId = asNumber(args.workItemId);
      if (!workItemId || workItemId < 1) {
        throw new Error("workItemId måste vara ett positivt tal.");
      }

      const revisions = await getWorkItemHistory(config, workItemId, asNumber(args.top) ?? 20);

      return toTextResult({
        workItemId,
        count: revisions.length,
        revisions: revisions.map((rev) => ({
          rev: rev.rev,
          revisedBy: rev.revisedBy?.displayName ?? rev.revisedBy?.uniqueName,
          revisedDate: rev.revisedDate,
          fields: rev.fields,
        })),
      });
    }

    case "ado_get_work_item_code_links": {
      const config = readConfig();
      const workItemId = asNumber(args.workItemId);
      if (!workItemId || workItemId < 1) {
        throw new Error("workItemId måste vara ett positivt tal.");
      }

      const resolvedProject = ensureProject(asString(args.project), config);
      const links = await getWorkItemCodeLinks(
        config,
        resolvedProject,
        workItemId,
        args.includeActivePullRequests === true,
      );

      return toTextResult(links);
    }

    case "ado_list_builds": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const definitionIds = asNumberArray(args.definitionIds);
      const builds = await listBuilds(config, resolvedProject, {
        top: asNumber(args.top) ?? 25,
        branchName: asString(args.branchName),
        statusFilter: asString(args.statusFilter),
        definitionIds,
      });

      return toTextResult({
        project: resolvedProject,
        count: builds.length,
        builds: builds.map((build) => ({
          id: build.id,
          buildNumber: build.buildNumber,
          status: build.status,
          result: build.result,
          sourceBranch: build.sourceBranch,
          queueTime: build.queueTime,
          startTime: build.startTime,
          finishTime: build.finishTime,
          definition: build.definition?.name,
          requestedFor: build.requestedFor?.displayName,
        })),
      });
    }

    case "ado_get_build_log": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const buildId = asNumber(args.buildId);
      const logId = asNumber(args.logId);

      if (!buildId || buildId < 1) {
        throw new Error("buildId måste vara ett positivt tal.");
      }

      if (logId) {
        const logData = await getBuildLog(
          config,
          resolvedProject,
          buildId,
          logId,
          asNumber(args.maxLines) ?? 500,
        );
        return toTextResult({
          project: resolvedProject,
          ...logData,
        });
      }

      const [build, timeline] = await Promise.all([
        getBuild(config, resolvedProject, buildId),
        getBuildTimeline(config, resolvedProject, buildId).catch(() => ({ records: [] })),
      ]);

      const records = (timeline.records ?? []).map((rec) => ({
        id: rec.id,
        name: rec.name,
        type: rec.type,
        state: rec.state,
        result: rec.result,
        errorCount: rec.errorCount,
        warningCount: rec.warningCount,
        logId: rec.log?.id,
        issues: rec.issues,
      }));

      return toTextResult({
        project: resolvedProject,
        buildId,
        buildNumber: build.buildNumber,
        status: build.status,
        result: build.result,
        records,
      });
    }

    case "ado_list_work_item_comments": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const workItemId = asNumber(args.workItemId);
      if (!workItemId || workItemId < 1) {
        throw new Error("workItemId måste vara ett positivt tal.");
      }

      const response = await listWorkItemComments(
        config,
        resolvedProject,
        workItemId,
        asNumber(args.top) ?? 50,
        args.includeDeleted === true,
      );

      return toTextResult({
        project: resolvedProject,
        workItemId,
        totalCount: response.totalCount ?? response.count ?? response.comments?.length ?? 0,
        comments: (response.comments ?? []).map(mapComment),
      });
    }

    case "ado_add_work_item_comment": {
      const config = readConfig();
      assertCommentPostingAllowed(config);
      const resolvedProject = ensureProject(asString(args.project), config);
      const workItemId = asNumber(args.workItemId);
      if (!workItemId || workItemId < 1) {
        throw new Error("workItemId måste vara ett positivt tal.");
      }

      const title = asString(args.title);
      const text = asString(args.text);
      if (!title || !text) {
        throw new Error("title och text är obligatoriska.");
      }

      const response = await addWorkItemComment(config, resolvedProject, workItemId, title, text);

      return toTextResult({
        action: "created",
        project: resolvedProject,
        comment: mapComment(response),
      });
    }

    case "ado_update_work_item_comment": {
      const config = readConfig();
      assertCommentPostingAllowed(config);
      const resolvedProject = ensureProject(asString(args.project), config);
      const workItemId = asNumber(args.workItemId);
      const commentId = asNumber(args.commentId);
      if (!workItemId || workItemId < 1) {
        throw new Error("workItemId måste vara ett positivt tal.");
      }
      if (!commentId || commentId < 1) {
        throw new Error("commentId måste vara ett positivt tal.");
      }

      const title = asString(args.title);
      const text = asString(args.text);
      if (!title || !text) {
        throw new Error("title och text är obligatoriska.");
      }

      const response = await updateWorkItemComment(config, resolvedProject, workItemId, commentId, title, text);

      return toTextResult({
        action: "updated",
        project: resolvedProject,
        comment: mapComment(response),
      });
    }

    case "ado_list_test_plans": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const plans = await listTestPlans(config, resolvedProject, {
        filterActivePlans: args.filterActivePlans === true ? true : undefined,
        owner: asString(args.owner),
        top: asNumber(args.top) ?? 50,
      });

      return toTextResult({
        project: resolvedProject,
        count: plans.length,
        testPlans: plans.map(mapTestPlan),
      });
    }

    case "ado_list_test_suites": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const planId = asNumber(args.planId);
      if (!planId || planId < 1) {
        throw new Error("planId måste vara ett positivt tal.");
      }

      const asTreeView = args.asTreeView !== false;
      const suites = await listTestSuites(config, resolvedProject, planId, { asTreeView });

      return toTextResult({
        project: resolvedProject,
        planId,
        asTreeView,
        count: suites.length,
        suites: suites.map(mapTestSuite),
      });
    }

    case "ado_list_test_points": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const planId = asNumber(args.planId);
      const suiteId = asNumber(args.suiteId);
      if (!planId || planId < 1) {
        throw new Error("planId måste vara ett positivt tal.");
      }
      if (args.suiteId !== undefined && (!suiteId || suiteId < 1)) {
        throw new Error("suiteId måste vara ett positivt tal.");
      }

      const result = await listPlanTestPoints(config, resolvedProject, planId, {
        suiteId,
        includeChildSuites: args.includeChildSuites === true,
        outcome: asString(args.outcome),
        onlyNotPassed: args.onlyNotPassed === true,
        excludeOutcomes: asStringArray(args.excludeOutcomes),
        state: asString(args.state),
        configuration: asString(args.configuration),
        testCaseId: asNumber(args.testCaseId),
        configurationId: asNumber(args.configurationId),
        top: asNumber(args.top) ?? 100,
      });

      return toTextResult({
        project: resolvedProject,
        planId,
        suiteId: suiteId ?? null,
        ...result,
      });
    }

    case "ado_list_test_cases": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const planId = asNumber(args.planId);
      const suiteId = asNumber(args.suiteId);
      if (!planId || planId < 1) {
        throw new Error("planId måste vara ett positivt tal.");
      }
      if (!suiteId || suiteId < 1) {
        throw new Error("suiteId måste vara ett positivt tal.");
      }

      const includeSteps = args.includeSteps !== false;
      const testCases = await listSuiteTestCases(config, resolvedProject, planId, suiteId, {
        testCaseIds: asNumberArray(args.testCaseIds),
        top: asNumber(args.top) ?? 100,
      });

      return toTextResult({
        project: resolvedProject,
        planId,
        suiteId,
        count: testCases.length,
        testCases: testCases.map((tc) => mapSuiteTestCase(tc, includeSteps)),
      });
    }

    case "ado_get_test_run_results": {
      const config = readConfig();
      const resolvedProject = ensureProject(asString(args.project), config);
      const runId = asNumber(args.runId);
      const resultId = asNumber(args.resultId);
      if (!runId || runId < 1) {
        throw new Error("runId måste vara ett positivt tal.");
      }
      if (args.resultId !== undefined && (!resultId || resultId < 1)) {
        throw new Error("resultId måste vara ett positivt tal.");
      }

      const results = await getTestRunResults(
        config,
        resolvedProject,
        runId,
        resultId,
        asNumber(args.top) ?? 100,
      );

      return toTextResult({
        project: resolvedProject,
        runId,
        count: results.length,
        results: results.map(mapTestRunResult),
      });
    }

    default:
      throw new Error(`Okänt verktyg: ${name}`);
  }
}
