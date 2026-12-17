import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { adoRequest } from "../client/adoClient.js";
import { allowPostingComments } from "../config/index.js";
import {
  DEFAULT_AUTO_REVIEW_PROMPT_MAX_CHARS,
  ensureProject,
  MANAGED_HOOK_MARKER,
  readConfigFromValues,
  readJsonFile,
  readLocalAutomationSettings,
  resolvePluginRoot,
} from "../config/index.js";
import { DEFAULT_PR_REVIEW_TITLE } from "../formatters/comment.js";
import {
  addPullRequestComment,
  isGitCommitId,
  mapPullRequest,
  normalizeCommitId,
  waitForActivePullRequestOnBranch,
  waitForPullRequestSourceCommit,
} from "../services/prService.js";
import { getPullRequestDiffResult } from "../services/gitService.js";
import { listPullRequestWorkItems } from "../services/workItemService.js";
import type {
  AutoReviewStateFile,
  CollectionListResponse,
  PullRequestRelatedWorkItemSummary,
  PullRequestReviewState,
  RepositoryResponse,
  ServerConfig,
} from "../types/index.js";
import { encodePathSegment, truncate } from "../utils/text.js";
import { runGitCommand, resolveGitRepoRoot } from "./setup.js";

const execFileAsync = promisify(execFile);

export function normalizeRemoteIdentity(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  return value
    .trim()
    .replace(/\\/g, "/")
    .replace(/\.git$/i, "")
    .replace(/^[^@]+@/, "")
    .replace(/^ssh:\/\//i, "")
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

export async function resolveRepositoryForWorkspace(
  config: ServerConfig,
  project: string,
  repoRoot: string,
): Promise<RepositoryResponse> {
  const remoteUrl = await runGitCommand(["remote", "get-url", "origin"], repoRoot).catch(() => "");
  const normalizedRemoteUrl = normalizeRemoteIdentity(remoteUrl);
  const repositoriesResponse = await adoRequest<CollectionListResponse<RepositoryResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/git/repositories`,
  );
  const repositories = repositoriesResponse.value ?? [];

  if (normalizedRemoteUrl) {
    const exactMatch = repositories.find(
      (repository) => normalizeRemoteIdentity(repository.remoteUrl) === normalizedRemoteUrl,
    );
    if (exactMatch) {
      return exactMatch;
    }
  }

  const repoNameFromFolder = path.basename(repoRoot).toLowerCase();
  const nameMatch = repositories.find((repository) => repository.name?.trim().toLowerCase() === repoNameFromFolder);
  if (nameMatch) {
    return nameMatch;
  }

  throw new Error("Kunde inte matcha lokalt git-repo mot repository i Azure DevOps.");
}

export function getAutoReviewStatePath(repoRoot: string): string {
  return path.join(repoRoot, ".git", "ado-auto-review-state.json");
}

export async function readAutoReviewState(repoRoot: string): Promise<AutoReviewStateFile> {
  const statePath = getAutoReviewStatePath(repoRoot);
  if (!existsSync(statePath)) {
    return {};
  }

  try {
    return await readJsonFile<AutoReviewStateFile>(statePath);
  } catch {
    return {};
  }
}

export async function writeAutoReviewState(repoRoot: string, state: AutoReviewStateFile): Promise<void> {
  await writeFile(getAutoReviewStatePath(repoRoot), JSON.stringify(state, null, 2), "utf8");
}

export function buildPullRequestReviewPrompt(params: {
  project: string;
  repository: string;
  pullRequest: ReturnType<typeof mapPullRequest>;
  diff: Awaited<ReturnType<typeof getPullRequestDiffResult>>;
  relatedWorkItems: PullRequestRelatedWorkItemSummary[];
}): string {
  const fileSections = params.diff.files
    .map((file) => {
      const patch = typeof file.patch === "string" ? file.patch : `[${file.skippedReason ?? "ingen patch"}]`;
      return `Fil: ${file.path ?? file.originalPath ?? "(okänd)"}\nÄndring: ${file.changeType}\nPatch:\n${patch}`;
    })
    .join("\n\n---\n\n");
  const workItemSection =
    params.relatedWorkItems.length === 0
      ? "Inga relaterade work items hittades."
      : params.relatedWorkItems
          .map((workItem) =>
            [
              `Work item #${workItem.id}${workItem.type ? ` (${workItem.type})` : ""}`,
              workItem.title ? `Titel: ${workItem.title}` : undefined,
              workItem.state ? `Status: ${workItem.state}` : undefined,
              workItem.description ? `Beskrivning: ${workItem.description}` : undefined,
              workItem.acceptanceCriteria ? `Acceptanskriterier: ${workItem.acceptanceCriteria}` : undefined,
              workItem.reproductionSteps ? `Repro/övrig kontext: ${workItem.reproductionSteps}` : undefined,
            ]
              .filter((value): value is string => typeof value === "string" && value.length > 0)
              .join("\n"),
          )
          .join("\n\n---\n\n");

  return [
    "Gör en kortfattad men konkret kodgranskning på svenska av denna pull request.",
    "Fokusera på buggar, logiska fel, säkerhetsrisker, ohanterade exceptions, brister i validering och onödig eller misstänkt kod.",
    "Väg också in relaterade work items: om ändringen verkar lösa syftet i ärendet, om något viktigt saknas, eller om implementationen verkar gå emot kravet.",
    "Undvik stilkommentarer om de inte påverkar korrekthet tydligt.",
    "Formatera svaret som markdown anpassad för en pull request-kommentar.",
    "Använd korta rubriker och punktlistor när det gör innehållet lättare att skumma.",
    "Skriv bara själva granskningsinnehållet utan prefixet 'AI-genererad kommentar:' och utan titeln.",
    "",
    `Projekt: ${params.project}`,
    `Repository: ${params.repository}`,
    `Pull request: #${params.pullRequest.id} ${params.pullRequest.title}`,
    `Source ref: ${params.pullRequest.sourceRefName ?? ""}`,
    `Target ref: ${params.pullRequest.targetRefName ?? ""}`,
    `Source commit: ${params.diff.sourceCommitId}`,
    `Target commit: ${params.diff.targetCommitId}`,
    "",
    "Diffsammanfattning:",
    JSON.stringify(params.diff.diffSummary, null, 2),
    "",
    "Relaterade work items:",
    workItemSection,
    "",
    "Ändrade filer:",
    fileSections,
  ].join("\n");
}

export async function runConfiguredReviewCommand(command: string, prompt: string, repoRoot: string): Promise<string> {
  const tempDir = await mkdir(path.join(os.tmpdir(), "ado-auto-review"), { recursive: true }).then(() =>
    path.join(os.tmpdir(), "ado-auto-review"),
  );
  const promptFile = path.join(tempDir, `prompt-${Date.now()}-${Math.random().toString(16).slice(2)}.txt`);
  await writeFile(promptFile, prompt, "utf8");

  try {
    const isWindows = process.platform === "win32";
    const shell = isWindows ? "powershell.exe" : "bash";
    const shellArgs = isWindows
      ? [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          `$env:ADO_REVIEW_PROMPT_FILE='${promptFile.replace(/'/g, "''")}'; & ${command}`,
        ]
      : ["-lc", `ADO_REVIEW_PROMPT_FILE='${promptFile}' ${command}`];

    const { stdout } = await execFileAsync(shell, shellArgs, {
      cwd: repoRoot,
      env: {
        ...process.env,
        ADO_REVIEW_PROMPT_FILE: promptFile,
      },
      maxBuffer: 20 * 1024 * 1024,
    });

    const result = stdout.trim();
    if (!result) {
      throw new Error("Det konfigurerade granskningskommandot returnerade inget resultat.");
    }

    return result;
  } finally {
    await rm(promptFile, { force: true }).catch(() => undefined);
  }
}

export function truncateAutoReviewPromptForCli(prompt: string): string {
  if (prompt.length <= DEFAULT_AUTO_REVIEW_PROMPT_MAX_CHARS) {
    return prompt;
  }

  const notice = "\n\n... [prompten kortades ned för CLI-anrop]";
  return `${prompt.slice(0, DEFAULT_AUTO_REVIEW_PROMPT_MAX_CHARS - notice.length)}${notice}`;
}

export async function runBuiltInReviewCommand(prompt: string, repoRoot: string): Promise<string> {
  const truncatedPrompt = truncateAutoReviewPromptForCli(prompt);
  const shells = process.platform === "win32" ? ["pwsh", "powershell.exe"] : ["bash"];
  let lastError: unknown;

  for (const shell of shells) {
    try {
      const script = `copilot --non-interactive -p ${JSON.stringify(truncatedPrompt)}`;
      const { stdout } = await execFileAsync(shell, ["-NoProfile", "-NonInteractive", "-Command", script], {
        cwd: repoRoot,
        env: process.env,
        maxBuffer: 20 * 1024 * 1024,
      });

      const result = stdout.trim();
      if (result) {
        return result;
      }
    } catch (error) {
      lastError = error;
    }
  }

  throw (
    lastError ??
    new Error(
      "Kunde inte köra standardgranskning via Copilot CLI. Säkerställ att 'copilot' finns på PATH eller konfigurera automaticCodeReviewPRCommand.",
    )
  );
}

export async function generateAutoReviewText(
  prompt: string,
  repoRoot: string,
  configuredCommand?: string,
): Promise<string> {
  if (configuredCommand?.trim()) {
    return runConfiguredReviewCommand(configuredCommand.trim(), prompt, repoRoot);
  }

  return runBuiltInReviewCommand(prompt, repoRoot);
}

export function getManagedHookPath(repoRoot: string): string {
  return path.join(repoRoot, ".git", "hooks", "pre-push");
}

export function buildManagedHookScript(pluginRoot: string): string {
  const distEntry = path.join(pluginRoot, "dist", "index.js");
  const sourceEntry = path.join(pluginRoot, "src", "index.ts");
  const runner = existsSync(distEntry)
    ? `node "${distEntry.replace(/"/g, '\\"')}"`
    : `npx tsx "${sourceEntry.replace(/"/g, '\\"')}"`;

  return `#!/bin/sh
${MANAGED_HOOK_MARKER}
while read local_ref local_sha remote_ref remote_sha
do
  if [ -n "$remote_ref" ] && [ "$local_sha" != "0000000000000000000000000000000000000000" ]; then
    branch_name="\${remote_ref#refs/heads/}"
    ${runner} auto-review-trigger --repo-root "$(pwd)" --branch "$branch_name" --commit "$local_sha" >/dev/null 2>&1 &
  fi
done
exit 0
`;
}

export async function syncManagedHook(repoRoot: string, pluginRoot: string, enabled: boolean): Promise<void> {
  const hooksDir = path.join(repoRoot, ".git", "hooks");
  const hookPath = getManagedHookPath(repoRoot);

  if (!existsSync(hooksDir)) {
    return;
  }

  const existingContent = existsSync(hookPath) ? await readFile(hookPath, "utf8") : undefined;
  const isManaged = existingContent ? existingContent.includes(MANAGED_HOOK_MARKER) : false;

  if (!enabled) {
    if (isManaged) {
      await rm(hookPath, { force: true });
    }
    return;
  }

  const nextContent = buildManagedHookScript(pluginRoot);
  if (existingContent && !isManaged) {
    return;
  }

  await writeFile(hookPath, nextContent, "utf8");
  await chmod(hookPath, 0o755).catch(() => undefined);
}

export async function resolveWorkspaceRepoRoot(): Promise<string | undefined> {
  const candidates = [
    process.env.ADO_WORKSPACE_REPO_ROOT,
    process.env.INIT_CWD,
    process.cwd(),
  ].filter((value): value is string => typeof value === "string" && value.length > 0);

  for (const candidate of candidates) {
    const gitRepoRoot = await resolveGitRepoRoot(candidate);
    if (gitRepoRoot) {
      return gitRepoRoot;
    }
  }

  return undefined;
}

export async function maybeSyncAutoReviewHook(): Promise<void> {
  const pluginRoot = resolvePluginRoot();
  const repoRoot = await resolveWorkspaceRepoRoot();
  if (!repoRoot) {
    return;
  }

  const settings = await readLocalAutomationSettings(pluginRoot, repoRoot);
  if (!settings) {
    return;
  }

  await syncManagedHook(repoRoot, pluginRoot, settings.automaticCodeReviewPR);
}

export function parseCliArgs(argv: string[]): Map<string, string> {
  const result = new Map<string, string>();

  for (let index = 0; index < argv.length; index++) {
    const item = argv[index];
    if (!item.startsWith("--")) {
      continue;
    }

    const [key, inlineValue] = item.split("=", 2);
    if (inlineValue !== undefined) {
      result.set(key.slice(2), inlineValue);
      continue;
    }

    const nextItem = argv[index + 1];
    if (nextItem && !nextItem.startsWith("--")) {
      result.set(key.slice(2), nextItem);
      index++;
      continue;
    }

    result.set(key.slice(2), "true");
  }

  return result;
}

export async function runAutoReviewTrigger(argv: string[]): Promise<void> {
  const args = parseCliArgs(argv);
  const repoRoot = args.get("repo-root");
  const branch = args.get("branch");
  const expectedCommitId = args.get("commit");

  if (!repoRoot || !branch || !expectedCommitId) {
    throw new Error("auto-review-trigger kräver --repo-root, --branch och --commit.");
  }

  const pluginRoot = resolvePluginRoot();
  const settings = await readLocalAutomationSettings(pluginRoot, repoRoot);
  if (!settings?.automaticCodeReviewPR || !allowPostingComments(repoRoot)) {
    return;
  }

  const config = readConfigFromValues(settings.env);
  if (config.allowPostingComments === false) return;
  const project = ensureProject(undefined, config);
  const repository = await resolveRepositoryForWorkspace(config, project, repoRoot);
  const sourceRefName = `refs/heads/${branch}`;
  const selectedPullRequest = await waitForActivePullRequestOnBranch(
    config,
    project,
    repository.id ?? repository.name ?? "",
    sourceRefName,
  );

  if (!selectedPullRequest?.pullRequestId) {
    return;
  }

  const latestPullRequest = await waitForPullRequestSourceCommit(
    config,
    project,
    repository.id ?? repository.name ?? "",
    selectedPullRequest.pullRequestId,
    expectedCommitId,
  );

  const latestSourceCommitId = normalizeCommitId(latestPullRequest.lastMergeSourceCommit?.commitId);
  if (latestSourceCommitId !== normalizeCommitId(expectedCommitId)) {
    return;
  }

  const state = await readAutoReviewState(repoRoot);
  const stateKey = `${repository.id ?? repository.name}:${selectedPullRequest.pullRequestId}`;
  const existingState = state.pullRequests?.[stateKey];
  if (existingState?.lastReviewedSourceCommitId === latestSourceCommitId) {
    return;
  }

  const diff = await getPullRequestDiffResult(
    config,
    project,
    repository.id ?? repository.name ?? "",
    selectedPullRequest.pullRequestId,
    { maxFiles: 20, maxPatchLines: 500 },
  );
  const relatedWorkItems = await listPullRequestWorkItems(
    config,
    project,
    repository.id ?? repository.name ?? "",
    selectedPullRequest.pullRequestId,
  );

  const prompt = buildPullRequestReviewPrompt({
    project,
    repository: repository.name ?? repository.id ?? "",
    pullRequest: mapPullRequest(diff.pullRequest),
    diff,
    relatedWorkItems,
  });
  const reviewText = await generateAutoReviewText(prompt, repoRoot, settings.automaticCodeReviewPRCommand);
  const createdThread = await addPullRequestComment(
    config,
    project,
    repository.id ?? repository.name ?? "",
    selectedPullRequest.pullRequestId,
    DEFAULT_PR_REVIEW_TITLE,
    reviewText,
  );
  const rootComment = (createdThread.comments ?? [])[0];
  const nextState: PullRequestReviewState = {
    lastReviewedSourceCommitId: latestSourceCommitId,
    threadId: createdThread.id,
    commentId: rootComment?.id,
    updatedAt: new Date().toISOString(),
  };

  await writeAutoReviewState(repoRoot, {
    ...state,
    pullRequests: {
      ...(state.pullRequests ?? {}),
      [stateKey]: nextState,
    },
  });
}
