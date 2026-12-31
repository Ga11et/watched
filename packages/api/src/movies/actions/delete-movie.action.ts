import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MovieInUseError } from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { DeleteMovieInput, DeleteMovieResult } from '../movies.types';

@Injectable()
export class DeleteMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
  ) {}

  async execute({ movieId }: DeleteMovieInput): Promise<DeleteMovieResult> {
    let posterToRemove: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const movie = await this.movies.findByIdForUpdate(movieId, manager);
        if (!movie) {
          return {
            status: 'error',
            details: { code: 'movie_not_found' },
            message: `Фильм с ID ${movieId} не найден`,
          };
        }
        await this.movies.remove(movie.id, manager);
        posterToRemove = movie.poster;
        return { status: 'success', details: [], message: 'Фильм удалён' };
      });
    } catch (error: unknown) {
      posterToRemove = null;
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
    } finally {
      if (posterToRemove) {
        await this.movies
          .removeUnusedPoster(posterToRemove)
          .catch(() => undefined);
      }
    }
  }
}
