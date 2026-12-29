import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CognitoOidcService } from './cognito-oidc.service';
import { SessionGuard } from './guards/session.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, CognitoOidcService, SessionGuard],
  exports: [AuthService, CognitoOidcService, SessionGuard],
})
export class AuthModule {}
