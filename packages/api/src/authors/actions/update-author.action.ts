import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import { AuthorsService, isMissingPhotoFile } from '../authors.service';
import type { UpdateAuthorResult } from '../authors.types';
import type { UpdateAuthorDto } from '../dto/body/update-author.dto';

@Injectable()
export class UpdateAuthorAction {
  private readonly logger = new Logger(UpdateAuthorAction.name);

  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ids: { readonly ownerId: string; readonly authorId: string },
    dto: UpdateAuthorDto,
  ): Promise<UpdateAuthorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    let previousPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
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
          photoId !== undefined && (photoId !== null || author.photo !== null);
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
        if (photoId != null) {
          upload = await this.files.take(
            { ownerId: ids.ownerId, fileId: photoId },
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
        if (photoChanged) {
          previousPhoto = author.photo;
          author.photo = newPhoto;
        }
        const saved = await this.authors.save(author, manager);
        return {
          status: 'success',
          details: saved,
          message: 'Автор обновлён',
        };
      });
    } catch (error: unknown) {
      // После отката нужны и временная загрузка, и прежняя фотография.
      upload = null;
      previousPhoto = null;
      if (newPhoto) {
        await this.authors
          .removePhoto(newPhoto)
          .catch((cleanupError: unknown) => this.logger.warn(cleanupError));
      }
      if (isMissingPhotoFile(error)) {
        return {
          status: 'error',
          details: { code: 'photo_unavailable' },
          message: 'Фотография недоступна',
        };
      }
      return {
        status: 'error',
        details: { code: 'internal_error' },
        message: 'Не удалось обновить автора',
      };
    } finally {
      if (upload) {
        await this.files
          .removeFile(upload)
          .catch((error: unknown) => this.logger.warn(error));
      }
      if (previousPhoto !== null) {
        await this.authors
          .removePhoto(previousPhoto)
          .catch((error: unknown) => this.logger.warn(error));
      }
    }
  }
}
