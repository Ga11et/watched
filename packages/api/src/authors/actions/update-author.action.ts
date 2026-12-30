import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import { AuthorsService } from '../authors.service';
import type { AuthorWriteResult } from '../authors.types';
import type { UpdateAuthorDto } from '../dto/body/update-author.dto';
import {
  AuthorPhotoChange,
  PhotoUnavailableError,
} from './author-photo-change';

@Injectable()
export class UpdateAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ids: { readonly ownerId: string; readonly authorId: string },
    dto: UpdateAuthorDto,
  ): Promise<AuthorWriteResult> {
    const photo = new AuthorPhotoChange(this.files, this.authors);
    try {
      const result = await this.db.transaction<AuthorWriteResult>(
        async (manager) => {
          const author = await this.authors.findByIdForUpdate(
            ids.authorId,
            manager,
          );
          if (!author) {
            return {
              status: 'error',
              details: { code: 'author_not_found' },
              message: `Автор с ID ${ids.authorId} не найден`,
            };
          }

          const {
            fullName = author.fullName,
            comment = author.comment,
            photoId,
          } = dto;
          const photoChanged =
            photoId !== undefined &&
            (photoId !== null || author.photo !== null);
          if (
            fullName === author.fullName &&
            comment === author.comment &&
            !photoChanged
          ) {
            return {
              status: 'skip',
              details: this.authors.toAuthorDto(author),
              message: 'Данные автора не изменились',
            };
          }

          author.fullName = fullName;
          author.comment = comment;
          author.updatedAt = new Date();
          if (photoChanged) {
            const ref =
              photoId === null
                ? null
                : { ownerId: ids.ownerId, fileId: photoId };
            await photo.apply(author, ref, manager);
          }
          const saved = await this.authors.save(author, manager);
          return {
            status: 'success',
            details: saved,
            message: 'Автор обновлён',
          };
        },
      );
      await photo.afterCommit();
      return result;
    } catch (error: unknown) {
      await photo.afterRollback();
      if (error instanceof PhotoUnavailableError) {
        return {
          status: 'error',
          details: { code: 'photo_unavailable' },
          message: error.message,
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить автора',
      };
    }
  }
}
