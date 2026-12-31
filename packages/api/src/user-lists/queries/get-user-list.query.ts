import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UsersForUserListsService } from '../../users/users-for-user-lists.service';
import type { ListOwnerLookup } from '../../users/users.types';
import { UserListsService } from '../user-lists.service';
import type { ListReadResult, ListsByOwner } from '../user-lists.types';

@Injectable()
export class GetUserListQuery {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersForUserListsService,
    private readonly lists: UserListsService,
  ) {}

  async execute<K extends keyof ListsByOwner>(
    list: K,
    owner: ListOwnerLookup,
  ): Promise<ListReadResult<ListsByOwner[K]>> {
    try {
      return await this.db.transaction('REPEATABLE READ', async (manager) => {
        const visibility = await this.users.ownerVisibility(owner, manager);
        if (visibility === 'internal_error') {
          return {
            status: 'error',
            details: { code: 'internal_error' },
            message: 'Не удалось проверить владельца списка',
          };
        }
        if (visibility === 'hidden') {
          return {
            status: 'error',
            details: { code: 'not_found' },
            message: 'User not found',
          };
        }
        const entries = await this.lists.getByOwner(
          list,
          owner.userId,
          manager,
        );
        return {
          status: 'success',
          details: entries,
          message: 'Список пользователя получен',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось получить список пользователя',
      };
    }
  }
}
