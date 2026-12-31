import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { LoginAsGuestAction } from './actions/login-as-guest.action';
import { LoginAction } from './actions/login.action';
import { RegisterUserAction } from './actions/register-user.action';
import { AuthController } from './auth.controller';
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
  ],
  exports: [ResolveSessionQuery],
})
export class AuthModule {}
