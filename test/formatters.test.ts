import { describe, expect, it } from "vitest";
import {
  AI_COMMENT_PREFIX,
  commentStartsWithAiGeneratedPrefix,
  formatAiGeneratedPullRequestComment,
  formatAiGeneratedWorkItemComment,
  normalizeAiCommentParts,
} from "../src/formatters/comment.js";

describe("Comment formatters", () => {
  it("normalizes AI comment prefix when already present", () => {
    const res = normalizeAiCommentParts(
      `${AI_COMMENT_PREFIX} Min titel`,
      `${AI_COMMENT_PREFIX} Lite text`,
    );
    expect(res.title).toBe("Min titel");
    expect(res.text).toBe("Lite text");
  });

  it("formats pull request comment with required AI prefix and markdown header", () => {
    const comment = formatAiGeneratedPullRequestComment("Kodgranskning av AI", "Här är min granskning");
    expect(comment).toBe(`${AI_COMMENT_PREFIX}\n\n# Kodgranskning av AI\n\nHär är min granskning`);
  });

  it("formats work item comment as HTML with required prefix", () => {
    const comment = formatAiGeneratedWorkItemComment("Implementation plan", "Rad 1\nRad 2 <script>");
    expect(comment).toContain(`<strong>${AI_COMMENT_PREFIX}</strong>`);
    expect(comment).toContain("<strong>Implementation plan</strong>");
    expect(comment).toContain("Rad 1<br>Rad 2 &lt;script&gt;");
  });

  it("detects AI generated comments correctly despite markdown or HTML wrapping", () => {
    expect(commentStartsWithAiGeneratedPrefix("AI-genererad kommentar:\n\n# Hej")).toBe(true);
    expect(commentStartsWithAiGeneratedPrefix("<div><strong>AI-genererad kommentar:</strong></div>")).toBe(true);
    expect(commentStartsWithAiGeneratedPrefix("# AI-genererad kommentar:\n\nInnehåll")).toBe(true);
    expect(commentStartsWithAiGeneratedPrefix("**AI-genererad kommentar:**")).toBe(true);
    expect(commentStartsWithAiGeneratedPrefix("En vanlig kommentar av en utvecklare")).toBe(false);
    expect(commentStartsWithAiGeneratedPrefix(undefined)).toBe(false);
  });
});
