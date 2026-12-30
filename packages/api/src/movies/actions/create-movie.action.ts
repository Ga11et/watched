import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DirectorsService } from '../../directors/directors.service';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import type { CreateMovieDto } from '../dto/body/create-movie.dto';
import { Movie } from '../entities/movie.entity';
import {
  DirectorsNotFoundError,
  PosterUnavailableError,
} from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { CreateMovieResult } from '../movies.types';

@Injectable()
export class CreateMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
    private readonly directors: DirectorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateMovieDto,
  ): Promise<CreateMovieResult> {
    let upload: UploadedFile | null = null;
    let newPoster: string | null = null;
    try {
      const saved = await this.db.transaction(async (manager) => {
        if (
          dto.directorIds !== undefined &&
          !(await this.directors.allExistForUpdate(dto.directorIds, manager))
        ) {
          throw new DirectorsNotFoundError();
        }

        if (dto.posterId != null) {
          upload = await this.files.take(
            { ownerId, fileId: dto.posterId },
            manager,
          );
          if (!upload) throw new PosterUnavailableError();
          newPoster = await this.movies.savePoster(upload);
        }

        const movie = new Movie();
        movie.title = dto.title;
        movie.genre = dto.genre ?? null;
        movie.releaseYear = dto.releaseYear ?? null;
        movie.poster = newPoster;
        return this.movies.save(movie, dto.directorIds, manager);
      });

      if (upload) await this.files.removeFile(upload).catch(() => undefined);
      return { status: 'success', details: saved, message: 'Фильм создан' };
    } catch (error: unknown) {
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
        message: 'Не удалось создать фильм',
      };
    }
  }
}
