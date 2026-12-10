import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildUrl } from "../config/index.js";
import type { QueryParams, ServerConfig } from "../types/index.js";
import { truncate } from "../utils/text.js";

const execFileAsync = promisify(execFile);

export class AdoHttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "AdoHttpError";
  }
}

export async function execPowerShellEncodedScript(
  encodedScript: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
) {
  const shells = process.platform === "win32" ? ["pwsh", "powershell.exe"] : ["pwsh"];
  let lastError: unknown;

  for (const shell of shells) {
    try {
      const result = await execFileAsync(shell, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encodedScript], {
        env,
        maxBuffer: 15 * 1024 * 1024,
        timeout: timeoutMs,
      });
      return {
        shell,
        ...result,
      };
    } catch (error) {
      lastError = error;
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }
  }

  throw lastError ?? new Error("Kunde inte starta PowerShell.");
}

export async function powershellAdoRequest<T>(
  config: ServerConfig,
  path: string,
  init?: RequestInit,
  query?: QueryParams,
): Promise<T> {
  const timeoutMs = config.requestTimeoutMs ?? 45000;
  const url = buildUrl(config, path, query).toString();
  const method = init?.method ?? "GET";
  const body = typeof init?.body === "string" ? init.body : "";
  const script = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$WarningPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$headers = @{ Accept = 'application/json' }
$params = @{
  Uri = $env:REQUEST_URL
  Method = $env:REQUEST_METHOD
  UseDefaultCredentials = $true
  Headers = $headers
}
if ($PSVersionTable.PSVersion.Major -ge 6) {
  $params['AllowUnencryptedAuthentication'] = $true
}
if ($env:REQUEST_BODY) {
  $params['ContentType'] = 'application/json'
  $params['Body'] = $env:REQUEST_BODY
}
try {
  $response = Invoke-RestMethod @params
} catch {
  if ($null -ne $_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) {
    [Console]::Error.Write('ADO_HTTP_404')
    exit 1
  }
  throw
}
if ($null -eq $response) {
  [Console]::Out.Write('null')
} else {
  [Console]::Out.Write(($response | ConvertTo-Json -Depth 100 -Compress))
}
`;
  const encodedScript = Buffer.from(script, "utf16le").toString("base64");
  let result: Awaited<ReturnType<typeof execPowerShellEncodedScript>>;
  try {
    result = await execPowerShellEncodedScript(
      encodedScript,
      {
        ...process.env,
        REQUEST_URL: url,
        REQUEST_METHOD: method,
        REQUEST_BODY: body,
      },
      timeoutMs,
    );
  } catch (error) {
    if ((error as { stderr?: string }).stderr?.trim() === "ADO_HTTP_404") {
      throw new AdoHttpError(404, "Azure DevOps-anrop misslyckades (404).");
    }
    throw error;
  }
  const { stdout, stderr } = result;

  if (stderr?.trim()) {
    throw new Error(truncate(stderr.trim()));
  }

  try {
    return JSON.parse(stdout) as T;
  } catch (error) {
    throw new Error(`Kunde inte tolka JSON-svar från PowerShell-anrop: ${truncate(String(error))}`);
  }
}

export async function adoRequest<T>(
  config: ServerConfig,
  path: string,
  init?: RequestInit,
  query?: QueryParams,
): Promise<T> {
  if (config.useDefaultCredentials) {
    return powershellAdoRequest<T>(config, path, init, query);
  }

  const timeoutMs = config.requestTimeoutMs ?? 45000;
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");

  if (init?.body) {
    headers.set("Content-Type", "application/json");
  }

  if (config.authHeader) {
    headers.set("Authorization", config.authHeader);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(buildUrl(config, path, query), {
      ...init,
      headers,
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = truncate(await response.text());
      throw new AdoHttpError(response.status, `Azure DevOps-anrop misslyckades (${response.status} ${response.statusText}): ${body}`);
    }

    return (await response.json()) as T;
  } catch (error) {
    if ((error as { name?: string }).name === "AbortError") {
      throw new Error(`Azure DevOps-anrop nådde timeout efter ${timeoutMs / 1000}s`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}
