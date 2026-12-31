import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserListsForUsersModule } from '../user-lists/user-lists-for-users.module';
import { ChangeUserRoleAction } from './actions/change-user-role.action';
import { CreateUserAction } from './actions/create-user.action';
import { DeactivateUserAction } from './actions/deactivate-user.action';
import { DeleteUserAction } from './actions/delete-user.action';
import { UpdateUserAction } from './actions/update-user.action';
import { CurrentUserController } from './current-user.controller';
import { User } from './entities/user.entity';
import { GetUserDeletionSummaryQuery } from './queries/get-user-deletion-summary.query';
import { UsersForAuthService } from './users-for-auth.service';
import { UsersForUserListsService } from './users-for-user-lists.service';
import { UsersController } from './users.controller';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  imports: [TypeOrmModule.forFeature([User]), UserListsForUsersModule],
  controllers: [UsersController, CurrentUserController],
  providers: [
    UsersRepository,
    UsersService,
    UsersForAuthService,
    UsersForUserListsService,
    CreateUserAction,
    UpdateUserAction,
    ChangeUserRoleAction,
    DeactivateUserAction,
    GetUserDeletionSummaryQuery,
    DeleteUserAction,
  ],
  exports: [UsersForAuthService, UsersForUserListsService, CreateUserAction],
})
export class UsersModule {}
