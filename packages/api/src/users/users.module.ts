import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserListsModule } from '../user-lists/user-lists.module';
import { DeleteUserAction } from './actions/delete-user.action';
import { GetUserDeletionSummaryAction } from './actions/get-user-deletion-summary.action';
import { CurrentUserController } from './current-user.controller';
import { User } from './entities/user.entity';
import { UsersForAuthService } from './users-for-auth.service';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), UserListsModule],
  controllers: [UsersController, CurrentUserController],
  providers: [
    UsersRepository,
    UsersService,
    UsersForAuthService,
    GetUserDeletionSummaryAction,
    DeleteUserAction,
  ],
  exports: [UsersForAuthService],
})
export class UsersModule {}
