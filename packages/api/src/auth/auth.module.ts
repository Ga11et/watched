import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { JwtService } from './jwt.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController],
  providers: [JwtService],
  exports: [JwtService],
})
export class AuthModule {}
