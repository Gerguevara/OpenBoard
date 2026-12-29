import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type { EnvConfig } from '../config/env.schema';
import type { AuthService } from './auth.service';
import { CognitoOidcService } from './cognito-oidc.service';

describe('CognitoOidcService', () => {
  it('builds OAuth2 + PKCE S256 authorize URL for Google identity provider when AUTH_MODE=cognito', () => {
    const values: Partial<EnvConfig> = {
      AUTH_COOKIE_SECRET: 'test-secret-with-at-least-32-characters!!',
      COGNITO_DOMAIN: 'https://openboard-prod.auth.us-east-1.amazoncognito.com',
      COGNITO_REGION: 'us-east-1',
      COGNITO_USER_POOL_ID: 'us-east-1_abc123',
      COGNITO_CLIENT_ID: 'cognito-client-1',
      COGNITO_REDIRECT_URI:
        'https://openboard.example.com/api/v1/auth/cognito/callback',
    };

    const configMock = {
      get: vi.fn((key: keyof EnvConfig) => values[key]),
    } as unknown as ConfigService<EnvConfig, true>;

    const authMock = {
      getAuthMode: vi.fn().mockReturnValue('cognito'),
    } as unknown as AuthService;

    const service = new CognitoOidcService(configMock, authMock);
    const { url, signedStateCookie } = service.buildAuthorizeRedirect({
      provider: 'Google',
      redirectTo: '/acme',
    });

    const parsed = new URL(url);
    expect(parsed.origin).toBe(
      'https://openboard-prod.auth.us-east-1.amazoncognito.com',
    );
    expect(parsed.pathname).toBe('/oauth2/authorize');
    expect(parsed.searchParams.get('identity_provider')).toBe('Google');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(signedStateCookie.split('.')).toHaveLength(2);
  });

  it('rejects Cognito authorize flow when AUTH_MODE is dev', () => {
    const configMock = {
      get: vi.fn(),
    } as unknown as ConfigService<EnvConfig, true>;
    const authMock = {
      getAuthMode: vi.fn().mockReturnValue('dev'),
    } as unknown as AuthService;

    const service = new CognitoOidcService(configMock, authMock);
    expect(() => service.buildAuthorizeRedirect({ provider: 'Microsoft' })).toThrow(
      ForbiddenException,
    );
  });
});
