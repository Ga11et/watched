import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MoviesForUserListsService } from '../../movies/movies-for-user-lists.service';
import type { CreateUserMovieDto } from '../dto/create-user-movie.dto';
import { toUserMovieDto } from '../user-lists.mapper';
import { UserListsService } from '../user-lists.service';
import type { CreateUserMovieResult } from '../user-lists.types';

@Injectable()
export class CreateUserMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly lists: UserListsService,
    private readonly movies: MoviesForUserListsService,
  ) {}

  async execute(
    userId: string,
    dto: CreateUserMovieDto,
  ): Promise<CreateUserMovieResult> {
    try {
      return await this.db.transaction(async (manager) => {
        const match = await this.movies.findByTitle(dto.title, manager);
        if (match.kind === 'missing') {
          return {
            status: 'error',
            details: { code: 'not_found' },
            message: 'Movie not found',
          };
        }
        if (match.kind === 'ambiguous') {
          return {
            status: 'error',
            details: { code: 'conflict' },
            message: 'Multiple movies have this exact title',
          };
        }
        const entry = await this.lists.createMovieEntry(
          { userId, movieId: match.id },
          dto,
          manager,
        );
        const movies = await this.movies.byIds([entry.movieId], manager);
        return {
          status: 'success',
          details: toUserMovieDto(entry, movies),
          message: 'Фильм добавлен в список',
        };
      });
    } catch (error: unknown) {
      const conflict = this.lists.movieConflict(error);
      if (conflict === 'duplicate') {
        return {
          status: 'error',
          details: { code: 'conflict' },
          message: 'UserMovie already exists',
        };
      }
      if (conflict === 'movie_missing') {
        return {
          status: 'error',
          details: { code: 'not_found' },
          message: 'Не удалось добавить фильм в пользовательский список',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось добавить фильм в пользовательский список',
      };
    }
  }
}
