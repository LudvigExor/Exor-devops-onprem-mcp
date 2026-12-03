import { describe, expect, it } from "vitest";
import { handleToolCall } from "../src/tools/handlers.js";
import { tools } from "../src/tools/definitions.js";

describe("Tool handlers and error boundary", () => {
  it("has definitions for all 33 tools", () => {
    expect(tools.length).toBe(33);
    const names = tools.map((t) => t.name);
    expect(names).toContain("ado_connection_info");
    expect(names).toContain("ado_get_file_content");
    expect(names).toContain("ado_list_pull_request_changes");
    expect(names).toContain("ado_get_pull_request_file_diff");
    expect(names).toContain("ado_reply_pull_request_thread");
    expect(names).toContain("ado_list_branches");
    expect(names).toContain("ado_list_commits");
    expect(names).toContain("ado_search_work_items");
    expect(names).toContain("ado_get_work_item_history");
    expect(names).toContain("ado_get_build_log");
    expect(names).toContain("ado_list_test_plans");
    expect(names).toContain("ado_list_test_suites");
    expect(names).toContain("ado_list_test_points");
    expect(names).toContain("ado_list_test_cases");
    expect(names).toContain("ado_get_test_run_results");
  });

  it("returns isError: true for unknown tools instead of throwing an unhandled exception", async () => {
    const result = await handleToolCall("non_existent_tool", {});
    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe("text");
    expect(result.content[0].text).toContain("Okänt verktyg");
  });

  it("catches validation errors gracefully and returns isError: true", async () => {
    const result = await handleToolCall("ado_list_pull_requests", {});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("repository är obligatorisk");
  });
});
