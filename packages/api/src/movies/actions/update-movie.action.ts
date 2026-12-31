import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import type { UpdateMovieDto } from '../dto/body/update-movie.dto';
import { DirectorsNotFoundError } from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { UpdateMovieIds, UpdateMovieResult } from '../movies.types';

@Injectable()
export class UpdateMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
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
      return await this.db.transaction<UpdateMovieResult>(async (manager) => {
        const movie = await this.movies.findByIdForUpdate(movieId, manager);
        if (!movie) {
          return {
            status: 'error',
            details: { code: 'movie_not_found' },
            message: `Фильм с ID ${movieId} не найден`,
          };
        }

        if (dto.posterId !== undefined) {
          if (dto.posterId !== null) {
            upload = await this.files.take(
              { ownerId, fileId: dto.posterId },
              manager,
            );
            if (!upload) {
              return {
                status: 'error',
                details: { code: 'poster_unavailable' },
                message: 'Постер недоступен',
              };
            }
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
        const saved = await this.movies.save(movie, dto.directorIds, manager);
        return { status: 'success', details: saved, message: 'Фильм обновлён' };
      });
    } catch (error: unknown) {
      // При откате и загрузка, и прежний постер нужны для повторной попытки.
      upload = null;
      previousPoster = null;
      if (newPoster) {
        await this.movies.removePoster(newPoster).catch(() => undefined);
      }
      if (error instanceof DirectorsNotFoundError) {
        return {
          status: 'error',
          details: { code: 'directors_not_found' },
          message: 'Один или несколько режиссёров не найдены',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить фильм',
      };
    } finally {
      if (upload) await this.files.removeFile(upload).catch(() => undefined);
      if (previousPoster) {
        await this.movies
          .removeUnusedPoster(previousPoster)
          .catch(() => undefined);
      }
    }
  }
}
