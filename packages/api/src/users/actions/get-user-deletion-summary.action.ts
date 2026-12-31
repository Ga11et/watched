import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserListsForUsersService } from '../../user-lists/user-lists-for-users.service';
import { toUserDeletionSummaryDto } from '../users.mapper';
import { UsersService } from '../users.service';
import type { UserDeletionSummaryResult, UsersAccess } from '../users.types';

@Injectable()
export class GetUserDeletionSummaryAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
    private readonly lists: UserListsForUsersService,
  ) {}

  async execute(
    access: UsersAccess,
    identifier: string,
  ): Promise<UserDeletionSummaryResult> {
    try {
      if (!access.canManageAccounts) {
        return {
          status: 'error',
          details: { code: 'forbidden' },
          message: 'Admin access required',
        };
      }

      // Пользователь и счётчики всех списков должны относиться к одному снимку БД.
      return await this.db.transaction('REPEATABLE READ', async (manager) => {
        const target = await this.users.getDeletionTarget(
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

        const counts = await this.lists.countByUserId(target.id, manager);
        return {
          status: 'success',
          details: toUserDeletionSummaryDto(counts),
          message: 'Сводка удаления получена',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось получить сводку удаления',
      };
    }
  }
}
