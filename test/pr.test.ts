import { describe, expect, it } from "vitest";
import {
  collectPullRequestReviewCommitIds,
  getPullRequestDeduplicationKeys,
  isGitCommitId,
  normalizeCommitId,
} from "../src/services/prService.js";
import { parseGitArtifactUrl } from "../src/services/workItemService.js";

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
