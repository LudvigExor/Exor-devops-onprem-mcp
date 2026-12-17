import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export type ServerConfig = {
  baseUrl: string;
  apiVersion: string;
  commentsApiVersion: string;
  defaultProject?: string;
  authHeader?: string;
  authMode: "header" | "pat" | "basic" | "windows" | "anonymous";
  useDefaultCredentials: boolean;
  requestTimeoutMs?: number;
  allowPostingComments?: boolean;
};

export type LocalConfigServerEntry = {
  type?: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  automaticCodeReviewPR?: boolean;
  automaticCodeReviewPRCommand?: string;
};

export type LocalPluginSettingsEntry = {
  allowPostingComments?: boolean;
  /** @deprecated Use allowPostingComments. A false value continues to block writes. */
  AllowPostingComments?: boolean;
  automaticCodeReviewPR?: boolean;
  automaticCodeReviewPRCommand?: string;
};

export type LocalConfigFile = {
  servers?: Record<string, LocalConfigServerEntry>;
  mcpServers?: Record<string, LocalConfigServerEntry>;
  pluginSettings?: Record<string, LocalPluginSettingsEntry>;
  plugins?: Record<string, LocalPluginSettingsEntry>;
  inputs?: unknown[];
  [key: string]: unknown;
};

export type LocalAutomationSettings = {
  automaticCodeReviewPR: boolean;
  automaticCodeReviewPRCommand?: string;
  serverName?: string;
  configFilePath?: string;
  env: Record<string, string>;
};

export type SetupCommandOptions = {
  repoRoot: string;
  serverName: string;
  baseUrl: string;
  defaultProject?: string;
  apiVersion: string;
  commentsApiVersion: string;
  useDefaultCredentials: boolean;
  pat?: string;
  basicUsername?: string;
  basicPassword?: string;
  authHeader?: string;
  writeUserConfig: boolean;
};

export type QueryValue = string | number | boolean | undefined;
export type QueryParams = Record<string, QueryValue>;

export type CollectionListResponse<T> = {
  count?: number;
  value?: T[];
};

export type ProjectResponse = {
  id: string;
  name: string;
  description?: string;
  state?: string;
  visibility?: string;
  lastUpdateTime?: string;
};

export type RepositoryResponse = {
  id: string;
  name: string;
  defaultBranch?: string;
  size?: number;
  remoteUrl?: string;
  webUrl?: string;
};

export type PullRequestResponse = {
  pullRequestId: number;
  title: string;
  description?: string;
  status?: string;
  isDraft?: boolean;
  mergeStatus?: string;
  creationDate?: string;
  closedDate?: string;
  sourceRefName?: string;
  targetRefName?: string;
  repository?: {
    id?: string;
    name?: string;
    url?: string;
  };
  lastMergeSourceCommit?: {
    commitId?: string;
    url?: string;
  };
  lastMergeTargetCommit?: {
    commitId?: string;
    url?: string;
  };
  lastMergeCommit?: {
    commitId?: string;
    url?: string;
  };
  createdBy?: {
    displayName?: string;
    uniqueName?: string;
  };
  reviewers?: Array<{
    displayName?: string;
    vote?: number;
  }>;
  url?: string;
};

export type GitUserDateResponse = {
  name?: string;
  email?: string;
  date?: string;
};

export type PullRequestCommitResponse = {
  commitId?: string;
  comment?: string;
  author?: GitUserDateResponse;
  committer?: GitUserDateResponse;
  parents?: string[];
  remoteUrl?: string;
  url?: string;
  changeCounts?: Record<string, number>;
};

export type CommentAuthorResponse = {
  id?: string;
  displayName?: string;
  uniqueName?: string;
};

export type GitCommitResponse = PullRequestCommitResponse & {
  push?: {
    pushId?: number;
    date?: string;
    pushedBy?: CommentAuthorResponse;
  };
  changes?: GitDiffChangeResponse[];
};

export type WiqlResponse = {
  queryType?: string;
  queryResultType?: string;
  asOf?: string;
  columns?: Array<{ name?: string; referenceName?: string }>;
  workItems?: Array<{ id: number; url?: string }>;
};

export type PullRequestWorkItemRefResponse = {
  id?: number;
  url?: string;
};

export type WorkItemResponse = {
  id: number;
  rev?: number;
  fields?: Record<string, unknown>;
  relations?: WorkItemRelationResponse[];
  url?: string;
};

export type WorkItemRelationResponse = {
  rel?: string;
  url?: string;
  attributes?: {
    name?: string;
    [key: string]: unknown;
  };
};

export type WorkItemUpdateRevision = {
  rev?: number;
  revisedBy?: CommentAuthorResponse;
  revisedDate?: string;
  fields?: Record<string, unknown>;
  id?: number;
};

export type BuildResponse = {
  id: number;
  buildNumber?: string;
  status?: string;
  result?: string;
  sourceBranch?: string;
  queueTime?: string;
  startTime?: string;
  finishTime?: string;
  definition?: {
    id?: number;
    name?: string;
  };
  requestedFor?: {
    displayName?: string;
  };
};

export type BuildTimelineRecordResponse = {
  id?: string;
  parentId?: string;
  type?: string;
  name?: string;
  startTime?: string;
  finishTime?: string;
  state?: string;
  result?: string;
  warningCount?: number;
  errorCount?: number;
  log?: {
    id?: number;
    type?: string;
    url?: string;
  };
  issues?: Array<{
    type?: string;
    category?: string;
    message?: string;
  }>;
};

export type BuildTimelineResponse = {
  id?: string;
  changeId?: number;
  records?: BuildTimelineRecordResponse[];
};

export type CommentResponse = {
  workItemId?: number;
  commentId?: number;
  id?: number;
  version?: number;
  text?: string;
  isDeleted?: boolean;
  createdDate?: string;
  modifiedDate?: string;
  createdBy?: CommentAuthorResponse;
  modifiedBy?: CommentAuthorResponse;
};

export type CommentListResponse = {
  totalCount?: number;
  count?: number;
  comments?: CommentResponse[];
};

export type GitDiffItemResponse = {
  path?: string;
  isFolder?: boolean;
  gitObjectType?: string;
  commitId?: string;
  url?: string;
};

export type GitDiffChangeResponse = {
  changeType?: string;
  originalPath?: string;
  item?: GitDiffItemResponse;
};

export type GitCommitDiffsResponse = {
  allChangesIncluded?: boolean;
  changeCounts?: Record<string, number>;
  changes?: GitDiffChangeResponse[];
  commonCommit?: string;
  aheadCount?: number;
  behindCount?: number;
};

export type GitCommitChangesResponse = {
  changeCounts?: Record<string, number>;
  changes?: GitDiffChangeResponse[];
};

export type GitItemContentMetadataResponse = {
  fileName?: string;
  extension?: string;
  contentType?: string;
  encoding?: number;
  isBinary?: boolean;
  isImage?: boolean;
};

export type GitItemResponse = {
  path?: string;
  content?: string;
  contentMetadata?: GitItemContentMetadataResponse;
  gitObjectType?: string;
  isFolder?: boolean;
  commitId?: string;
  objectId?: string;
};

export type GitBranchResponse = {
  name: string;
  objectId: string;
  creator?: CommentAuthorResponse;
  isDefault?: boolean;
};

export type PullRequestCommentResponse = {
  id?: number;
  parentCommentId?: number;
  content?: string;
  publishedDate?: string;
  lastUpdatedDate?: string;
  isDeleted?: boolean;
  commentType?: string | number;
  author?: CommentAuthorResponse;
};

export type PullRequestThreadResponse = {
  id?: number;
  status?: string | number;
  isDeleted?: boolean;
  publishedDate?: string;
  lastUpdatedDate?: string;
  threadContext?: {
    filePath?: string;
  } | null;
  comments?: PullRequestCommentResponse[];
};

export type PullRequestReviewState = {
  lastReviewedSourceCommitId?: string;
  threadId?: number;
  commentId?: number;
  updatedAt?: string;
};

export type AutoReviewStateFile = {
  pullRequests?: Record<string, PullRequestReviewState>;
};

export type PullRequestRelatedWorkItemSummary = {
  id: number;
  title?: string;
  state?: string;
  type?: string;
  assignedTo?: string;
  description?: string;
  acceptanceCriteria?: string;
  reproductionSteps?: string;
};

export type TestPlanReference = {
  id: number;
  name?: string;
};

export type TestSuiteReference = {
  id: number;
  name?: string;
};

export type TestConfigurationReference = {
  id: number;
  name?: string;
};

export type TestPlanResponse = {
  id: number;
  name: string;
  description?: string;
  areaPath?: string;
  iteration?: string;
  state?: string;
  revision?: number;
  startDate?: string;
  endDate?: string;
  owner?: CommentAuthorResponse | null;
  rootSuite?: TestSuiteReference;
  buildDefinition?: {
    id?: number;
    name?: string;
  };
  project?: ProjectResponse;
};

export type TestSuiteResponse = {
  id: number;
  name: string;
  suiteType?: string;
  revision?: number;
  plan?: TestPlanReference;
  parentSuite?: TestSuiteReference;
  requirementId?: number;
  queryString?: string;
  hasChildren?: boolean;
  children?: TestSuiteResponse[];
  inheritDefaultConfigurations?: boolean;
  defaultConfigurations?: TestConfigurationReference[];
  lastUpdatedDate?: string;
  lastUpdatedBy?: CommentAuthorResponse;
};

export type TestPointResultsResponse = {
  state?: string;
  outcome?: string;
  lastResultState?: string;
  lastTestRunId?: number;
  lastResultId?: number;
  lastRunBuildNumber?: string;
  lastResolutionStateId?: number;
  lastResultDetails?: {
    duration?: number;
    dateCompleted?: string;
    runBy?: CommentAuthorResponse;
  };
};

export type TestPointResponse = {
  id: number;
  tester?: CommentAuthorResponse | null;
  configuration?: TestConfigurationReference;
  isAutomated?: boolean;
  isActive?: boolean;
  testPlan?: TestPlanReference;
  testSuite?: TestSuiteReference;
  lastUpdatedDate?: string;
  lastUpdatedBy?: CommentAuthorResponse;
  lastResetToActive?: string;
  results?: TestPointResultsResponse;
  testCaseReference?: {
    id: number;
    name?: string;
    state?: string;
    assignedTo?: CommentAuthorResponse;
  };
};

export type TestCasePointAssignment = {
  id?: number;
  configurationName?: string;
  configurationId?: number;
  tester?: CommentAuthorResponse | null;
};

export type SuiteTestCaseResponse = {
  workItem?: {
    id: number;
    name?: string;
    workItemFields?: Array<Record<string, unknown>> | Record<string, unknown>;
  };
  pointAssignments?: TestCasePointAssignment[];
  order?: number;
};

export type ParsedTestStep = {
  stepNumber: number;
  id?: string;
  type?: string;
  action: string;
  expectedResult?: string;
  sharedStepId?: number;
};

export type TestRunResultResponse = {
  id: number;
  testCaseTitle?: string;
  outcome?: string;
  state?: string;
  priority?: number;
  errorMessage?: string;
  comment?: string;
  failureType?: string;
  resolutionState?: string;
  durationInMs?: number;
  startedDate?: string;
  completedDate?: string;
  runBy?: CommentAuthorResponse;
  testCase?: {
    id?: string;
    name?: string;
  };
  testPoint?: {
    id?: string;
  };
  testRun?: {
    id?: string;
    name?: string;
  };
};
