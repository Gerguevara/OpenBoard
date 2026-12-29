import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify as cryptoVerify,
  type JsonWebKey,
} from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CognitoProviderInfo, SessionUser } from '@openboard/shared';
import type { EnvConfig } from '../config/env.schema';
import { AuthService } from './auth.service';

const OIDC_STATE_TTL_MS = 5 * 60 * 1000;
const JWKS_CACHE_TTL_MS = 60 * 60 * 1000;

interface OidcStatePayload {
  readonly state: string;
  readonly codeVerifier: string;
  readonly redirectTo: string;
  readonly issuedAt: number;
}

interface CognitoIdTokenClaims {
  readonly sub: string;
  readonly iss: string;
  readonly aud: string;
  readonly exp: number;
  readonly email?: string;
  readonly email_verified?: boolean;
  readonly name?: string;
  readonly given_name?: string;
  readonly picture?: string;
}

interface JwksResponse {
  readonly keys: ReadonlyArray<JsonWebKey & { readonly kid?: string }>;
}

@Injectable()
export class CognitoOidcService {
  private jwksCache: {
    readonly fetchedAt: number;
    readonly keys: ReadonlyArray<JsonWebKey & { readonly kid?: string }>;
  } | null = null;

  constructor(
    private readonly config: ConfigService<EnvConfig, true>,
    private readonly authService: AuthService,
  ) {}

  getOidcStateCookieName(): string {
    return 'ob_oidc_state';
  }

  getProviderInfo(): CognitoProviderInfo {
    const authMode = this.authService.getAuthMode();
    const cognitoConfigured = Boolean(
      this.config.get('COGNITO_DOMAIN', { infer: true }) &&
        this.config.get('COGNITO_USER_POOL_ID', { infer: true }) &&
        this.config.get('COGNITO_CLIENT_ID', { infer: true }) &&
        this.config.get('COGNITO_REDIRECT_URI', { infer: true }),
    );

    return {
      authMode,
      cognitoConfigured,
      providers: ['Google', 'Microsoft', 'Cognito'],
    };
  }

  buildAuthorizeRedirect(params: {
    readonly provider?: string;
    readonly redirectTo?: string;
  }): { readonly url: string; readonly signedStateCookie: string } {
    const cfg = this.assertCognitoConfig();

    const state = randomBytes(18).toString('base64url');
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    const safeRedirect =
      params.redirectTo && params.redirectTo.startsWith('/')
        ? params.redirectTo
        : '/';

    const statePayload: OidcStatePayload = {
      state,
      codeVerifier,
      redirectTo: safeRedirect,
      issuedAt: Date.now(),
    };

    const signedStateCookie = this.signStatePayload(statePayload);

    const authorizeUrl = new URL(`${cfg.domain}/oauth2/authorize`);
    authorizeUrl.searchParams.set('client_id', cfg.clientId);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('scope', 'openid email profile');
    authorizeUrl.searchParams.set('redirect_uri', cfg.redirectUri);
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
    authorizeUrl.searchParams.set('code_challenge', codeChallenge);

    if (
      params.provider === 'Google' ||
      params.provider === 'Microsoft'
    ) {
      authorizeUrl.searchParams.set('identity_provider', params.provider);
    }

    return {
      url: authorizeUrl.toString(),
      signedStateCookie,
    };
  }

  async handleCallback(params: {
    readonly code: string | undefined;
    readonly state: string | undefined;
    readonly signedStateCookie: string | undefined;
  }): Promise<{
    readonly user: SessionUser;
    readonly sessionToken: string;
    readonly redirectTo: string;
  }> {
    const cfg = this.assertCognitoConfig();

    if (!params.code || !params.state) {
      throw new BadRequestException('Missing OAuth2 code or state parameter');
    }

    const statePayload = this.verifyStatePayload(params.signedStateCookie);
    const expectedBuf = Buffer.from(statePayload.state, 'utf8');
    const actualBuf = Buffer.from(params.state, 'utf8');
    if (
      expectedBuf.length !== actualBuf.length ||
      !timingSafeEqual(expectedBuf, actualBuf)
    ) {
      throw new UnauthorizedException('OAuth2 state mismatch');
    }

    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: cfg.clientId,
      code: params.code,
      redirect_uri: cfg.redirectUri,
      code_verifier: statePayload.codeVerifier,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (cfg.clientSecret) {
      const basic = Buffer.from(
        `${cfg.clientId}:${cfg.clientSecret}`,
        'utf8',
      ).toString('base64');
      headers['Authorization'] = `Basic ${basic}`;
    }

    const tokenRes = await fetch(`${cfg.domain}/oauth2/token`, {
      method: 'POST',
      headers,
      body: tokenBody.toString(),
    });

    if (!tokenRes.ok) {
      throw new UnauthorizedException('Failed to exchange Cognito authorization code');
    }

    const tokenJson = (await tokenRes.json()) as { id_token?: unknown };
    if (typeof tokenJson.id_token !== 'string') {
      throw new UnauthorizedException('Cognito response did not include id_token');
    }

    const claims = await this.verifyIdToken(tokenJson.id_token, cfg);
    if (!claims.email) {
      throw new UnauthorizedException('Cognito ID token missing email claim');
    }

    const displayName =
      claims.name ??
      claims.given_name ??
      claims.email.split('@')[0] ??
      'OpenBoard User';

    const provisioned = await this.authService.provisionExternalUser({
      externalSub: claims.sub,
      email: claims.email,
      emailVerified: claims.email_verified !== false,
      name: displayName,
      avatarUrl: claims.picture ?? null,
    });

    return {
      user: provisioned.user,
      sessionToken: provisioned.token,
      redirectTo: statePayload.redirectTo,
    };
  }

  buildCognitoLogoutUrl(): string | null {
    if (this.authService.getAuthMode() !== 'cognito') {
      return null;
    }
    const domain = this.config.get('COGNITO_DOMAIN', { infer: true });
    const clientId = this.config.get('COGNITO_CLIENT_ID', { infer: true });
    const webUrl = this.config.get('WEB_URL', { infer: true });
    if (!domain || !clientId) {
      return null;
    }
    const url = new URL(`${domain.replace(/\/$/, '')}/logout`);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('logout_uri', webUrl);
    return url.toString();
  }

  private assertCognitoConfig(): {
    readonly domain: string;
    readonly region: string;
    readonly userPoolId: string;
    readonly clientId: string;
    readonly clientSecret: string | undefined;
    readonly redirectUri: string;
  } {
    if (this.authService.getAuthMode() !== 'cognito') {
      throw new ForbiddenException(
        'Cognito OIDC endpoints require AUTH_MODE="cognito"',
      );
    }

    const domain = this.config.get('COGNITO_DOMAIN', { infer: true });
    const region = this.config.get('COGNITO_REGION', { infer: true });
    const userPoolId = this.config.get('COGNITO_USER_POOL_ID', { infer: true });
    const clientId = this.config.get('COGNITO_CLIENT_ID', { infer: true });
    const clientSecret = this.config.get('COGNITO_CLIENT_SECRET', {
      infer: true,
    });
    const redirectUri = this.config.get('COGNITO_REDIRECT_URI', {
      infer: true,
    });

    if (!domain || !userPoolId || !clientId || !redirectUri) {
      throw new BadRequestException(
        'Cognito configuration is incomplete (COGNITO_DOMAIN, COGNITO_USER_POOL_ID, COGNITO_CLIENT_ID, COGNITO_REDIRECT_URI)',
      );
    }

    return {
      domain: domain.replace(/\/$/, ''),
      region,
      userPoolId,
      clientId,
      clientSecret,
      redirectUri,
    };
  }

  private async verifyIdToken(
    idToken: string,
    cfg: {
      readonly region: string;
      readonly userPoolId: string;
      readonly clientId: string;
    },
  ): Promise<CognitoIdTokenClaims> {
    const parts = idToken.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Malformed JWT id_token');
    }
    const [headerB64, payloadB64, signatureB64] = parts;
    if (!headerB64 || !payloadB64 || !signatureB64) {
      throw new UnauthorizedException('Malformed JWT id_token');
    }

    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8'),
    ) as { kid?: unknown; alg?: unknown };

    if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
      throw new UnauthorizedException('Unsupported JWT algorithm or missing kid');
    }

    const issuer = `https://cognito-idp.${cfg.region}.amazonaws.com/${cfg.userPoolId}`;
    const jwk = await this.findJwk(issuer, header.kid);
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });

    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const signature = Buffer.from(signatureB64, 'base64url');
    const valid = cryptoVerify('RSA-SHA256', signingInput, publicKey, signature);

    if (!valid) {
      throw new UnauthorizedException('Invalid Cognito JWT signature');
    }

    const claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as CognitoIdTokenClaims;

    if (claims.iss !== issuer) {
      throw new UnauthorizedException('Invalid JWT issuer');
    }

    if (claims.aud !== cfg.clientId) {
      throw new UnauthorizedException('Invalid JWT audience');
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (!claims.exp || claims.exp < nowSeconds) {
      throw new UnauthorizedException('Cognito ID token has expired');
    }

    return claims;
  }

  private async findJwk(
    issuer: string,
    kid: string,
  ): Promise<JsonWebKey & { readonly kid?: string }> {
    const now = Date.now();
    if (!this.jwksCache || now - this.jwksCache.fetchedAt > JWKS_CACHE_TTL_MS) {
      const res = await fetch(`${issuer}/.well-known/jwks.json`);
      if (!res.ok) {
        throw new UnauthorizedException('Unable to fetch Cognito JWKS');
      }
      const data = (await res.json()) as JwksResponse;
      this.jwksCache = { fetchedAt: now, keys: data.keys };
    }

    const match = this.jwksCache.keys.find((k) => k.kid === kid);
    if (!match) {
      throw new UnauthorizedException('Matching JWK kid not found in Cognito JWKS');
    }
    return match;
  }

  private signStatePayload(payload: OidcStatePayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const secret = this.config.get('AUTH_COOKIE_SECRET', { infer: true });
    const sig = createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyStatePayload(cookie: string | undefined): OidcStatePayload {
    if (!cookie) {
      throw new UnauthorizedException('Missing OIDC state cookie');
    }
    const [encoded, providedSig] = cookie.split('.');
    if (!encoded || !providedSig) {
      throw new UnauthorizedException('Malformed OIDC state cookie');
    }
    const secret = this.config.get('AUTH_COOKIE_SECRET', { infer: true });
    const expectedSig = createHmac('sha256', secret)
      .update(encoded)
      .digest('base64url');

    const a = Buffer.from(providedSig, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid OIDC state signature');
    }

    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as OidcStatePayload;

    if (Date.now() - parsed.issuedAt > OIDC_STATE_TTL_MS) {
      throw new UnauthorizedException('OIDC login state expired');
    }

    return parsed;
  }
}
