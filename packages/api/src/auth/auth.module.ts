import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { LoginAsGuestAction } from './actions/login-as-guest.action';
import { LoginAction } from './actions/login.action';
import { RegisterUserAction } from './actions/register-user.action';
import { ResolveSessionAction } from './actions/resolve-session.action';
import { AuthController } from './auth.controller';
import { JwtService } from './jwt.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [
    JwtService,
    RegisterUserAction,
    LoginAction,
    LoginAsGuestAction,
    ResolveSessionAction,
  ],
  exports: [ResolveSessionAction],
})
export class AuthModule {}
