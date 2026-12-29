import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type {
  CognitoProviderInfo,
  DevUsersResponse,
  SessionUser,
} from '@openboard/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { CognitoOidcService } from './cognito-oidc.service';
import { DevLoginDto } from './dto/dev-login.dto';
import { SessionGuard } from './guards/session.guard';

interface RequestWithCookies extends Request {
  cookies: Record<string, string | undefined>;
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Optional() private readonly cognitoOidc?: CognitoOidcService,
  ) {}

  @Get('providers')
  @ApiOkResponse({ description: 'Return active authentication mode and SSO providers' })
  providers(): CognitoProviderInfo {
    if (this.cognitoOidc) {
      return this.cognitoOidc.getProviderInfo();
    }
    return {
      authMode: this.authService.getAuthMode(),
      cognitoConfigured: false,
      providers: ['Google', 'Microsoft', 'Cognito'],
    };
  }

  @Get('cognito/authorize')
  @ApiOkResponse({ description: 'Initiate AWS Cognito OIDC / Federated SSO flow' })
  cognitoAuthorize(
    @Res() res: Response,
    @Query('provider') provider?: string,
    @Query('redirectTo') redirectTo?: string,
  ): void {
    if (!this.cognitoOidc) {
      res.status(HttpStatus.NOT_IMPLEMENTED).send('Cognito OIDC service unavailable');
      return;
    }

    const { url, signedStateCookie } = this.cognitoOidc.buildAuthorizeRedirect({
      ...(provider ? { provider } : {}),
      ...(redirectTo ? { redirectTo } : {}),
    });

    res.cookie(this.cognitoOidc.getOidcStateCookieName(), signedStateCookie, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 5 * 60 * 1000,
    });
    res.redirect(url);
  }

  @Get('cognito/callback')
  @ApiOkResponse({ description: 'Complete AWS Cognito OIDC callback and establish session' })
  async cognitoCallback(
    @Req() req: RequestWithCookies,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
  ): Promise<void> {
    if (!this.cognitoOidc) {
      res.status(HttpStatus.NOT_IMPLEMENTED).send('Cognito OIDC service unavailable');
      return;
    }

    const stateCookieName = this.cognitoOidc.getOidcStateCookieName();
    const signedStateCookie = req.cookies[stateCookieName];
    const { sessionToken, redirectTo } = await this.cognitoOidc.handleCallback({
      code,
      state,
      signedStateCookie,
    });

    res.clearCookie(stateCookieName, { path: '/' });
    res.cookie(this.authService.getCookieName(), sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: this.authService.getSessionMaxAgeMs(),
    });

    const webUrl = this.authService.getWebUrl().replace(/\/$/, '');
    res.redirect(`${webUrl}${redirectTo}`);
  }

  @Get('dev/users')
  @ApiOkResponse({ description: 'List seeded users for simulated local auth' })
  listDevUsers(): Promise<DevUsersResponse> {
    return this.authService.listDevUsers();
  }

  @Post('dev/login')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ description: 'Start a simulated local session' })
  async loginDev(
    @Body() dto: DevLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUser> {
    const { user, token } = await this.authService.loginDevUser(dto.email);
    const maxAgeMs = this.authService.getSessionMaxAgeMs();
    res.cookie(this.authService.getCookieName(), token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: maxAgeMs,
    });
    return user;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Res({ passthrough: true }) res: Response): {
    ok: true;
    logoutUrl: string | null;
  } {
    res.clearCookie(this.authService.getCookieName(), { path: '/' });
    return {
      ok: true,
      logoutUrl: this.cognitoOidc?.buildCognitoLogoutUrl() ?? null,
    };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ description: 'Return the current authenticated user' })
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }
}
