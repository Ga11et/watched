import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../../auth/auth.types';
import { UserListsForUsersService } from '../../user-lists/user-lists-for-users.service';
import { UsersService } from '../users.service';
import type { DeleteUserResult } from '../users.types';

@Injectable()
export class DeleteUserAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
    private readonly lists: UserListsForUsersService,
  ) {}

  async execute(
    actor: AuthUser,
    identifier: string,
  ): Promise<DeleteUserResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const target = await this.users.getDeletionTargetForUpdate(
          actor,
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
