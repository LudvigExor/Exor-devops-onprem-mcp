import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdoHttpError, adoRequest } from "../src/client/adoClient.js";
import { buildReviewDiffFiles, getPullRequestFileDiff } from "../src/services/gitService.js";
import type { ServerConfig } from "../src/types/index.js";
import {
  collectPullRequestReviewCommitIds,
  getPullRequestDeduplicationKeys,
  isGitCommitId,
  normalizeCommitId,
} from "../src/services/prService.js";
import { parseGitArtifactUrl } from "../src/services/workItemService.js";

vi.mock("../src/client/adoClient.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/client/adoClient.js")>(),
  adoRequest: vi.fn(),
}));

describe("PR and Git artifact helpers", () => {
  it("parses pull request artifact URL", () => {
    const url = "vstfs:///Git/PullRequestId/proj-123%2Frepo-456%2F789";
    const res = parseGitArtifactUrl(url);
    expect(res).toEqual({
      artifactType: "pullRequest",
      projectId: "proj-123",
      repositoryId: "repo-456",
      pullRequestId: 789,
    });
  });

  describe("PR file read failures", () => {
    const config: ServerConfig = {
    baseUrl: "http://localhost",
    apiVersion: "5.1",
    commentsApiVersion: "5.1",
    authMode: "anonymous",
    useDefaultCredentials: false,
    };
    const request = vi.mocked(adoRequest);
    const pr = { lastMergeTargetCommit: { commitId: "old" }, lastMergeSourceCommit: { commitId: "new" } };
    const notFound = () => new AdoHttpError(404, "not found");

    beforeEach(() => request.mockReset());

    it("marks a file as skipped when either version fails instead of producing a misleading patch", async () => {
    request.mockRejectedValueOnce(new Error("JSON parse failed")).mockResolvedValueOnce({ content: "new" });
    const [file] = await buildReviewDiffFiles(config, "project", "repo", [
      { changeType: "edit", item: { path: "/file" } },
    ], "old", "new", 10, 100);
    expect(file.skipped).toBe(true);
    expect(file.skippedReason).toContain("gammal version");
    expect(file.skippedReason).toContain("JSON parse failed");
    expect(file.patch).toBeUndefined();
    });

    it("propagates read failures from an individual file instead of reporting it missing", async () => {
    request.mockResolvedValueOnce(pr).mockRejectedValueOnce(new Error("JSON parse failed")).mockRejectedValueOnce(notFound());
    await expect(getPullRequestFileDiff(config, "project", "repo", 1, "/file"))
      .rejects.toThrow("JSON parse failed");
    });

    it.each([
    ["added", undefined, { content: "added\n" }, "+added"],
    ["deleted", { content: "deleted\n" }, undefined, "-deleted"],
    ])("diffs a genuinely %s file", async (_label, oldItem, newItem, expected) => {
    request.mockResolvedValueOnce(pr);
    if (oldItem) request.mockResolvedValueOnce(oldItem);
    else request.mockRejectedValueOnce(notFound());
    if (newItem) request.mockResolvedValueOnce(newItem);
    else request.mockRejectedValueOnce(notFound());
    const result = await getPullRequestFileDiff(config, "project", "repo", 1, "/file");
    expect(result.patch).toContain(expected);
    });

    it("reports a missing file only when both versions return 404", async () => {
    request.mockResolvedValueOnce(pr).mockRejectedValueOnce(notFound()).mockRejectedValueOnce(notFound());
    await expect(getPullRequestFileDiff(config, "project", "repo", 1, "/file")).rejects.toThrow("hittades inte");
    });
  });

  it("parses commit artifact URL", () => {
    const url = "vstfs:///Git/Commit/proj-123/repo-456/0123456789abcdef0123456789abcdef01234567";
    const res = parseGitArtifactUrl(url);
    expect(res).toEqual({
      artifactType: "commit",
      projectId: "proj-123",
      repositoryId: "repo-456",
      commitId: "0123456789abcdef0123456789abcdef01234567",
    });
  });

  it("validates 40-character hex commit IDs", () => {
    expect(isGitCommitId("0123456789abcdef0123456789abcdef01234567")).toBe(true);
    expect(isGitCommitId("short-sha")).toBe(false);
    expect(isGitCommitId(undefined)).toBe(false);
    expect(isGitCommitId("0123456789abcdef0123456789abcdef0123456g")).toBe(false);
  });

  it("collects review commit IDs and sorts them", () => {
    const pr = {
      pullRequestId: 1,
      title: "Test",
      lastMergeSourceCommit: { commitId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
      lastMergeCommit: { commitId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
    };
    const commits = [
      { commitId: "cccccccccccccccccccccccccccccccccccccccc" },
      { commitId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" }, // duplicate
    ];

    const result = collectPullRequestReviewCommitIds(pr, commits);
    expect(result).toEqual([
      "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "cccccccccccccccccccccccccccccccccccccccc",
    ]);
  });

  it("generates deduplication keys for a pull request", () => {
    const pr = {
      pullRequestId: 1,
      title: "Test",
      lastMergeSourceCommit: { commitId: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
      lastMergeCommit: { commitId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
    };
    const keys = getPullRequestDeduplicationKeys(pr, ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"]);
    expect(keys).toContain("source:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(keys).toContain("commits:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(keys).toContain("merge:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  });
});
