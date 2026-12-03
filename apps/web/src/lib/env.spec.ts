import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { getServerEnv } from './env';

const tempDirs: string[] = [];

function createTempEnvFile(contents: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'openboard-env-test-'));
  tempDirs.push(dir);
  const envPath = path.join(dir, '.env');
  fs.writeFileSync(envPath, contents, 'utf8');
  return envPath;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('getServerEnv', () => {
  it('loads API_URL and AUTH_COOKIE_NAME from shared fallback .env when unset in process.env', () => {
    const rootEnv = createTempEnvFile(
      [
        '# Shared root env',
        'API_URL=http://localhost:4555',
        'AUTH_COOKIE_NAME=custom_ob_cookie',
      ].join('\n'),
    );

    const env = getServerEnv({ NODE_ENV: 'test' }, [rootEnv]);
    expect(env.apiBaseUrl).toBe('http://localhost:4555');
    expect(env.authCookieName).toBe('custom_ob_cookie');
  });

  it('gives explicit process.env variables precedence over fallback .env', () => {
    const rootEnv = createTempEnvFile(
      [
        'API_URL=http://localhost:4555',
        'AUTH_COOKIE_NAME=custom_ob_cookie',
      ].join('\n'),
    );

    const env = getServerEnv(
      {
        NODE_ENV: 'test',
        API_URL: 'http://api.internal:9000',
        AUTH_COOKIE_NAME: 'override_cookie',
      },
      [rootEnv],
    );
    expect(env.apiBaseUrl).toBe('http://api.internal:9000');
    expect(env.authCookieName).toBe('override_cookie');
  });
});
