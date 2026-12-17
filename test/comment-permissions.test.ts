import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allowPostingComments, readConfigFromValues } from "../src/config/index.js";
import { addPullRequestComment, updatePullRequestComment, replyPullRequestThread } from "../src/services/prService.js";
import { addWorkItemComment, updateWorkItemComment } from "../src/services/workItemService.js";

describe("comment posting permission", () => {
  const original = process.env.ADO_ALLOW_POSTING_COMMENTS;
  afterEach(() => {
    if (original === undefined) delete process.env.ADO_ALLOW_POSTING_COMMENTS;
    else process.env.ADO_ALLOW_POSTING_COMMENTS = original;
    vi.restoreAllMocks();
  });

  it("blocks all comment operations before making any network request", async () => {
    const config = readConfigFromValues({ ADO_BASE_URL: "http://example.test", ADO_ALLOW_POSTING_COMMENTS: "false" });
    const fetch = vi.spyOn(globalThis, "fetch");
    const calls = [
      () => addPullRequestComment(config, "p", "r", 1, "title", "text"),
      () => updatePullRequestComment(config, "p", "r", 1, 2, 3, "title", "text"),
      () => replyPullRequestThread(config, "p", "r", 1, 2, "title", "text"),
      () => addWorkItemComment(config, "p", 1, "title", "text"),
      () => updateWorkItemComment(config, "p", 1, 2, "title", "text"),
    ];
    for (const call of calls) await expect(call()).rejects.toThrow("allowPostingComments");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("permits comments by default and when explicitly enabled", () => {
    expect(readConfigFromValues({ ADO_BASE_URL: "http://example.test" }).allowPostingComments).toBe(true);
    expect(readConfigFromValues({ ADO_BASE_URL: "http://example.test", ADO_ALLOW_POSTING_COMMENTS: "true" }).allowPostingComments).toBe(true);
  });

  it("honours plugin settings even when the process environment says true", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "comment-permission-"));
    try {
      process.env.ADO_ALLOW_POSTING_COMMENTS = "true";
      writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({
        pluginSettings: { "exor-devops-onprem": { allowPostingComments: false } },
      }));
      expect(allowPostingComments(dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the previous setting as a restrictive alias", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "comment-permission-"));
    try {
      process.env.ADO_ALLOW_POSTING_COMMENTS = "true";
      writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({
        pluginSettings: { "exor-devops-onprem": { allowPostingComments: true, AllowPostingComments: false } },
      }));
      expect(allowPostingComments(dir)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
