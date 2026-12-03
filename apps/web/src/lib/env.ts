export interface ServerEnv {
  readonly apiBaseUrl: string;
  readonly authCookieName: string;
}

export function getServerEnv(): ServerEnv {
  return {
    apiBaseUrl: process.env.API_URL ?? 'http://localhost:4000',
    authCookieName: process.env.AUTH_COOKIE_NAME ?? 'ob_session',
  };
}
