import type { CommentResponse } from "../types/index.js";
import { escapeHtml } from "../utils/text.js";

export const AI_COMMENT_PREFIX = "AI-genererad kommentar:";
export const DEFAULT_PR_REVIEW_TITLE = "Kodgranskning av AI";

export function normalizeAiCommentParts(title: string, text: string) {
  let normalizedTitle = title.trim();
  let normalizedText = text.trim();

  if (normalizedTitle.startsWith(AI_COMMENT_PREFIX)) {
    normalizedTitle = normalizedTitle.slice(AI_COMMENT_PREFIX.length).trim();
  }

  if (normalizedText.startsWith(AI_COMMENT_PREFIX)) {
    normalizedText = normalizedText.slice(AI_COMMENT_PREFIX.length).trim();
  }

  return {
    title: normalizedTitle,
    text: normalizedText,
  };
}

export function formatAiGeneratedPullRequestComment(title: string, text: string): string {
  const parts = normalizeAiCommentParts(title, text);
  return `${AI_COMMENT_PREFIX}\n\n# ${parts.title}\n\n${parts.text}`.trim();
}

export function formatAiGeneratedWorkItemComment(title: string, text: string): string {
  const parts = normalizeAiCommentParts(title, text);
  return `<div><strong>${escapeHtml(AI_COMMENT_PREFIX)}</strong></div><br><div><strong>${escapeHtml(parts.title)}</strong></div><div>${escapeHtml(parts.text).replace(/\n/g, "<br>")}</div>`;
}

export function mapComment(comment: CommentResponse) {
  return {
    id: comment.id ?? comment.commentId,
    version: comment.version,
    text: comment.text,
    isDeleted: comment.isDeleted ?? false,
    createdDate: comment.createdDate,
    modifiedDate: comment.modifiedDate,
    createdBy: comment.createdBy?.displayName ?? comment.createdBy?.uniqueName,
    modifiedBy: comment.modifiedBy?.displayName ?? comment.modifiedBy?.uniqueName,
  };
}

export function commentStartsWithAiGeneratedPrefix(value: string | undefined): boolean {
  if (!value) {
    return false;
  }

  const normalized = value
    .trimStart()
    .replace(/<[^>]+>/g, "")
    .replace(/^[*_`~#>\s-]+/, "")
    .trimStart();

  return normalized.startsWith(AI_COMMENT_PREFIX);
}
