import fs from 'node:fs';
import path from 'node:path';

export interface ServerEnv {
  readonly apiBaseUrl: string;
  readonly authCookieName: string;
}

function parseDotEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith('#')) {
      continue;
    }
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function resolveDefaultEnvFiles(): readonly string[] {
  const cwd = process.cwd();
  return [
    path.resolve(cwd, '.env'),
    path.resolve(cwd, '../../.env'),
  ];
}

export function loadFallbackEnvMap(
  candidatePaths: readonly string[] = resolveDefaultEnvFiles(),
): Record<string, string> {
  const merged: Record<string, string> = {};
  // Read root first, then local cwd so closer .env overrides root .env
  for (const filePath of [...candidatePaths].reverse()) {
    if (fs.existsSync(filePath)) {
      const parsed = parseDotEnvContent(fs.readFileSync(filePath, 'utf8'));
      Object.assign(merged, parsed);
    }
  }
  return merged;
}

export function getServerEnv(
  envSource: NodeJS.ProcessEnv = process.env,
  fallbackPaths?: readonly string[],
): ServerEnv {
  const fileValues = loadFallbackEnvMap(fallbackPaths);
  const apiBaseUrl =
    envSource.API_URL ?? fileValues.API_URL ?? 'http://localhost:4000';
  const authCookieName =
    envSource.AUTH_COOKIE_NAME ?? fileValues.AUTH_COOKIE_NAME ?? 'ob_session';

  return {
    apiBaseUrl,
    authCookieName,
  };
}
