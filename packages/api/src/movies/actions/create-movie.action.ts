import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import type { CreateMovieDto } from '../dto/body/create-movie.dto';
import { Movie } from '../entities/movie.entity';
import { DirectorsNotFoundError } from '../movies.errors';
import { MoviesService } from '../movies.service';
import type { CreateMovieResult } from '../movies.types';

@Injectable()
export class CreateMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateMovieDto,
  ): Promise<CreateMovieResult> {
    let upload: UploadedFile | null = null;
    let newPoster: string | null = null;
    try {
      return await this.db.transaction<CreateMovieResult>(async (manager) => {
        if (dto.posterId != null) {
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

        const movie = new Movie();
        movie.title = dto.title;
        movie.genre = dto.genre ?? null;
        movie.releaseYear = dto.releaseYear ?? null;
        movie.poster = newPoster;
        const saved = await this.movies.save(movie, dto.directorIds, manager);
        return { status: 'success', details: saved, message: 'Фильм создан' };
      });
    } catch (error: unknown) {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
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
        message: 'Не удалось создать фильм',
      };
    } finally {
      if (upload) await this.files.removeFile(upload).catch(() => undefined);
    }
  }
}
