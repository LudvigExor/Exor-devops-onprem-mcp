import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  LocalAutomationSettings,
  LocalConfigFile,
  LocalConfigServerEntry,
  LocalPluginSettingsEntry,
  QueryParams,
  ServerConfig,
} from "../types/index.js";
import { isPlainObject, normalizeBaseUrl, normalizeJsonObject, parseBooleanFlag } from "../utils/text.js";

export const DEFAULT_API_VERSION = "5.1";
export const DEFAULT_AUTO_REVIEW_PROMPT_MAX_CHARS = 24000;
export const MANAGED_HOOK_MARKER = "# exor-ado-auto-review managed hook";
export const MANAGED_AGENT_GUIDE_START = "<!-- exor-ado-onprem-mcp setup start -->";
export const MANAGED_AGENT_GUIDE_END = "<!-- exor-ado-onprem-mcp setup end -->";
export const SERVER_NAME = "exor-devops-onprem";
export const DEFAULT_REQUEST_TIMEOUT_MS = 45000;

export function resolvePluginRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  const currentDir = path.dirname(currentFile);
  const projectRoot = path.resolve(currentDir, "..");
  return projectRoot;
}

export function includesKnownPluginMarker(value: string): boolean {
  const normalized = value.replace(/\\/g, "/").toLowerCase();
  return (
    normalized.includes("exor-devops-onprem") ||
    normalized.includes("exor-devops-onprem-mcp") ||
    normalized.includes("exor-ado-onprem")
  );
}

export function normalizePathForComparison(value: string): string {
  return path.resolve(value).replace(/\\/g, "/").toLowerCase();
}

export function getUserConfigCandidates(): string[] {
  const homeDir = os.homedir();
  return [
    path.join(homeDir, ".copilot", "mcp-config.json"),
    path.join(homeDir, ".claude", "mcp-config.json"),
    path.join(homeDir, ".codex", "mcp-config.json"),
    path.join(homeDir, ".cursor", "mcp.json"),
  ];
}

export function getClientConfigTargets(): string[] {
  return getUserConfigCandidates();
}

export function getSetupUserConfigTargets(): string[] {
  const homeDir = os.homedir();
  return [
    path.join(homeDir, ".copilot", "mcp-config.json"),
    path.join(homeDir, ".claude", "mcp-config.json"),
    path.join(homeDir, ".codex", "mcp-config.json"),
    path.join(homeDir, ".cursor", "mcp.json"),
  ];
}

export function getServerEntries(config: LocalConfigFile): Array<{ serverName: string; entry: LocalConfigServerEntry }> {
  const serverContainers = [config.mcpServers, config.servers];
  const entries: Array<{ serverName: string; entry: LocalConfigServerEntry }> = [];

  for (const container of serverContainers) {
    if (!container || typeof container !== "object") {
      continue;
    }

    for (const [serverName, entry] of Object.entries(container)) {
      if (entry && typeof entry === "object") {
        entries.push({ serverName, entry });
      }
    }
  }

  return entries;
}

export function serverEntryMatchesPlugin(entry: LocalConfigServerEntry, pluginRoot: string): boolean {
  const normalizedPluginRoot = normalizePathForComparison(pluginRoot);
  const normalizedDistTarget = normalizePathForComparison(path.join(pluginRoot, "dist", "index.js"));
  const normalizedSourceTarget = normalizePathForComparison(path.join(pluginRoot, "src", "index.ts"));

  const candidateStrings = [
    entry.command,
    ...(entry.args ?? []),
    ...Object.values(entry.env ?? {}),
  ].filter((value): value is string => typeof value === "string");

  return candidateStrings.some((value) => {
    const normalized = normalizePathForComparison(value);
    return (
      normalized === normalizedPluginRoot ||
      normalized === normalizedDistTarget ||
      normalized === normalizedSourceTarget ||
      includesKnownPluginMarker(value)
    );
  });
}

export function readJsonFileSync<T>(filePath: string): T {
  const content = readFileSync(filePath, "utf8");
  return JSON.parse(content) as T;
}

export function getMatchingServerEntry(config: LocalConfigFile, pluginRoot: string): LocalConfigServerEntry | undefined {
  const entries = getServerEntries(config);
  const exactMatch = entries.find((candidate) => candidate.serverName === SERVER_NAME);
  if (exactMatch) {
    return exactMatch.entry;
  }

  const matchingEntry = entries.find((candidate) => serverEntryMatchesPlugin(candidate.entry, pluginRoot));
  if (matchingEntry) {
    return matchingEntry.entry;
  }

  return undefined;
}

const UNEXPANDED_ENV_TEMPLATE_PATTERN = /^\$\{[^}]+\}$/;

export function isUnexpandedEnvTemplate(value: string): boolean {
  return UNEXPANDED_ENV_TEMPLATE_PATTERN.test(value.trim());
}

export function normalizeNonEmptyStringRecord(values: Record<string, string | undefined>): Record<string, string> {
  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== "string") {
      continue;
    }

    const trimmed = value.trim();
    if (trimmed.length > 0 && !isUnexpandedEnvTemplate(trimmed)) {
      normalized[key] = trimmed;
    }
  }
  return normalized;
}

export function mergeStringRecords(...records: Array<Record<string, string> | undefined>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const record of records) {
    if (!record) {
      continue;
    }

    for (const [key, value] of Object.entries(record)) {
      if (typeof value !== "string") {
        continue;
      }

      const trimmed = value.trim();
      if (trimmed.length > 0 && !isUnexpandedEnvTemplate(trimmed)) {
        result[key] = trimmed;
      }
    }
  }
  return result;
}

export function getWorkspaceConfigCandidatesSync(startDir: string): string[] {
  const candidates: string[] = [];
  let currentDir = path.resolve(startDir);

  while (true) {
    candidates.push(path.join(currentDir, ".mcp.json"));
    candidates.push(path.join(currentDir, ".github", "mcp.json"));

    const parentDir = path.dirname(currentDir);
    if (parentDir === currentDir) {
      break;
    }
    currentDir = parentDir;
  }

  return candidates;
}

export function readWorkspaceServerEnvSync(pluginRoot: string): Record<string, string> {
  const candidates = getWorkspaceConfigCandidatesSync(process.cwd());

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const parsed = readJsonFileSync<LocalConfigFile>(candidate);
      const matchingEntry = getMatchingServerEntry(parsed, pluginRoot);
      if (matchingEntry?.env) {
        return normalizeNonEmptyStringRecord(matchingEntry.env);
      }
    } catch {
      // Ignorera felaktiga konfigfiler vid automatisk avkänning
    }
  }

  return {};
}

export function readUserServerEnvSync(pluginRoot: string): Record<string, string> {
  const candidates = getUserConfigCandidates();

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const parsed = readJsonFileSync<LocalConfigFile>(candidate);
      const matchingEntry = getMatchingServerEntry(parsed, pluginRoot);
      if (matchingEntry?.env) {
        return normalizeNonEmptyStringRecord(matchingEntry.env);
      }
    } catch {
      // Ignorera felaktiga konfigfiler vid automatisk avkänning
    }
  }

  return {};
}

export async function readJsonFile<T>(filePath: string): Promise<T> {
  const content = await readFile(filePath, "utf8");
  return JSON.parse(content) as T;
}

export function getPluginSettingsEntry(config: LocalConfigFile): LocalPluginSettingsEntry | undefined {
  const candidates = [config.pluginSettings, config.plugins];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") {
      continue;
    }

    const exactMatch = candidate[SERVER_NAME];
    if (exactMatch && typeof exactMatch === "object") {
      return exactMatch;
    }

    const fuzzyMatch = Object.entries(candidate).find(([name]) => includesKnownPluginMarker(name));
    if (fuzzyMatch?.[1] && typeof fuzzyMatch[1] === "object") {
      return fuzzyMatch[1];
    }
  }

  return undefined;
}

export function normalizeStringRecord(values: Record<string, string | undefined>): Record<string, string> {
  return normalizeNonEmptyStringRecord(values);
}

export async function readOptionalJsonObject(filePath: string): Promise<Record<string, unknown>> {
  if (!existsSync(filePath)) {
    return {};
  }

  try {
    const parsed = await readJsonFile<unknown>(filePath);
    return normalizeJsonObject(parsed);
  } catch {
    return {};
  }
}

export function resolveServerContainerProperty(config: Record<string, unknown>): "mcpServers" | "servers" {
  if (config.servers && typeof config.servers === "object") {
    return "servers";
  }

  return "mcpServers";
}

export async function readRepoServerEnv(pluginRoot: string, repoRoot: string): Promise<Record<string, string>> {
  const candidates = [path.join(repoRoot, ".mcp.json"), path.join(repoRoot, ".github", "mcp.json")];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const parsed = await readJsonFile<LocalConfigFile>(candidate);
      const matchingEntry = getMatchingServerEntry(parsed, pluginRoot);
      if (matchingEntry?.env) {
        return normalizeNonEmptyStringRecord(matchingEntry.env);
      }
    } catch {
      // Ignorera trasiga filer
    }
  }

  return {};
}

export async function readLocalAutomationSettings(
  pluginRoot: string,
  repoRoot?: string,
): Promise<LocalAutomationSettings | undefined> {
  const candidates = repoRoot
    ? [path.join(repoRoot, ".mcp.json"), path.join(repoRoot, ".github", "mcp.json"), ...getUserConfigCandidates()]
    : getUserConfigCandidates();

  let foundEnv: Record<string, string> = {};
  let automaticCodeReviewPR: boolean | undefined;
  let automaticCodeReviewPRCommand: string | undefined;
  let matchingConfigFilePath: string | undefined;
  let serverName: string | undefined;

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const parsed = await readJsonFile<LocalConfigFile>(candidate);
      const serverEntries = getServerEntries(parsed);
      const exactMatch = serverEntries.find((entry) => entry.serverName === SERVER_NAME);
      const matchedEntry = exactMatch ?? serverEntries.find((entry) => serverEntryMatchesPlugin(entry.entry, pluginRoot));
      const pluginSettings = getPluginSettingsEntry(parsed);

      if (matchedEntry) {
        matchingConfigFilePath = candidate;
        serverName = matchedEntry.serverName;
        foundEnv = mergeStringRecords(foundEnv, matchedEntry.entry.env);

        if (matchedEntry.entry.automaticCodeReviewPR !== undefined && automaticCodeReviewPR === undefined) {
          automaticCodeReviewPR = matchedEntry.entry.automaticCodeReviewPR;
        }

        if (matchedEntry.entry.automaticCodeReviewPRCommand && !automaticCodeReviewPRCommand) {
          automaticCodeReviewPRCommand = matchedEntry.entry.automaticCodeReviewPRCommand;
        }
      }

      if (pluginSettings) {
        matchingConfigFilePath = matchingConfigFilePath ?? candidate;
        if (pluginSettings.automaticCodeReviewPR !== undefined && automaticCodeReviewPR === undefined) {
          automaticCodeReviewPR = pluginSettings.automaticCodeReviewPR;
        }

        if (pluginSettings.automaticCodeReviewPRCommand && !automaticCodeReviewPRCommand) {
          automaticCodeReviewPRCommand = pluginSettings.automaticCodeReviewPRCommand;
        }
      }
    } catch {
      // Ignorera trasiga filer
    }
  }

  const explicitEnvFlag = process.env.ADO_AUTOMATIC_CODE_REVIEW_PR;
  if (explicitEnvFlag !== undefined) {
    automaticCodeReviewPR = parseBooleanFlag(explicitEnvFlag, false);
  }

  const explicitEnvCommand = process.env.ADO_AUTOMATIC_CODE_REVIEW_PR_COMMAND;
  if (explicitEnvCommand) {
    automaticCodeReviewPRCommand = explicitEnvCommand;
  }

  if (automaticCodeReviewPR === undefined) {
    return undefined;
  }

  return {
    automaticCodeReviewPR,
    automaticCodeReviewPRCommand,
    configFilePath: matchingConfigFilePath,
    serverName: serverName ?? SERVER_NAME,
    env: mergeStringRecords(foundEnv, normalizeStringRecord(process.env)),
  };
}

export function resolveAuth(config: NodeJS.ProcessEnv): Pick<ServerConfig, "authHeader" | "authMode"> {
  const useDefaultCredentials = config.ADO_USE_DEFAULT_CREDENTIALS?.trim().toLowerCase();
  if (useDefaultCredentials === "true" || useDefaultCredentials === "1" || useDefaultCredentials === "yes") {
    return {
      authMode: "windows",
    };
  }

  const explicitHeader = config.ADO_AUTH_HEADER?.trim();
  if (explicitHeader) {
    return {
      authHeader: explicitHeader,
      authMode: "header",
    };
  }

  const pat = config.ADO_PAT?.trim();
  if (pat) {
    return {
      authHeader: `Basic ${Buffer.from(`:${pat}`).toString("base64")}`,
      authMode: "pat",
    };
  }

  const basicUsername = config.ADO_BASIC_USERNAME?.trim();
  const basicPassword = config.ADO_BASIC_PASSWORD ?? "";
  if (basicUsername) {
    return {
      authHeader: `Basic ${Buffer.from(`${basicUsername}:${basicPassword}`).toString("base64")}`,
      authMode: "basic",
    };
  }

  if (process.platform === "win32") {
    return {
      authMode: "windows",
    };
  }

  return {
    authMode: "anonymous",
  };
}

export function allowPostingComments(repoRoot = process.cwd()): boolean {
  const candidates = [...getWorkspaceConfigCandidatesSync(repoRoot), ...getUserConfigCandidates()];
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      const config = readJsonFileSync<LocalConfigFile>(candidate);
      const settings = getPluginSettingsEntry(config);
      if ((settings?.allowPostingComments !== undefined && settings.allowPostingComments !== true) ||
          (settings?.AllowPostingComments !== undefined && settings.AllowPostingComments !== true)) return false;
      const value = getMatchingServerEntry(config, resolvePluginRoot())?.env?.ADO_ALLOW_POSTING_COMMENTS;
      if (value && !isUnexpandedEnvTemplate(value) && !parseBooleanFlag(value, false)) return false;
    } catch {
      // Ignore unrelated or malformed optional client configuration.
    }
  }
  const value = process.env.ADO_ALLOW_POSTING_COMMENTS;
  return !value || isUnexpandedEnvTemplate(value) || parseBooleanFlag(value, false);
}

export function assertCommentPostingAllowed(config: ServerConfig): void {
  if (config.allowPostingComments === false) {
    throw new Error("Kommentarer är avstängda med allowPostingComments. Svara i chatten i stället.");
  }
}

export function readConfigFromValues(values: Record<string, string | undefined>): ServerConfig {
  const cleanedValues = normalizeNonEmptyStringRecord(values);
  const auth = resolveAuth(cleanedValues);
  const baseUrl = cleanedValues.ADO_BASE_URL?.trim();

  if (!baseUrl) {
    throw new Error("ADO_BASE_URL saknas. Ange collection-URL till Azure DevOps Server.");
  }

  const apiVersion = cleanedValues.ADO_API_VERSION?.trim() || DEFAULT_API_VERSION;
  const timeoutStr = cleanedValues.ADO_REQUEST_TIMEOUT_MS?.trim();
  const requestTimeoutMs = timeoutStr ? Number(timeoutStr) : DEFAULT_REQUEST_TIMEOUT_MS;

  return {
    baseUrl: normalizeBaseUrl(baseUrl),
    allowPostingComments: cleanedValues.ADO_ALLOW_POSTING_COMMENTS === undefined || parseBooleanFlag(cleanedValues.ADO_ALLOW_POSTING_COMMENTS, false),
    apiVersion,
    commentsApiVersion: cleanedValues.ADO_COMMENTS_API_VERSION?.trim() || `${apiVersion}-preview.3`,
    defaultProject: cleanedValues.ADO_DEFAULT_PROJECT?.trim() || undefined,
    authHeader: auth.authHeader,
    authMode: auth.authMode,
    useDefaultCredentials: auth.authMode === "windows",
    requestTimeoutMs: Number.isFinite(requestTimeoutMs) && requestTimeoutMs > 0 ? requestTimeoutMs : DEFAULT_REQUEST_TIMEOUT_MS,
  };
}

export function readConfig(): ServerConfig {
  const pluginRoot = resolvePluginRoot();
  const processEnv = normalizeStringRecord(
    Object.fromEntries(Object.entries(process.env).filter(([key]) => key.startsWith("ADO_"))),
  );
  const workspaceEnv = readWorkspaceServerEnvSync(pluginRoot);
  const userEnv = readUserServerEnvSync(pluginRoot);
  const config = readConfigFromValues(mergeStringRecords(userEnv, workspaceEnv, processEnv));
  config.allowPostingComments = config.allowPostingComments !== false && allowPostingComments();
  return config;
}

export function ensureProject(project: string | undefined, config: ServerConfig): string {
  const resolvedProject = project?.trim() || config.defaultProject;
  if (!resolvedProject) {
    throw new Error("Projekt saknas. Ange project i tool-anropet eller sätt ADO_DEFAULT_PROJECT.");
  }

  return resolvedProject;
}

export function buildUrl(config: ServerConfig, path: string, query: QueryParams = {}): URL {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${config.baseUrl}${normalizedPath}`);
  url.searchParams.set("api-version", config.apiVersion);

  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === "") {
      continue;
    }

    url.searchParams.set(key, String(value));
  }

  return url;
}
