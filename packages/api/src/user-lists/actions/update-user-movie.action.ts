import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MoviesForUserListsService } from '../../movies/movies-for-user-lists.service';
import { toUserMovieDto } from '../user-lists.mapper';
import { UserListsService } from '../user-lists.service';
import type {
  UpdateUserMovieInput,
  UpdateUserMovieResult,
} from '../user-lists.types';

@Injectable()
export class UpdateUserMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly lists: UserListsService,
    private readonly movies: MoviesForUserListsService,
  ) {}

  async execute({
    entryId,
    actor,
    ...fields
  }: UpdateUserMovieInput): Promise<UpdateUserMovieResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const entry = await this.lists.updateMovieEntry(
          entryId,
          actor,
          fields,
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
