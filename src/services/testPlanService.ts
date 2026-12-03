import { adoRequest } from "../client/adoClient.js";
import type {
  CollectionListResponse,
  CommentAuthorResponse,
  ParsedTestStep,
  ServerConfig,
  SuiteTestCaseResponse,
  TestPlanResponse,
  TestPointResponse,
  TestRunResultResponse,
  TestSuiteResponse,
} from "../types/index.js";
import { encodePathSegment } from "../utils/text.js";
import { pLimit } from "../utils/throttle.js";
import { sanitizeWorkItemText } from "./workItemService.js";

const EMPTY_GUID = "00000000-0000-0000-0000-000000000000";

function normalizeIdentity(identity: CommentAuthorResponse | null | undefined): string | undefined {
  if (!identity) {
    return undefined;
  }

  if (identity.id === EMPTY_GUID && !identity.displayName && !identity.uniqueName) {
    return undefined;
  }

  return identity.displayName?.trim() || identity.uniqueName?.trim() || undefined;
}

function normalizeOptionalDate(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  if (value.startsWith("0001-01-01") || value.startsWith("1900-01-01")) {
    return undefined;
  }

  return value;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function extractXmlAttribute(attributes: string, name: string): string | undefined {
  const match = new RegExp(`\\b${name}=["']([^"']*)["']`, "i").exec(attributes);
  return match?.[1];
}

/**
 * Parses Azure DevOps Test Case `Microsoft.VSTS.TCM.Steps` XML into readable steps.
 */
export function parseTestStepsXml(stepsXml: string | undefined): ParsedTestStep[] {
  if (!stepsXml || !stepsXml.trim()) {
    return [];
  }

  const steps: ParsedTestStep[] = [];
  const tokenRegex = /<step\b([^>]*)>([\s\S]*?)<\/step>|<compref\b([^>]*?)(?:\/>|>([\s\S]*?)<\/compref>)/gi;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(stepsXml)) !== null) {
    if (match[1] !== undefined) {
      const attrs = match[1];
      const body = match[2] ?? "";
      const paramMatches = [...body.matchAll(/<parameterizedString\b[^>]*>([\s\S]*?)<\/parameterizedString>/gi)];
      const rawAction = paramMatches[0]?.[1] ?? "";
      const rawExpected = paramMatches[1]?.[1] ?? "";

      const action = sanitizeWorkItemText(decodeXmlEntities(decodeXmlEntities(rawAction)), 2000)?.trim() ?? "";
      const expectedResultRaw = sanitizeWorkItemText(decodeXmlEntities(decodeXmlEntities(rawExpected)), 2000)?.trim();
      const expectedResult = expectedResultRaw && expectedResultRaw.length > 0 ? expectedResultRaw : undefined;

      if (!action && !expectedResult) {
        continue;
      }

      steps.push({
        stepNumber: steps.length + 1,
        id: extractXmlAttribute(attrs, "id"),
        type: extractXmlAttribute(attrs, "type"),
        action,
        expectedResult,
      });
    } else if (match[3] !== undefined) {
      const attrs = match[3];
      const refValue = extractXmlAttribute(attrs, "ref");
      const sharedStepId = refValue ? Number(refValue) : undefined;
      steps.push({
        stepNumber: steps.length + 1,
        id: extractXmlAttribute(attrs, "id"),
        type: "SharedStepRef",
        action: sharedStepId ? `Shared step #${sharedStepId}` : "Shared step",
        sharedStepId: Number.isFinite(sharedStepId) ? sharedStepId : undefined,
      });
    }
  }

  return steps;
}

/**
 * Normalizes `workItemFields` which Azure DevOps `testplan` API returns as an array of single-key objects.
 */
export function extractTestCaseFields(
  workItemFields: Array<Record<string, unknown>> | Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!workItemFields) {
    return {};
  }

  if (!Array.isArray(workItemFields)) {
    return workItemFields;
  }

  const merged: Record<string, unknown> = {};
  for (const entry of workItemFields) {
    if (entry && typeof entry === "object") {
      Object.assign(merged, entry);
    }
  }
  return merged;
}

export function mapTestPlan(plan: TestPlanResponse) {
  return {
    id: plan.id,
    name: plan.name,
    state: plan.state,
    areaPath: plan.areaPath,
    iteration: plan.iteration,
    description: plan.description,
    startDate: normalizeOptionalDate(plan.startDate),
    endDate: normalizeOptionalDate(plan.endDate),
    owner: normalizeIdentity(plan.owner),
    rootSuite: plan.rootSuite
      ? {
          id: plan.rootSuite.id,
          name: plan.rootSuite.name,
        }
      : undefined,
    buildDefinition: plan.buildDefinition?.name
      ? {
          id: plan.buildDefinition.id,
          name: plan.buildDefinition.name,
        }
      : undefined,
  };
}

export function mapTestSuite(suite: TestSuiteResponse): Record<string, unknown> {
  return {
    id: suite.id,
    name: suite.name,
    suiteType: suite.suiteType,
    parentSuiteId: suite.parentSuite?.id,
    parentSuiteName: suite.parentSuite?.name,
    requirementId: suite.requirementId,
    queryString: suite.queryString,
    hasChildren: suite.hasChildren ?? Boolean(suite.children && suite.children.length > 0),
    defaultConfigurations: (suite.defaultConfigurations ?? []).map((cfg) => ({
      id: cfg.id,
      name: cfg.name,
    })),
    lastUpdatedDate: normalizeOptionalDate(suite.lastUpdatedDate),
    children: suite.children ? suite.children.map(mapTestSuite) : undefined,
  };
}

export function mapTestPoint(point: TestPointResponse) {
  const outcome = point.results?.outcome ?? "unspecified";
  const state = point.results?.state ?? "ready";
  return {
    id: point.id,
    testCaseId: point.testCaseReference?.id,
    testCaseName: point.testCaseReference?.name,
    testCaseState: point.testCaseReference?.state,
    suiteId: point.testSuite?.id,
    suiteName: point.testSuite?.name,
    planId: point.testPlan?.id,
    planName: point.testPlan?.name,
    configuration: point.configuration?.name,
    configurationId: point.configuration?.id,
    tester: normalizeIdentity(point.tester),
    isAutomated: point.isAutomated ?? false,
    isActive: point.isActive ?? true,
    state,
    outcome,
    lastResultState: point.results?.lastResultState,
    lastTestRunId: point.results?.lastTestRunId,
    lastResultId: point.results?.lastResultId,
    lastRunBuildNumber: point.results?.lastRunBuildNumber,
    lastCompletedDate: normalizeOptionalDate(point.results?.lastResultDetails?.dateCompleted),
    lastRunBy: normalizeIdentity(point.results?.lastResultDetails?.runBy),
    lastUpdatedDate: normalizeOptionalDate(point.lastUpdatedDate),
  };
}

export function mapSuiteTestCase(testCase: SuiteTestCaseResponse, includeSteps = true) {
  const fields = extractTestCaseFields(testCase.workItem?.workItemFields);
  const stepsXml = typeof fields["Microsoft.VSTS.TCM.Steps"] === "string"
    ? fields["Microsoft.VSTS.TCM.Steps"]
    : undefined;
  const descriptionRaw = typeof fields["System.Description"] === "string"
    ? fields["System.Description"]
    : undefined;

  return {
    id: testCase.workItem?.id,
    name: testCase.workItem?.name ?? (typeof fields["System.Title"] === "string" ? fields["System.Title"] : undefined),
    order: testCase.order,
    state: typeof fields["System.State"] === "string" ? fields["System.State"] : undefined,
    priority: typeof fields["Microsoft.VSTS.Common.Priority"] === "number"
      ? fields["Microsoft.VSTS.Common.Priority"]
      : undefined,
    automationStatus: typeof fields["Microsoft.VSTS.TCM.AutomationStatus"] === "string"
      ? fields["Microsoft.VSTS.TCM.AutomationStatus"]
      : undefined,
    assignedTo: typeof fields["System.AssignedTo"] === "string" ? fields["System.AssignedTo"] : undefined,
    areaPath: typeof fields["System.AreaPath"] === "string" ? fields["System.AreaPath"] : undefined,
    iterationPath: typeof fields["System.IterationPath"] === "string" ? fields["System.IterationPath"] : undefined,
    description: sanitizeWorkItemText(descriptionRaw),
    steps: includeSteps ? parseTestStepsXml(stepsXml) : undefined,
    pointAssignments: (testCase.pointAssignments ?? []).map((assignment) => ({
      pointId: assignment.id,
      configurationId: assignment.configurationId,
      configurationName: assignment.configurationName,
      tester: normalizeIdentity(assignment.tester),
    })),
  };
}

export function mapTestRunResult(result: TestRunResultResponse) {
  return {
    id: result.id,
    testCaseTitle: result.testCaseTitle,
    testCaseId: result.testCase?.id ? Number(result.testCase.id) : undefined,
    testPointId: result.testPoint?.id ? Number(result.testPoint.id) : undefined,
    testRunId: result.testRun?.id ? Number(result.testRun.id) : undefined,
    outcome: result.outcome,
    state: result.state,
    failureType: result.failureType,
    resolutionState: result.resolutionState,
    errorMessage: result.errorMessage,
    comment: result.comment,
    durationInMs: result.durationInMs,
    startedDate: normalizeOptionalDate(result.startedDate),
    completedDate: normalizeOptionalDate(result.completedDate),
    runBy: normalizeIdentity(result.runBy),
  };
}

export async function listTestPlans(
  config: ServerConfig,
  project: string,
  options: {
    filterActivePlans?: boolean;
    owner?: string;
    includePlanDetails?: boolean;
    top?: number;
  } = {},
): Promise<TestPlanResponse[]> {
  const response = await adoRequest<CollectionListResponse<TestPlanResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/testplan/plans`,
    undefined,
    {
      filterActivePlans: options.filterActivePlans,
      owner: options.owner,
      includePlanDetails: options.includePlanDetails ?? true,
    },
  );

  const plans = response.value ?? [];
  const limit = Math.min(Math.max(options.top ?? 50, 1), 200);
  return plans.slice(0, limit);
}

export async function listTestSuites(
  config: ServerConfig,
  project: string,
  planId: number,
  options: {
    asTreeView?: boolean;
  } = {},
): Promise<TestSuiteResponse[]> {
  const response = await adoRequest<CollectionListResponse<TestSuiteResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/testplan/Plans/${planId}/suites`,
    undefined,
    {
      asTreeView: options.asTreeView ?? true,
    },
  );

  return response.value ?? [];
}

function collectSubtreeSuiteIds(suites: TestSuiteResponse[], targetSuiteId: number): number[] {
  const collectAll = (node: TestSuiteResponse): number[] => [
    node.id,
    ...(node.children ?? []).flatMap(collectAll),
  ];

  const findNode = (nodes: TestSuiteResponse[]): TestSuiteResponse | undefined => {
    for (const node of nodes) {
      if (node.id === targetSuiteId) {
        return node;
      }
      if (node.children?.length) {
        const found = findNode(node.children);
        if (found) {
          return found;
        }
      }
    }
    return undefined;
  };

  const targetNode = findNode(suites);
  return targetNode ? collectAll(targetNode) : [targetSuiteId];
}

export async function listSuiteTestPoints(
  config: ServerConfig,
  project: string,
  planId: number,
  suiteId: number,
  options: {
    testCaseId?: number;
    configurationId?: number;
    includePointDetails?: boolean;
  } = {},
): Promise<TestPointResponse[]> {
  const response = await adoRequest<CollectionListResponse<TestPointResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestPoint`,
    undefined,
    {
      includePointDetails: options.includePointDetails ?? true,
      testCaseId: options.testCaseId,
      configurationId: options.configurationId,
    },
  );

  return response.value ?? [];
}

export function summarizeAndFilterTestPoints(
  points: TestPointResponse[],
  options: {
    outcome?: string;
    onlyNotPassed?: boolean;
    excludeOutcomes?: string[];
    configuration?: string;
    state?: string;
    top?: number;
  } = {},
) {
  const totalByOutcome: Record<string, number> = {};
  for (const point of points) {
    const key = (point.results?.outcome ?? "unspecified").trim() || "unspecified";
    totalByOutcome[key] = (totalByOutcome[key] ?? 0) + 1;
  }

  const normalizedOutcome = options.outcome?.trim().toLowerCase();
  const normalizedState = options.state?.trim().toLowerCase();
  const normalizedConfig = options.configuration?.trim().toLowerCase();
  const excluded = new Set((options.excludeOutcomes ?? []).map((item) => item.trim().toLowerCase()));
  if (options.onlyNotPassed) {
    excluded.add("passed");
  }

  const filtered = points.filter((point) => {
    const pointOutcome = (point.results?.outcome ?? "unspecified").trim().toLowerCase();
    const pointState = (point.results?.state ?? "ready").trim().toLowerCase();
    const pointConfig = (point.configuration?.name ?? "").trim().toLowerCase();

    if (normalizedOutcome && pointOutcome !== normalizedOutcome) {
      return false;
    }

    if (excluded.has(pointOutcome)) {
      return false;
    }

    if (normalizedState && pointState !== normalizedState) {
      return false;
    }

    if (normalizedConfig && !pointConfig.includes(normalizedConfig)) {
      return false;
    }

    return true;
  });

  const limit = Math.min(Math.max(options.top ?? 100, 1), 500);
  const sliced = filtered.slice(0, limit);

  return {
    summary: {
      totalPoints: points.length,
      matchingPoints: filtered.length,
      returnedPoints: sliced.length,
      truncated: filtered.length > sliced.length,
      byOutcome: totalByOutcome,
    },
    points: sliced.map(mapTestPoint),
  };
}

export async function listPlanTestPoints(
  config: ServerConfig,
  project: string,
  planId: number,
  options: {
    suiteId?: number;
    includeChildSuites?: boolean;
    testCaseId?: number;
    configurationId?: number;
    outcome?: string;
    onlyNotPassed?: boolean;
    excludeOutcomes?: string[];
    configuration?: string;
    state?: string;
    top?: number;
  } = {},
) {
  let suiteIds: number[];

  if (options.suiteId && !options.includeChildSuites) {
    suiteIds = [options.suiteId];
  } else if (options.suiteId && options.includeChildSuites) {
    const suiteTree = await listTestSuites(config, project, planId, { asTreeView: true });
    suiteIds = collectSubtreeSuiteIds(suiteTree, options.suiteId);
  } else {
    const flatSuites = await listTestSuites(config, project, planId, { asTreeView: false });
    suiteIds = flatSuites.map((suite) => suite.id);
  }

  const limitConcurrency = pLimit(5);
  const pointBatches = await Promise.all(
    suiteIds.map((suiteId) =>
      limitConcurrency(() =>
        listSuiteTestPoints(config, project, planId, suiteId, {
          testCaseId: options.testCaseId,
          configurationId: options.configurationId,
          includePointDetails: true,
        }),
      ),
    ),
  );

  const uniquePoints = new Map<number, TestPointResponse>();
  for (const batch of pointBatches) {
    for (const point of batch) {
      if (!uniquePoints.has(point.id)) {
        uniquePoints.set(point.id, point);
      }
    }
  }

  return {
    inspectedSuiteCount: suiteIds.length,
    ...summarizeAndFilterTestPoints([...uniquePoints.values()], options),
  };
}

export async function listSuiteTestCases(
  config: ServerConfig,
  project: string,
  planId: number,
  suiteId: number,
  options: {
    testCaseIds?: number[];
    witFields?: string[];
    top?: number;
  } = {},
): Promise<SuiteTestCaseResponse[]> {
  const response = await adoRequest<CollectionListResponse<SuiteTestCaseResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/testplan/Plans/${planId}/Suites/${suiteId}/TestCase`,
    undefined,
    {
      testCaseIds: options.testCaseIds?.join(","),
      witFields: options.witFields?.join(","),
    },
  );

  const testCases = response.value ?? [];
  const limit = Math.min(Math.max(options.top ?? 100, 1), 200);
  return testCases.slice(0, limit);
}

export async function getTestRunResults(
  config: ServerConfig,
  project: string,
  runId: number,
  resultId?: number,
  top = 100,
): Promise<TestRunResultResponse[]> {
  if (resultId) {
    const single = await adoRequest<TestRunResultResponse>(
      config,
      `/${encodePathSegment(project)}/_apis/test/Runs/${runId}/Results/${resultId}`,
    );
    return [single];
  }

  const response = await adoRequest<CollectionListResponse<TestRunResultResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/test/Runs/${runId}/Results`,
    undefined,
    {
      "$top": Math.min(Math.max(top, 1), 200),
    },
  );

  return response.value ?? [];
}
