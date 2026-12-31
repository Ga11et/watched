import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MoviesForUserListsService } from '../../movies/movies-for-user-lists.service';
import { UsersForUserListsService } from '../../users/users-for-user-lists.service';
import type { ListOwnerLookup } from '../../users/users.types';
import { toUserMovieDto } from '../user-lists.mapper';
import { UserListsService } from '../user-lists.service';
import type { ListReadResult, ListsByOwner } from '../user-lists.types';

type ListReaders = {
  [K in keyof ListsByOwner]: () => Promise<ListsByOwner[K]>;
};

@Injectable()
export class GetUserListQuery {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersForUserListsService,
    private readonly lists: UserListsService,
    private readonly movies: MoviesForUserListsService,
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
        const { userId } = owner;
        const read: ListReaders = {
          books: () => this.lists.booksByOwner(userId, manager),
          movies: async () => {
            const entries = await this.lists.moviesByOwner(userId, manager);
            const movies = await this.movies.byIds(
              entries.map((entry) => entry.movieId),
              manager,
            );
            return entries.map((entry) => toUserMovieDto(entry, movies));
          },
          series: () => this.lists.seriesByOwner(userId, manager),
          games: () => this.lists.gamesByOwner(userId, manager),
          // До реализации списков авторов и режиссёров сохраняем пустые ответы.
          authors: () => Promise.resolve([]),
          directors: () => Promise.resolve([]),
        };
        const entries = await read[list]();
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
