import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MoviesForUserListsService } from '../../movies/movies-for-user-lists.service';
import { UsersForUserListsService } from '../../users/users-for-user-lists.service';
import type { UserMovieDto } from '../dto/response/user-movie.dto';
import { toUserMovieDto } from '../user-lists.mapper';
import { UserListsService } from '../user-lists.service';
import type { ListReadAccess, ListReadResult } from '../user-lists.types';

@Injectable()
export class GetUserMovieQuery {
  constructor(
    private readonly db: DataSource,
    private readonly users: UsersForUserListsService,
    private readonly lists: UserListsService,
    private readonly movies: MoviesForUserListsService,
  ) {}

  async execute(
    id: string,
    scope: ListReadAccess['ownerScope'],
  ): Promise<ListReadResult<UserMovieDto>> {
    try {
      return await this.db.transaction('REPEATABLE READ', async (manager) => {
        const entry = await this.lists.findMovieEntry(id, manager);
        if (!entry) {
          return {
            status: 'error',
            details: { code: 'not_found' },
            message: 'UserMovie not found',
          };
        }
        const visibility = await this.users.ownerVisibility(
          { userId: entry.userId, scope },
          manager,
        );
        if (visibility === 'internal_error') {
          return {
            status: 'error',
            details: { code: 'internal_error' },
            message: 'Не удалось проверить владельца записи',
          };
        }
        if (visibility === 'hidden') {
          return {
            status: 'error',
            details: { code: 'not_found' },
            message: 'UserMovie not found',
          };
        }
        const movies = await this.movies.byIds([entry.movieId], manager);
        return {
          status: 'success',
          details: toUserMovieDto(entry, movies),
          message: 'Запись фильма получена',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось получить запись фильма',
      };
    }
  }
}
