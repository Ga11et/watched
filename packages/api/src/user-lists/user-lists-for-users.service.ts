import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { UserListsRepository } from './user-lists.repository';
import type { UserListCounts } from './user-lists.types';

@Injectable()
export class UserListsForUsersService {
  constructor(private readonly lists: UserListsRepository) {}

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
