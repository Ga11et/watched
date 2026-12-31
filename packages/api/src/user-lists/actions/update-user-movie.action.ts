import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthUser } from '../../auth/auth.types';
import { MoviesForUserListsService } from '../../movies/movies-for-user-lists.service';
import type { UpdateUserMovieDto } from '../dto/update-user-movie.dto';
import { toUserMovieDto } from '../user-lists.mapper';
import { UserListsService } from '../user-lists.service';
import type { UpdateUserMovieResult } from '../user-lists.types';

@Injectable()
export class UpdateUserMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly lists: UserListsService,
    private readonly movies: MoviesForUserListsService,
  ) {}

  async execute(
    id: string,
    actor: AuthUser,
    dto: UpdateUserMovieDto,
  ): Promise<UpdateUserMovieResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const entry = await this.lists.updateMovieEntry(
          id,
          actor,
          dto,
          manager,
        );
        if (entry === 'not_found' || entry === 'forbidden') {
          return {
            status: 'error',
            details: { code: entry },
            message:
              entry === 'not_found' ? 'Record not found' : 'Access denied',
          };
        }
        const movies = await this.movies.byIds([entry.movieId], manager);
        return {
          status: 'success',
          details: toUserMovieDto(entry, movies),
          message: 'Запись фильма обновлена',
        };
      });
    } catch {
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Internal server error',
      };
    }
  }
}
