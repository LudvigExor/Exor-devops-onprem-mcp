import { describe, expect, it } from "vitest";
import {
  extractTestCaseFields,
  mapSuiteTestCase,
  mapTestPlan,
  mapTestPoint,
  mapTestRunResult,
  mapTestSuite,
  parseTestStepsXml,
  summarizeAndFilterTestPoints,
} from "../src/services/testPlanService.js";
import { handleToolCall } from "../src/tools/handlers.js";
import type { TestPointResponse } from "../src/types/index.js";

describe("Test plan service helpers", () => {
  it("parses ActionStep, ValidateStep and SharedStepRef from TCM Steps XML", () => {
    const xml = `<steps id="0" last="4">
      <step id="2" type="ActionStep">
        <parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;Logga in som admin.&amp;nbsp;&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>
        <parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;&amp;nbsp;&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>
      </step>
      <compref id="3" ref="1234"/>
      <step id="4" type="ValidateStep">
        <parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;Klicka spara.&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>
        <parameterizedString isformatted="true">&lt;P&gt;Varning visas &amp;amp; inställning sparas.&lt;/P&gt;</parameterizedString>
      </step>
      <step id="5" type="ActionStep">
        <parameterizedString isformatted="true">&lt;DIV&gt;&lt;P&gt;&lt;/P&gt;&lt;/DIV&gt;</parameterizedString>
        <parameterizedString isformatted="true"/>
      </step>
    </steps>`;

    const steps = parseTestStepsXml(xml);
    expect(steps).toEqual([
      {
        stepNumber: 1,
        id: "2",
        type: "ActionStep",
        action: "Logga in som admin.",
        expectedResult: undefined,
      },
      {
        stepNumber: 2,
        id: "3",
        type: "SharedStepRef",
        action: "Shared step #1234",
        sharedStepId: 1234,
      },
      {
        stepNumber: 3,
        id: "4",
        type: "ValidateStep",
        action: "Klicka spara.",
        expectedResult: "Varning visas & inställning sparas.",
      },
    ]);
  });

  it("extracts workItemFields from both array and object shapes", () => {
    expect(
      extractTestCaseFields([
        { "System.State": "Ready" },
        { "Microsoft.VSTS.Common.Priority": 1 },
      ]),
    ).toEqual({
      "System.State": "Ready",
      "Microsoft.VSTS.Common.Priority": 1,
    });

    expect(extractTestCaseFields({ "System.State": "Design" })).toEqual({
      "System.State": "Design",
    });
  });

  it("maps test plan, suite, test case and test run result cleanly", () => {
    const plan = mapTestPlan({
      id: 4921,
      name: "Sprint 60",
      state: "Active",
      areaPath: "Taxibokning",
      iteration: "Taxibokning",
      startDate: "0001-01-01T00:00:00",
      owner: null,
      rootSuite: { id: 4922, name: "Sprint 60" },
    });

    expect(plan).toEqual({
      id: 4921,
      name: "Sprint 60",
      state: "Active",
      areaPath: "Taxibokning",
      iteration: "Taxibokning",
      description: undefined,
      startDate: undefined,
      endDate: undefined,
      owner: undefined,
      rootSuite: { id: 4922, name: "Sprint 60" },
      buildDefinition: undefined,
    });

    const suite = mapTestSuite({
      id: 4922,
      name: "Sprint 60",
      suiteType: "staticTestSuite",
      hasChildren: true,
      children: [
        {
          id: 4990,
          name: "Blå",
          suiteType: "staticTestSuite",
          parentSuite: { id: 4922, name: "Sprint 60" },
        },
      ],
    });
    expect(suite.id).toBe(4922);
    expect(Array.isArray(suite.children)).toBe(true);

    const testCase = mapSuiteTestCase({
      order: 1,
      workItem: {
        id: 4964,
        name: "Klicka ur fakturerar själv",
        workItemFields: [
          { "System.State": "Design" },
          { "Microsoft.VSTS.Common.Priority": 2 },
          { "Microsoft.VSTS.TCM.AutomationStatus": "Not Automated" },
          {
            "Microsoft.VSTS.TCM.Steps":
              "<steps><step id=\"1\" type=\"ValidateStep\"><parameterizedString>Spara</parameterizedString><parameterizedString>Sparad</parameterizedString></step></steps>",
          },
        ],
      },
      pointAssignments: [
        {
          id: 92,
          configurationId: 8,
          configurationName: "Windows 10",
          tester: { displayName: "Filip Våräng" },
        },
      ],
    });

    expect(testCase.id).toBe(4964);
    expect(testCase.priority).toBe(2);
    expect(testCase.steps).toHaveLength(1);
    expect(testCase.pointAssignments).toEqual([
      {
        pointId: 92,
        configurationId: 8,
        configurationName: "Windows 10",
        tester: "Filip Våräng",
      },
    ]);

    const runResult = mapTestRunResult({
      id: 100000,
      testCaseTitle: "Testfall A",
      outcome: "Failed",
      state: "Completed",
      errorMessage: "Assert failed",
      completedDate: "2025-12-15T09:02:01.33Z",
      runBy: { displayName: "Ludvig Enström" },
      testCase: { id: "28404" },
      testPoint: { id: "2230" },
      testRun: { id: "7742" },
    });

    expect(runResult).toMatchObject({
      id: 100000,
      testCaseId: 28404,
      testPointId: 2230,
      testRunId: 7742,
      outcome: "Failed",
      errorMessage: "Assert failed",
      runBy: "Ludvig Enström",
    });
  });

  it("summarizes and filters test points for onlyNotPassed and outcome filters", () => {
    const samplePoints: TestPointResponse[] = [
      {
        id: 1,
        configuration: { id: 8, name: "Windows 10" },
        tester: { id: "00000000-0000-0000-0000-000000000000", displayName: null as unknown as string },
        results: { state: "completed", outcome: "passed", lastTestRunId: 10, lastResultId: 100000 },
        testCaseReference: { id: 101, name: "Test A", state: "Ready" },
      },
      {
        id: 2,
        configuration: { id: 8, name: "Windows 10" },
        tester: { displayName: "Anna" },
        results: { state: "completed", outcome: "failed", lastTestRunId: 11, lastResultId: 100001 },
        testCaseReference: { id: 102, name: "Test B", state: "Ready" },
      },
      {
        id: 3,
        configuration: { id: 9, name: "Chrome" },
        results: { state: "ready", outcome: "unspecified" },
        testCaseReference: { id: 103, name: "Test C", state: "Design" },
      },
      {
        id: 4,
        configuration: { id: 8, name: "Windows 10" },
        results: { state: "completed", outcome: "notApplicable" },
        testCaseReference: { id: 104, name: "Test D", state: "Ready" },
      },
    ];

    expect(mapTestPoint(samplePoints[0]).tester).toBeUndefined();

    const notPassed = summarizeAndFilterTestPoints(samplePoints, {
      onlyNotPassed: true,
    });
    expect(notPassed.summary).toEqual({
      totalPoints: 4,
      matchingPoints: 3,
      returnedPoints: 3,
      truncated: false,
      byOutcome: {
        passed: 1,
        failed: 1,
        unspecified: 1,
        notApplicable: 1,
      },
    });
    expect(notPassed.points.map((p) => p.id)).toEqual([2, 3, 4]);

    const actionable = summarizeAndFilterTestPoints(samplePoints, {
      onlyNotPassed: true,
      excludeOutcomes: ["notApplicable"],
      configuration: "windows",
    });
    expect(actionable.points.map((p) => p.id)).toEqual([2]);
  });

  it("validates required positive ids in test plan tool handlers", async () => {
    const missingPlan = await handleToolCall("ado_list_test_suites", {});
    expect(missingPlan.isError).toBe(true);
    expect(missingPlan.content[0].text).toContain("planId");

    const missingSuite = await handleToolCall("ado_list_test_cases", { planId: 1 });
    expect(missingSuite.isError).toBe(true);
    expect(missingSuite.content[0].text).toContain("suiteId");

    const missingRun = await handleToolCall("ado_get_test_run_results", {});
    expect(missingRun.isError).toBe(true);
    expect(missingRun.content[0].text).toContain("runId");
  });
});
