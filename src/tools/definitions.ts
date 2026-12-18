import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export const tools: Tool[] = [
  {
    name: "ado_connection_info",
    description: "Inspect effective Azure DevOps connection, project, auth and comment-writing permissions. Check commentWriteEnabled and pullRequestCommentWriteEnabled before posting.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_projects",
    description: "List accessible projects in the Azure DevOps collection.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_repositories",
    description: "List Git repositories in an Azure DevOps project.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_pull_requests",
    description: "List pull requests in an Azure DevOps repository.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        status: {
          type: "string",
          enum: ["active", "completed", "abandoned", "all"],
          description: "Filter by status (default active).",
        },
        sourceRefName: {
          type: "string",
          description: "Optional source branch filter, e.g. refs/heads/feature/x.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 100,
        },
      },
      required: ["repository"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_pull_request",
    description: "Get detailed pull request metadata including reviewer votes and linked work items.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_pull_request_work_items",
    description: "List work items explicitly linked to a pull request with titles and acceptance criteria.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_pull_request_commits",
    description: "List commits belonging to a pull request.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 200,
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_pull_request_diff",
    description: "Get file changes and unified diff patches for a pull request.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        top: {
          type: "number",
          description: "Max number of change metadata entries to fetch from Azure DevOps (default 200).",
        },
        maxFiles: {
          type: "number",
          description: "Max number of text files to fetch and include unified diffs for (default 20, max 100).",
        },
        maxPatchLines: {
          type: "number",
          description: "Max patch lines per file before truncation (default 400, max 2000).",
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_pull_request_changes",
    description: "Quickly list all changed files and change types in a pull request without downloading full diff patches.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        top: {
          type: "number",
          description: "Max changes to fetch (default 200).",
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_pull_request_file_diff",
    description: "Fetch the unified diff patch for a single specific file in a pull request.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        filePath: {
          type: "string",
          description: "File path in repository (e.g. /src/utils/auth.ts).",
        },
        maxPatchLines: {
          type: "number",
          description: "Max lines in patch before truncation (default 1000).",
        },
      },
      required: ["repository", "pullRequestId", "filePath"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_pull_request_threads",
    description: "List comment threads for a pull request.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
      },
      required: ["repository", "pullRequestId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_add_pull_request_comment",
    description: "Preferred tool for posting a new PR review when requested and comment writing is enabled. Automatically adds the AI-generated prefix and defaults the title to 'Kodgranskning av AI'. Do not post via another tool or direct API if this tool is disabled or fails.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        title: {
          type: "string",
          description: "Title row shown below the AI-generated comment prefix (default 'Kodgranskning av AI').",
        },
        text: {
          type: "string",
          description: "The review comment text in markdown.",
        },
      },
      required: ["repository", "pullRequestId", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_update_pull_request_comment",
    description: "Preferred tool for updating an existing AI-generated PR review when requested and comment writing is enabled. Automatically adds the AI prefix; only AI-formatted comments can be updated. Do not bypass a disabled or failed tool.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        threadId: {
          type: "number",
          minimum: 1,
        },
        commentId: {
          type: "number",
          minimum: 1,
        },
        title: {
          type: "string",
          description: "Title row shown below the AI-generated comment prefix (default 'Kodgranskning av AI').",
        },
        text: {
          type: "string",
          description: "Updated review text in markdown.",
        },
      },
      required: ["repository", "pullRequestId", "threadId", "commentId", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_reply_pull_request_thread",
    description: "Preferred tool for replying to a PR thread when requested and comment writing is enabled. Automatically adds the AI-generated prefix. Do not bypass a disabled or failed tool.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        pullRequestId: {
          type: "number",
          minimum: 1,
        },
        threadId: {
          type: "number",
          minimum: 1,
        },
        parentCommentId: {
          type: "number",
          description: "Optional parent comment id in the thread.",
        },
        title: {
          type: "string",
          description: "Title row shown below the AI-generated comment prefix.",
        },
        text: {
          type: "string",
          description: "Reply text in markdown.",
        },
      },
      required: ["repository", "pullRequestId", "threadId", "title", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_file_content",
    description: "Read the content of a file from a Git repository at a specific branch, commit or tag.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        filePath: {
          type: "string",
          description: "File path in repository (e.g. /src/index.ts or appsettings.json).",
        },
        version: {
          type: "string",
          description: "Optional branch name, commit sha or tag (defaults to default branch).",
        },
        versionType: {
          type: "string",
          enum: ["branch", "commit", "tag"],
          description: "Version type (default branch).",
        },
      },
      required: ["repository", "filePath"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_branches",
    description: "List branches in a Git repository.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
      },
      required: ["repository"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_commits",
    description: "List recent commits in a Git repository with optional branch and author filters.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        branch: {
          type: "string",
          description: "Optional branch name filter.",
        },
        author: {
          type: "string",
          description: "Optional author filter.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 100,
        },
      },
      required: ["repository"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_commit_diff",
    description: "Get changes and file patches introduced by a specific commit.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        repository: {
          type: "string",
          description: "Repository name or id.",
        },
        commitId: {
          type: "string",
          description: "Full or short commit id.",
        },
        top: {
          type: "number",
          description: "Max number of change metadata entries to inspect (default 200).",
        },
        maxFiles: {
          type: "number",
          description: "Max number of text files to fetch and include unified diffs for (default 20, max 100).",
        },
        maxPatchLines: {
          type: "number",
          description: "Max patch lines per file before truncation (default 400, max 2000).",
        },
      },
      required: ["repository", "commitId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_query_wiql",
    description: "Run a read-only WIQL query and return matching work item ids.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        query: {
          type: "string",
          description: "A WIQL query string.",
        },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_search_work_items",
    description: "Search for work items in a project by text keywords, state, assignedTo, or type without writing raw WIQL.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        text: {
          type: "string",
          description: "Free-text keywords to search in title and description.",
        },
        state: {
          type: "string",
          description: "Optional state filter (e.g. Active, Resolved, Closed).",
        },
        workItemType: {
          type: "string",
          description: "Optional work item type (e.g. Bug, User Story, Task).",
        },
        assignedTo: {
          type: "string",
          description: "Optional name of assigned user.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 100,
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_work_items",
    description: "Fetch work items in batch by ids from Azure DevOps Server.",
    inputSchema: {
      type: "object",
      properties: {
        ids: {
          type: "array",
          items: {
            type: "number",
          },
          minItems: 1,
          maxItems: 200,
        },
        fields: {
          type: "array",
          items: {
            type: "string",
          },
        },
        expand: {
          type: "string",
          enum: ["none", "relations", "fields", "links", "all"],
          description: "Optional work item expand mode. Use 'relations' or 'all' to include linked artifacts.",
        },
      },
      required: ["ids"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_work_item_history",
    description: "Get revisions and history for a work item to inspect who changed what and when.",
    inputSchema: {
      type: "object",
      properties: {
        workItemId: {
          type: "number",
          minimum: 1,
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 50,
          description: "Number of revisions to return (default 20).",
        },
      },
      required: ["workItemId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_work_item_code_links",
    description: "Resolve code associated with a work item with deduplicated completed PRs and commit links.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        workItemId: {
          type: "number",
          minimum: 1,
        },
        includeActivePullRequests: {
          type: "boolean",
          description: "Include active pull requests in addition to completed ones (default false).",
        },
      },
      required: ["workItemId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_builds",
    description: "List recent build runs in an Azure DevOps project.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 100,
        },
        branchName: {
          type: "string",
          description: "Optional branch filter, e.g. refs/heads/main.",
        },
        statusFilter: {
          type: "string",
          enum: ["all", "cancelling", "completed", "inProgress", "none", "notStarted"],
        },
        definitionIds: {
          type: "array",
          items: {
            type: "number",
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_build_log",
    description: "Fetch error logs or timeline from a build to diagnose CI/CD failures.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        buildId: {
          type: "number",
          minimum: 1,
        },
        logId: {
          type: "number",
          description: "Optional specific log id. If omitted, the build timeline issues and logs are listed.",
        },
        maxLines: {
          type: "number",
          description: "Max lines of log to return (default 500).",
        },
      },
      required: ["buildId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_work_item_comments",
    description: "List comments for a work item in Azure DevOps Server.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        workItemId: {
          type: "number",
          minimum: 1,
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 200,
        },
        includeDeleted: {
          type: "boolean",
        },
      },
      required: ["workItemId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_add_work_item_comment",
    description: "Preferred tool for posting a work item comment when requested and comment writing is enabled. Automatically adds the AI-generated prefix. Do not post via another tool or direct API if this tool is disabled or fails.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        workItemId: {
          type: "number",
          minimum: 1,
        },
        title: {
          type: "string",
          description: "Comment title shown below the AI-generated comment prefix.",
        },
        text: {
          type: "string",
          description: "Comment body text.",
        },
      },
      required: ["workItemId", "title", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_update_work_item_comment",
    description: "Preferred tool for updating an existing AI-generated work item comment when requested and comment writing is enabled. Automatically adds the AI-generated prefix. Do not bypass a disabled or failed tool.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        workItemId: {
          type: "number",
          minimum: 1,
        },
        commentId: {
          type: "number",
          minimum: 1,
        },
        title: {
          type: "string",
          description: "Comment title shown below the AI-generated comment prefix.",
        },
        text: {
          type: "string",
          description: "Updated comment body text.",
        },
      },
      required: ["workItemId", "commentId", "title", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_test_plans",
    description: "List test plans in an Azure DevOps project.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        filterActivePlans: {
          type: "boolean",
          description: "If true, only return active test plans.",
        },
        owner: {
          type: "string",
          description: "Optional owner display name or unique name filter.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 200,
          description: "Max number of test plans to return (default 50).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_test_suites",
    description: "List test suites in an Azure DevOps test plan (as a nested tree or flat list).",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        planId: {
          type: "number",
          minimum: 1,
          description: "Test plan id.",
        },
        asTreeView: {
          type: "boolean",
          description: "Return suites as a nested hierarchy (default true).",
        },
      },
      required: ["planId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_test_points",
    description:
      "List test points and their outcomes (passed, failed, blocked, notApplicable, unspecified, etc.) for a test plan or suite, with summary counts and filtering.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        planId: {
          type: "number",
          minimum: 1,
          description: "Test plan id.",
        },
        suiteId: {
          type: "number",
          minimum: 1,
          description: "Optional test suite id. If omitted, collects test points across all suites in the plan.",
        },
        includeChildSuites: {
          type: "boolean",
          description: "When suiteId is set, also include test points from all descendant suites (default false).",
        },
        outcome: {
          type: "string",
          description: "Optional exact outcome filter (e.g. passed, failed, blocked, notApplicable, unspecified, paused, inProgress).",
        },
        onlyNotPassed: {
          type: "boolean",
          description: "If true, exclude test points with outcome 'passed' (default false).",
        },
        excludeOutcomes: {
          type: "array",
          items: {
            type: "string",
          },
          description: "Optional list of outcomes to exclude (e.g. ['passed', 'notApplicable']).",
        },
        state: {
          type: "string",
          description: "Optional point state filter (e.g. ready, completed, inProgress, notReady).",
        },
        configuration: {
          type: "string",
          description: "Optional configuration name filter (case-insensitive substring match).",
        },
        testCaseId: {
          type: "number",
          minimum: 1,
          description: "Optional test case work item id filter.",
        },
        configurationId: {
          type: "number",
          minimum: 1,
          description: "Optional configuration id filter.",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 500,
          description: "Max number of test points to return (default 100).",
        },
      },
      required: ["planId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_list_test_cases",
    description: "List test cases in a test suite with parsed test steps, expected results, priority and point assignments.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        planId: {
          type: "number",
          minimum: 1,
          description: "Test plan id.",
        },
        suiteId: {
          type: "number",
          minimum: 1,
          description: "Test suite id.",
        },
        testCaseIds: {
          type: "array",
          items: {
            type: "number",
          },
          description: "Optional list of specific test case ids to filter.",
        },
        includeSteps: {
          type: "boolean",
          description: "Include parsed action and expected result steps from Microsoft.VSTS.TCM.Steps (default true).",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 200,
          description: "Max number of test cases to return (default 100).",
        },
      },
      required: ["planId", "suiteId"],
      additionalProperties: false,
    },
  },
  {
    name: "ado_get_test_run_results",
    description: "Get detailed test results (outcome, errorMessage, comment, duration, runBy) for a test run or a specific result id.",
    inputSchema: {
      type: "object",
      properties: {
        project: {
          type: "string",
          description: "Optional project name. Falls back to ADO_DEFAULT_PROJECT.",
        },
        runId: {
          type: "number",
          minimum: 1,
          description: "Test run id (e.g. lastTestRunId from a test point).",
        },
        resultId: {
          type: "number",
          minimum: 1,
          description: "Optional specific test result id (e.g. lastResultId from a test point).",
        },
        top: {
          type: "number",
          minimum: 1,
          maximum: 200,
          description: "Max number of results to return when resultId is omitted (default 100).",
        },
      },
      required: ["runId"],
      additionalProperties: false,
    },
  },
];
