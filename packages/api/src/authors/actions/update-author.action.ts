import { Injectable, NotFoundException } from '@nestjs/common';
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
          const { author, changed } = await this.authors.prepareUpdate(
            ids.authorId,
            dto,
            manager,
          );
          if (!changed) {
            return {
              status: 'skip',
              details: this.authors.toAuthorDto(author),
              message: 'Данные автора не изменились',
            };
          }
          if (dto.photoId !== undefined) {
            const ref =
              dto.photoId === null
                ? null
                : { ownerId: ids.ownerId, fileId: dto.photoId };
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
      if (error instanceof NotFoundException) {
        return {
          status: 'error',
          details: { code: 'author_not_found' },
          message: error.message,
        };
      }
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
