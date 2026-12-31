import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { UserListsForUsersRepository } from './user-lists-for-users.repository';
import type { UserListCounts } from './user-lists.types';

@Injectable()
export class UserListsForUsersService {
  constructor(private readonly lists: UserListsForUsersRepository) {}

  async countByUserId(
    userId: string,
    manager: EntityManager,
  ): Promise<UserListCounts> {
    try {
      return await this.lists.countByUserId(userId, manager);
    } catch {
      throw new Error('Не удалось посчитать записи пользователя');
    }
  }

  async deleteByUserId(userId: string, manager: EntityManager): Promise<void> {
    try {
      await this.lists.deleteByUserId(userId, manager);
    } catch {
      throw new Error('Не удалось удалить записи пользователя');
    }
  }
}
