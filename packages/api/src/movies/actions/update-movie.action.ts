import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DirectorsService } from '../../directors/directors.service';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import type { UpdateMovieDto } from '../dto/body/update-movie.dto';
import {
  DirectorsNotFoundError,
  MovieNotFoundError,
  PosterUnavailableError,
} from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { UpdateMovieIds, UpdateMovieResult } from '../movies.types';

@Injectable()
export class UpdateMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
    private readonly directors: DirectorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    { movieId, ownerId }: UpdateMovieIds,
    dto: UpdateMovieDto,
  ): Promise<UpdateMovieResult> {
    let upload: UploadedFile | null = null;
    let newPoster: string | null = null;
    let previousPoster: string | null = null;
    try {
      const saved = await this.db.transaction(async (manager) => {
        const movie = await this.movies.getByIdForUpdate(movieId, manager);
        if (
          dto.directorIds !== undefined &&
          !(await this.directors.allExistForUpdate(dto.directorIds, manager))
        ) {
          throw new DirectorsNotFoundError();
        }

        if (dto.posterId !== undefined) {
          if (dto.posterId !== null) {
            upload = await this.files.take(
              { ownerId, fileId: dto.posterId },
              manager,
            );
            if (!upload) throw new PosterUnavailableError();
            newPoster = await this.movies.savePoster(upload);
          }
          previousPoster = movie.poster;
          movie.poster = newPoster;
        }

        if (dto.title !== undefined) movie.title = dto.title;
        if (dto.genre !== undefined) movie.genre = dto.genre;
        if (dto.releaseYear !== undefined) movie.releaseYear = dto.releaseYear;
        movie.updatedAt = new Date(
          Math.max(Date.now(), movie.updatedAt.getTime() + 1),
        );
        return this.movies.save(movie, dto.directorIds, manager);
      });

      if (upload) await this.files.removeFile(upload).catch(() => undefined);
      if (previousPoster) {
        await this.movies
          .removeUnusedPoster(previousPoster)
          .catch(() => undefined);
      }
      return { status: 'success', details: saved, message: 'Фильм обновлён' };
    } catch (error: unknown) {
      // При откате и загрузка, и прежний постер нужны для повторной попытки.
      if (newPoster) {
        await this.movies.removePoster(newPoster).catch(() => undefined);
      }
      if (error instanceof MovieNotFoundError) {
        return {
          status: 'error',
          details: { code: 'movie_not_found' },
          message: error.message,
        };
      }
      if (error instanceof DirectorsNotFoundError) {
        return {
          status: 'error',
          details: { code: 'directors_not_found' },
          message: 'Один или несколько режиссёров не найдены',
        };
      }
      if (error instanceof PosterUnavailableError) {
        return {
          status: 'error',
          details: { code: 'poster_unavailable' },
          message: 'Постер недоступен',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить фильм',
      };
    }
  }
}
