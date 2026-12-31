import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesForAuthorsService } from '../../files/files-for-authors.service';
import type { UploadedFile } from '../../files/files.types';
import { AuthorsService } from '../authors.service';
import type { UpdateAuthorIds, UpdateAuthorResult } from '../authors.types';
import type { UpdateAuthorDto } from '../dto/body/update-author.dto';

@Injectable()
export class UpdateAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesForAuthorsService,
  ) {}

  async execute(
    { authorId, ownerId }: UpdateAuthorIds,
    dto: UpdateAuthorDto,
  ): Promise<UpdateAuthorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const author = await this.authors.findByIdForUpdate(authorId, manager);
        if (!author) {
          return {
            status: 'error',
            details: { code: 'author_not_found' },
            message: `Автор с ID ${authorId} не найден`,
          };
        }

        if (dto.fullName !== undefined) {
          author.fullName = dto.fullName;
        }
        if (dto.comment !== undefined) {
          author.comment = dto.comment;
        }

        if (dto.photoId !== undefined) {
          if (dto.photoId !== null) {
            upload = await this.files.take(
              { ownerId, fileId: dto.photoId },
              manager,
            );
            if (!upload) {
              return {
                status: 'error',
                details: { code: 'photo_unavailable' },
                message: 'Фотография недоступна',
              };
            }
            newPhoto = await this.authors.savePhoto(upload);
          }
          previousPhoto = author.photo;
          author.photo = newPhoto;
        }

        author.updatedAt = new Date(
          Math.max(Date.now(), author.updatedAt.getTime() + 1),
        );
        const saved = await this.authors.save(author, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Автор обновлён',
        };
      });
    } catch {
      // После отката нужны и временная загрузка, и прежняя фотография.
      upload = null;
      previousPhoto = null;
      if (newPhoto) {
        await this.authors.removePhoto(newPhoto).catch(() => undefined);
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить автора',
      };
    } finally {
      if (upload) {
        await this.files.removeFile(upload).catch(() => undefined);
      }
      if (previousPhoto !== null) {
        await this.authors
          .removeUnusedPhoto(previousPhoto)
          .catch(() => undefined);
      }
    }
  }
}
