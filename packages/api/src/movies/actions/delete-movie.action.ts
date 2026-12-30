import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MovieInUseError, MovieNotFoundError } from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { DeleteMovieResult } from '../movies.types';

@Injectable()
export class DeleteMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
  ) {}

  async execute(id: string): Promise<DeleteMovieResult> {
    try {
      const poster = await this.db.transaction(async (manager) => {
        const movie = await this.movies.getByIdForUpdate(id, manager);
        await this.movies.remove(movie.id, manager);
        return movie.poster;
      });
      if (poster) {
        await this.movies.removeUnusedPoster(poster).catch(() => undefined);
      }
      return { status: 'success', details: [], message: 'Фильм удалён' };
    } catch (error: unknown) {
      if (error instanceof MovieNotFoundError) {
        return {
          status: 'error',
          details: { code: 'movie_not_found' },
          message: error.message,
        };
      }
      if (error instanceof MovieInUseError) {
        return {
          status: 'error',
          details: { code: 'movie_in_use' },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось удалить фильм',
      };
    }
  }
}
