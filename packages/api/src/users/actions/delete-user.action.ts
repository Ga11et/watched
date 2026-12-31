import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserListsForUsersService } from '../../user-lists/user-lists-for-users.service';
import { UsersService } from '../users.service';
import type { DeleteUserResult, UsersAccess } from '../users.types';

@Injectable()
export class DeleteUserAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
    private readonly lists: UserListsForUsersService,
  ) {}

  async execute(
    access: UsersAccess,
    identifier: string,
  ): Promise<DeleteUserResult> {
    try {
      if (!access.canManageAccounts) {
        return {
          status: 'error',
          details: { code: 'forbidden' },
          message: 'Admin access required',
        };
      }

      return await this.db.transaction(async (manager) => {
        const target = await this.users.getDeletionTargetForUpdate(
          access,
          identifier,
          manager,
        );
        if (target.kind !== 'allowed') {
          return {
            status: 'error',
            details: { code: target.kind },
            message: target.message,
          };
        }

        await this.lists.deleteByUserId(target.id, manager);
        await this.users.remove(target.id, manager);
        return {
          status: 'success',
          details: [],
          message: 'Пользователь удалён',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить пользователя',
      };
    }
  }
}
