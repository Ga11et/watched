import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../../auth/auth.types';
import { UserListsForUsersService } from '../../user-lists/user-lists-for-users.service';
import { UsersService } from '../users.service';
import type { UserDeletionSummaryResult } from '../users.types';

@Injectable()
export class GetUserDeletionSummaryAction {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersService,
    private readonly lists: UserListsForUsersService,
  ) {}

  async execute(
    actor: AuthUser,
    identifier: string,
  ): Promise<UserDeletionSummaryResult> {
    try {
      // Пользователь и счётчики всех списков должны относиться к одному снимку БД.
      return await this.db.transaction('REPEATABLE READ', async (manager) => {
        const target = await this.users.getDeletionTarget(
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

        const { books, movies, series, games } = await this.lists.countByUserId(
          target.id,
          manager,
        );
        return {
          status: 'success',
          details: { books, movies, series, games },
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
