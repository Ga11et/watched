import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { Movie } from '../entities/movie.entity';
import { MoviesService } from '../movies.service';
import type { CreateMovieInput, CreateMovieResult } from '../movies.types';

@Injectable()
export class CreateMovieAction {
  constructor(
    private readonly db: DataSource,
    private readonly movies: MoviesService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: CreateMovieInput): Promise<CreateMovieResult> {
    let upload: UploadedFile | null = null;
    let newPoster: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        if (input.posterId != null) {
          upload = await this.files.take(
            { ownerId: input.ownerId, fileId: input.posterId },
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
        movie.title = input.title;
        movie.genre = input.genre ?? null;
        movie.releaseYear = input.releaseYear ?? null;
        movie.poster = newPoster;
        const saved = await this.movies.save(movie, input.directorIds, manager);
        return { status: 'success', details: saved, message: 'Фильм создан' };
      });
    } catch (error: unknown) {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
      if (newPoster) {
        await this.movies.removePoster(newPoster).catch(() => undefined);
      }
      if (this.movies.isMissingDirectorError(error)) {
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
