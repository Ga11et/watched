import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FileAttachmentsService } from '../../files/file-attachments.service';
import type { UploadedFile } from '../../files/files.types';
import { AuthorsService } from '../authors.service';
import type { UpdateAuthorInput, UpdateAuthorResult } from '../authors.types';

@Injectable()
export class UpdateAuthorAction {
  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FileAttachmentsService,
  ) {}

  async execute(input: UpdateAuthorInput): Promise<UpdateAuthorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const { authorId } = input;
        const author = await this.authors.findByIdForUpdate(authorId, manager);
        if (!author) {
          return {
            status: 'error',
            details: { code: 'author_not_found' },
            message: `Автор с ID ${authorId} не найден`,
          };
        }

        if (input.fullName !== undefined) {
          author.fullName = input.fullName;
        }
        if (input.comment !== undefined) {
          author.comment = input.comment;
        }

        if (input.photoId !== undefined) {
          if (input.photoId !== null) {
            upload = await this.files.take(
              { ownerId: input.ownerId, fileId: input.photoId },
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
