import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { DevUsersResponse, SessionUser } from '@openboard/shared';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { DevLoginDto } from './dto/dev-login.dto';
import { SessionGuard } from './guards/session.guard';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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
  logout(@Res({ passthrough: true }) res: Response): { ok: true } {
    res.clearCookie(this.authService.getCookieName(), { path: '/' });
    return { ok: true };
  }

  @Get('me')
  @UseGuards(SessionGuard)
  @ApiOkResponse({ description: 'Return the current authenticated user' })
  me(@CurrentUser() user: SessionUser): SessionUser {
    return user;
  }
}
