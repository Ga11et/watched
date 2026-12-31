import { Module } from '@nestjs/common';
import { UserListsForUsersService } from './user-lists-for-users.service';
import { UserListsForUsersRepository } from './user-lists-for-users.repository';

@Module({
  providers: [UserListsForUsersRepository, UserListsForUsersService],
  exports: [UserListsForUsersService],
})
export class UserListsForUsersModule {}
