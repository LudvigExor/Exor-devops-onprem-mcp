import { describe, expect, it } from "vitest";
import {
  asNumber,
  asNumberArray,
  asString,
  asStringArray,
  escapeHtml,
  normalizeBaseUrl,
  parseBooleanFlag,
  truncate,
  truncateLines,
} from "../src/utils/text.js";

describe("Text and arg utilities", () => {
  it("normalizes base URL stripping trailing slashes", () => {
    expect(normalizeBaseUrl("http://tfs.company.local:8080/tfs/DefaultCollection///")).toBe(
      "http://tfs.company.local:8080/tfs/DefaultCollection",
    );
  });

  it("escapes html special chars", () => {
    expect(escapeHtml("<div class=\"test\">Tom & Jerry 'cat'</div>")).toBe(
      "&lt;div class=&quot;test&quot;&gt;Tom &amp; Jerry &#39;cat&#39;&lt;/div&gt;",
    );
  });

  it("truncates string with ellipsis", () => {
    expect(truncate("Hello world", 5)).toBe("Hello...");
    expect(truncate("Short", 10)).toBe("Short");
  });

  it("truncates lines when exceeding limit", () => {
    const multiLine = "Line 1\nLine 2\nLine 3\nLine 4";
    const res = truncateLines(multiLine, 2);
    expect(res.truncated).toBe(true);
    expect(res.text).toContain("Line 1\nLine 2");
    expect(res.text).toContain("[diff truncated after 2 lines]");
  });

  it("converts unknown values to string or undefined", () => {
    expect(asString("hello")).toBe("hello");
    expect(asString("  ")).toBe(undefined);
    expect(asString(123)).toBe(undefined);
    expect(asString(null)).toBe(undefined);
  });

  it("converts numbers and string numbers", () => {
    expect(asNumber(42)).toBe(42);
    expect(asNumber("42")).toBe(42);
    expect(asNumber("invalid")).toBe(undefined);
    expect(asNumber(null)).toBe(undefined);
  });

  it("converts number arrays and string arrays", () => {
    expect(asNumberArray([1, "2", 3])).toEqual([1, 2, 3]);
    expect(asNumberArray("not array")).toBe(undefined);

    expect(asStringArray(["a", " b ", ""])).toEqual(["a", "b"]);
  });

  it("parses boolean flags with fallback", () => {
    expect(parseBooleanFlag("true", false)).toBe(true);
    expect(parseBooleanFlag("1", false)).toBe(true);
    expect(parseBooleanFlag("yes", false)).toBe(true);
    expect(parseBooleanFlag("false", true)).toBe(false);
    expect(parseBooleanFlag("0", true)).toBe(false);
    expect(parseBooleanFlag("no", true)).toBe(false);
    expect(parseBooleanFlag(undefined, true)).toBe(true);
  });
});
