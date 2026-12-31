import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersModule } from '../users/users.module';
import { LoginAsGuestAction } from './actions/login-as-guest.action';
import { LoginAction } from './actions/login.action';
import { RegisterUserAction } from './actions/register-user.action';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guards';
import { JwtService } from './jwt.service';
import { ResolveSessionQuery } from './queries/resolve-session.query';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    JwtService,
    RegisterUserAction,
    LoginAction,
    LoginAsGuestAction,
    ResolveSessionQuery,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
