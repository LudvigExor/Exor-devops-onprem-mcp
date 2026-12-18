import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { promisify } from "node:util";
import {
  DEFAULT_API_VERSION,
  getSetupUserConfigTargets,
  MANAGED_AGENT_GUIDE_END,
  MANAGED_AGENT_GUIDE_START,
  normalizePathForComparison,
  readOptionalJsonObject,
  resolvePluginRoot,
  resolveServerContainerProperty,
  SERVER_NAME,
} from "../config/index.js";
import type { LocalConfigFile, LocalConfigServerEntry, SetupCommandOptions } from "../types/index.js";
import { jsonStringify, parseBooleanFlag } from "../utils/text.js";

const execFileAsync = promisify(execFile);

export async function runGitCommand(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    env: process.env,
    maxBuffer: 1024 * 1024,
  });
  return stdout.trim();
}

export async function resolveGitRepoRoot(startDir: string): Promise<string | undefined> {
  try {
    const resolved = await runGitCommand(["rev-parse", "--show-toplevel"], startDir);
    return resolved || undefined;
  } catch {
    return undefined;
  }
}

export function buildSetupServerEnv(options: SetupCommandOptions): Record<string, string> {
  const env: Record<string, string> = {
    ADO_BASE_URL: options.baseUrl,
  };

  if (options.defaultProject) {
    env.ADO_DEFAULT_PROJECT = options.defaultProject;
  }

  if (options.apiVersion && options.apiVersion !== DEFAULT_API_VERSION) {
    env.ADO_API_VERSION = options.apiVersion;
  }

  return env;
}

export function buildSetupEntryCommand(pluginRoot: string) {
  const distEntry = path.join(pluginRoot, "dist", "index.js");
  const sourceEntry = path.join(pluginRoot, "src", "index.ts");

  if (existsSync(distEntry)) {
    return {
      command: "node",
      args: [distEntry],
    };
  }

  return {
    command: "npx",
    args: ["tsx", sourceEntry],
  };
}

export function buildRepoServerEntry(serverName: string, pluginRoot: string, options: SetupCommandOptions): LocalConfigServerEntry {
  const entry = buildSetupEntryCommand(pluginRoot);
  return {
    type: "stdio",
    command: entry.command,
    args: entry.args,
    env: buildSetupServerEnv(options),
  };
}

export function buildSetupUserServerEnv(options: SetupCommandOptions): Record<string, string> {
  const env: Record<string, string> = {
    ADO_BASE_URL: options.baseUrl,
  };

  if (options.defaultProject) {
    env.ADO_DEFAULT_PROJECT = options.defaultProject;
  }

  if (options.useDefaultCredentials) {
    env.ADO_USE_DEFAULT_CREDENTIALS = "true";
  }

  return env;
}

export function buildUserServerEntry(serverName: string, pluginRoot: string, options: SetupCommandOptions): LocalConfigServerEntry {
  const entry = buildSetupEntryCommand(pluginRoot);
  return {
    type: "stdio",
    command: entry.command,
    args: entry.args,
    env: buildSetupUserServerEnv(options),
  };
}

export function getManagedAgentGuideText(serverName: string): string {
  return [
    MANAGED_AGENT_GUIDE_START,
    "## Azure DevOps on-prem",
    "",
    `- Använd MCP-servern \`${serverName}\` för Azure DevOps Server / TFS on-prem.`,
    "- Läs i första hand work items, PR:er, diffar, commits och builds via MCP-verktygen.",
    "- Tillåtna skrivoperationer är endast work item-kommentarer och PR-kommentarer.",
    "- När användaren vill posta en kommentar, använd denna servers kommentarverktyg: ado_add_pull_request_comment för en ny PR-kommentar, ado_reply_pull_request_thread för trådsvar och ado_add_work_item_comment för ärenden. Använd motsvarande update-verktyg för uppdateringar.",
    "- Kontrollera kommentarstillstånd med ado_connection_info. Om kommentarsskrivning är avstängd, verktyget saknas eller anropet misslyckas: skriv resultatet i chatten och kringgå inte spärren med andra verktyg eller direkta API-anrop.",
    "- Verktygen lägger automatiskt till AI-prefixet; använd normalt titeln Kodgranskning av AI för PR-granskningar. Respektera önskemål om enbart analys i chatten.",
    "- Ändra inte work item-status eller fält via MCP.",
    "- Godkänn, avböj eller merga inte pull requests via MCP.",
    "- När PR-kodgranskning efterfrågas, posta en sammanfattande kommentar i PR:n om det är tillåtet och användaren inte bett om enbart analys.",
    "- När kodgranskning utgår från ett work item, hitta associerade completed PR:er/commits och posta sammanfattningen i ärendet om det är tillåtet och användaren inte bett om enbart analys.",
    "- Håll AI-kommentarer korta, konkreta och på samma språk som underlaget.",
    "- Svenska tecken (å, ä, ö) ska bevaras när texten är på svenska.",
    MANAGED_AGENT_GUIDE_END,
  ].join("\n");
}

export function upsertManagedBlock(
  content: string | undefined,
  block: string,
  startMarker: string,
  endMarker: string,
): string {
  const normalized = (content ?? "").trim();
  const pattern = new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`, "g");

  if (pattern.test(normalized)) {
    return normalized.replace(pattern, block).trimEnd() + "\n";
  }

  if (normalized.length === 0) {
    return `${block}\n`;
  }

  return `${normalized}\n\n${block}\n`;
}

export async function resolveSetupRepoRoot(explicitRepoRoot: string | undefined, pluginRoot: string): Promise<string> {
  const candidate = explicitRepoRoot ? path.resolve(explicitRepoRoot) : process.cwd();
  const gitRepoRoot = await resolveGitRepoRoot(candidate);
  const repoRoot = gitRepoRoot ? path.resolve(gitRepoRoot) : candidate;

  if (!explicitRepoRoot && normalizePathForComparison(repoRoot) === normalizePathForComparison(pluginRoot)) {
    throw new Error("Setup kördes i plugin-repot. Kör kommandot från målrepoet eller ange --repo-root.");
  }

  return repoRoot;
}

export async function promptSetupValue(question: string, defaultValue?: string): Promise<string | undefined> {
  const canPrompt = process.stdin.isTTY && process.stdout.isTTY;
  if (!canPrompt) {
    return defaultValue;
  }

  const rl = createInterface({ input, output });
  try {
    const promptText = defaultValue ? `${question} [${defaultValue}]: ` : `${question}: `;
    const answer = await rl.question(promptText);
    const trimmed = answer.trim();
    return trimmed.length > 0 ? trimmed : defaultValue;
  } finally {
    rl.close();
  }
}

export async function resolveSetupValue(
  value: string | undefined,
  question: string,
  defaultValue?: string,
): Promise<string | undefined> {
  if (value !== undefined && value.trim().length > 0) {
    return value.trim();
  }

  return promptSetupValue(question, defaultValue);
}

export async function resolveSetupOptions(
  parsedArgs: Map<string, string>,
  pluginRoot: string,
  repoRoot: string,
): Promise<SetupCommandOptions> {
  const serverName = parsedArgs.get("server-name")?.trim() || SERVER_NAME;
  const baseUrlCandidate = parsedArgs.get("base-url") ?? process.env.ADO_BASE_URL;
  const baseUrl = await resolveSetupValue(
    baseUrlCandidate,
    "Ange Azure DevOps collection-URL (t.ex. http://tfs.company.local:8080/tfs/DefaultCollection)",
  );

  if (!baseUrl) {
    throw new Error("Base URL krävs för setup.");
  }

  const defaultProjectCandidate = parsedArgs.get("default-project") ?? process.env.ADO_DEFAULT_PROJECT;
  const defaultProject = await resolveSetupValue(
    defaultProjectCandidate,
    "Ange standardprojekt i Azure DevOps (valfritt, enter för att hoppa över)",
  );

  const apiVersion = parsedArgs.get("api-version")?.trim() || process.env.ADO_API_VERSION?.trim() || DEFAULT_API_VERSION;
  const commentsApiVersion =
    parsedArgs.get("comments-api-version")?.trim() ||
    process.env.ADO_COMMENTS_API_VERSION?.trim() ||
    `${apiVersion}-preview.3`;

  const useDefaultCredentialsFlag =
    parsedArgs.get("use-default-credentials") ?? process.env.ADO_USE_DEFAULT_CREDENTIALS;
  const useDefaultCredentials = parseBooleanFlag(useDefaultCredentialsFlag, process.platform === "win32");

  const writeUserConfigFlag = parsedArgs.get("write-user-config");
  const writeUserConfig = parseBooleanFlag(writeUserConfigFlag, true);

  return {
    repoRoot,
    serverName,
    baseUrl,
    defaultProject: defaultProject || undefined,
    apiVersion,
    commentsApiVersion,
    useDefaultCredentials,
    pat: parsedArgs.get("pat") ?? process.env.ADO_PAT,
    basicUsername: parsedArgs.get("basic-username") ?? process.env.ADO_BASIC_USERNAME,
    basicPassword: parsedArgs.get("basic-password") ?? process.env.ADO_BASIC_PASSWORD,
    authHeader: parsedArgs.get("auth-header") ?? process.env.ADO_AUTH_HEADER,
    writeUserConfig,
  };
}

export async function writeSetupRepoConfig(pluginRoot: string, options: SetupCommandOptions): Promise<string> {
  const repoConfigPath = path.join(options.repoRoot, ".mcp.json");
  const existingConfig = await readOptionalJsonObject(repoConfigPath);
  const containerProperty = resolveServerContainerProperty(existingConfig);
  const currentServers = (existingConfig[containerProperty] as Record<string, unknown> | undefined) ?? {};

  const nextConfig: Record<string, unknown> = {
    ...existingConfig,
    [containerProperty]: {
      ...currentServers,
      [options.serverName]: buildRepoServerEntry(options.serverName, pluginRoot, options),
    },
  };

  await writeFile(repoConfigPath, `${jsonStringify(nextConfig)}\n`, "utf8");
  return repoConfigPath;
}

export async function writeSetupUserConfigs(pluginRoot: string, options: SetupCommandOptions): Promise<string[]> {
  const writtenPaths: string[] = [];
  const targets = getSetupUserConfigTargets();

  for (const targetPath of targets) {
    try {
      await mkdir(path.dirname(targetPath), { recursive: true });
      const existingConfig = await readOptionalJsonObject(targetPath);
      const containerProperty = resolveServerContainerProperty(existingConfig);
      const currentServers = (existingConfig[containerProperty] as Record<string, unknown> | undefined) ?? {};

      const nextConfig: Record<string, unknown> = {
        ...existingConfig,
        [containerProperty]: {
          ...currentServers,
          [options.serverName]: buildUserServerEntry(options.serverName, pluginRoot, options),
        },
      };

      await writeFile(targetPath, `${jsonStringify(nextConfig)}\n`, "utf8");
      writtenPaths.push(targetPath);
    } catch {
      // Ignorera felaktiga användarvägar
    }
  }

  return writtenPaths;
}

export async function writeSetupAgentGuide(repoRoot: string, serverName: string): Promise<string> {
  const guidePath = path.join(repoRoot, "AGENTS.md");
  let existingContent: string | undefined;

  if (existsSync(guidePath)) {
    existingContent = await readFile(guidePath, "utf8");
  }

  const nextContent = upsertManagedBlock(
    existingContent,
    getManagedAgentGuideText(serverName),
    MANAGED_AGENT_GUIDE_START,
    MANAGED_AGENT_GUIDE_END,
  );

  await writeFile(guidePath, nextContent, "utf8");
  return guidePath;
}

export async function runSetupCommand(parsedArgs: Map<string, string>): Promise<void> {
  const pluginRoot = resolvePluginRoot();
  const repoRoot = await resolveSetupRepoRoot(parsedArgs.get("repo-root"), pluginRoot);
  const options = await resolveSetupOptions(parsedArgs, pluginRoot, repoRoot);

  const repoConfigPath = await writeSetupRepoConfig(pluginRoot, options);
  const guidePath = await writeSetupAgentGuide(repoRoot, options.serverName);
  const userConfigPaths = options.writeUserConfig ? await writeSetupUserConfigs(pluginRoot, options) : [];

  const lines = [
    `Setup slutförd för ${options.serverName}:`,
    `- Repo-konfig: ${repoConfigPath}`,
    `- Agentguide: ${guidePath}`,
    userConfigPaths.length > 0 ? `- Skrev användarkonfig till:\n  ${userConfigPaths.join("\n  ")}` : undefined,
  ];

  console.log(lines.filter((line): line is string => typeof line === "string").join("\n"));
}
