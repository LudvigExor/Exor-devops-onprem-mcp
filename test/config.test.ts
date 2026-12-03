import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isUnexpandedEnvTemplate,
  mergeStringRecords,
  normalizeNonEmptyStringRecord,
  readConfig,
  readConfigFromValues,
} from "../src/config/index.js";

describe("Configuration and env template resolution", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  it("detects unexpanded env template placeholders", () => {
    expect(isUnexpandedEnvTemplate("${ADO_BASE_URL:-}")).toBe(true);
    expect(isUnexpandedEnvTemplate("${ADO_API_VERSION:-5.1}")).toBe(true);
    expect(isUnexpandedEnvTemplate("${ADO_PAT}")).toBe(true);
    expect(isUnexpandedEnvTemplate("http://trinity:8080/tfs/Col")).toBe(false);
    expect(isUnexpandedEnvTemplate("5.1")).toBe(false);
  });

  it("drops unexpanded templates during normalization and merging", () => {
    const userEnv = normalizeNonEmptyStringRecord({
      ADO_BASE_URL: "http://tfs.local:8080/tfs/Collection",
      ADO_DEFAULT_PROJECT: "Taxibokning",
      ADO_API_VERSION: "7.0",
      ADO_PAT: "secret-pat",
    });

    const pluginProcessEnv = normalizeNonEmptyStringRecord({
      ADO_BASE_URL: "${ADO_BASE_URL:-}",
      ADO_DEFAULT_PROJECT: "${ADO_DEFAULT_PROJECT:-}",
      ADO_API_VERSION: "${ADO_API_VERSION:-5.1}",
      ADO_USE_DEFAULT_CREDENTIALS: "${ADO_USE_DEFAULT_CREDENTIALS:-true}",
      ADO_AUTH_HEADER: "${ADO_AUTH_HEADER:-}",
      ADO_PAT: "${ADO_PAT:-}",
    });

    expect(pluginProcessEnv).toEqual({});

    const merged = mergeStringRecords(userEnv, pluginProcessEnv);
    expect(merged).toEqual({
      ADO_BASE_URL: "http://tfs.local:8080/tfs/Collection",
      ADO_DEFAULT_PROJECT: "Taxibokning",
      ADO_API_VERSION: "7.0",
      ADO_PAT: "secret-pat",
    });
  });

  it("rejects unexpanded ADO_BASE_URL and ignores unexpanded auth placeholders in readConfigFromValues", () => {
    expect(() =>
      readConfigFromValues({
        ADO_BASE_URL: "${ADO_BASE_URL:-}",
      }),
    ).toThrow("ADO_BASE_URL saknas");

    const cfg = readConfigFromValues({
      ADO_BASE_URL: "http://tfs.local:8080/tfs/Collection",
      ADO_PAT: "my-pat",
      ADO_AUTH_HEADER: "${ADO_AUTH_HEADER:-}",
      ADO_USE_DEFAULT_CREDENTIALS: "${ADO_USE_DEFAULT_CREDENTIALS:-true}",
      ADO_API_VERSION: "${ADO_API_VERSION:-5.1}",
    });

    expect(cfg.baseUrl).toBe("http://tfs.local:8080/tfs/Collection");
    expect(cfg.apiVersion).toBe("5.1");
    expect(cfg.authMode).toBe("pat");
    expect(cfg.authHeader).toBe(`Basic ${Buffer.from(":my-pat").toString("base64")}`);
  });

  it("preserves explicit workspace/user config when process.env contains literal plugin.json placeholders", () => {
    const originalCwd = process.cwd();
    const tempDir = mkdtempSync(path.join(os.tmpdir(), "exor-ado-config-test-"));

    try {
      writeFileSync(
        path.join(tempDir, ".mcp.json"),
        JSON.stringify({
          mcpServers: {
            "exor-devops-onprem": {
              env: {
                ADO_BASE_URL: "http://temp-tfs:8080/tfs/Collection",
                ADO_DEFAULT_PROJECT: "SprintProject",
                ADO_API_VERSION: "7.0",
              },
            },
          },
        }),
        "utf8",
      );

      process.chdir(tempDir);
      process.env.ADO_BASE_URL = "${ADO_BASE_URL:-}";
      process.env.ADO_DEFAULT_PROJECT = "${ADO_DEFAULT_PROJECT:-}";
      process.env.ADO_API_VERSION = "${ADO_API_VERSION:-5.1}";
      process.env.ADO_COMMENTS_API_VERSION = "${ADO_COMMENTS_API_VERSION:-5.1-preview.3}";
      process.env.ADO_USE_DEFAULT_CREDENTIALS = "${ADO_USE_DEFAULT_CREDENTIALS:-true}";
      process.env.ADO_PAT = "${ADO_PAT:-}";
      process.env.ADO_BASIC_USERNAME = "${ADO_BASIC_USERNAME:-}";
      process.env.ADO_BASIC_PASSWORD = "${ADO_BASIC_PASSWORD:-}";
      process.env.ADO_AUTH_HEADER = "${ADO_AUTH_HEADER:-}";
      process.env.ADO_REQUEST_TIMEOUT_MS = "${ADO_REQUEST_TIMEOUT_MS:-45000}";

      const cfg = readConfig();
      expect(cfg.baseUrl).toBe("http://temp-tfs:8080/tfs/Collection");
      expect(cfg.defaultProject).toBe("SprintProject");
      expect(cfg.apiVersion).toBe("7.0");
      expect(cfg.authMode).not.toBe("header");
    } finally {
      process.chdir(originalCwd);
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
