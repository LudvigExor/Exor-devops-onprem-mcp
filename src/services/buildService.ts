import { adoRequest } from "../client/adoClient.js";
import { buildUrl } from "../config/index.js";
import type {
  BuildResponse,
  BuildTimelineResponse,
  CollectionListResponse,
  ServerConfig,
} from "../types/index.js";
import { encodePathSegment, truncate } from "../utils/text.js";

export async function listBuilds(
  config: ServerConfig,
  project: string,
  options: {
    top?: number;
    branchName?: string;
    statusFilter?: string;
    definitionIds?: number[];
  } = {},
): Promise<BuildResponse[]> {
  const response = await adoRequest<CollectionListResponse<BuildResponse>>(
    config,
    `/${encodePathSegment(project)}/_apis/build/builds`,
    undefined,
    {
      "$top": options.top ?? 25,
      branchName: options.branchName,
      statusFilter: options.statusFilter,
      definitions: options.definitionIds?.join(","),
    },
  );

  return response.value ?? [];
}

export async function getBuild(
  config: ServerConfig,
  project: string,
  buildId: number,
): Promise<BuildResponse> {
  return adoRequest<BuildResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/build/builds/${buildId}`,
  );
}

export async function getBuildTimeline(
  config: ServerConfig,
  project: string,
  buildId: number,
): Promise<BuildTimelineResponse> {
  return adoRequest<BuildTimelineResponse>(
    config,
    `/${encodePathSegment(project)}/_apis/build/builds/${buildId}/timeline`,
  );
}

export async function getBuildLog(
  config: ServerConfig,
  project: string,
  buildId: number,
  logId: number,
  maxLines = 500,
): Promise<{ buildId: number; logId: number; text: string; truncated: boolean }> {
  const path = `/${encodePathSegment(project)}/_apis/build/builds/${buildId}/logs/${logId}`;

  if (config.useDefaultCredentials) {
    // Via PowerShell
    const content = await adoRequest<string>(config, path);
    const text = typeof content === "string" ? content : JSON.stringify(content, null, 2);
    const lines = text.split(/\r?\n/);
    const truncated = lines.length > maxLines;
    return {
      buildId,
      logId,
      text: truncated ? `${lines.slice(-maxLines).join("\n")}\n... [visar de sista ${maxLines} raderna]` : text,
      truncated,
    };
  }

  const url = buildUrl(config, path);
  const headers = new Headers();
  headers.set("Accept", "text/plain");

  if (config.authHeader) {
    headers.set("Authorization", config.authHeader);
  }

  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`Kunde inte hämta bygglogg (${response.status} ${response.statusText}): ${truncate(await response.text())}`);
  }

  const rawText = await response.text();
  const lines = rawText.split(/\r?\n/);
  const truncated = lines.length > maxLines;

  return {
    buildId,
    logId,
    text: truncated ? `${lines.slice(-maxLines).join("\n")}\n... [visar de sista ${maxLines} raderna]` : rawText,
    truncated,
  };
}
