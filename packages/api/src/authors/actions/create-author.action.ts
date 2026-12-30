import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FilesService } from '../../files/files.service';
import type { UploadedFile } from '../../files/files.types';
import { AuthorsService, isMissingPhotoFile } from '../authors.service';
import type { CreateAuthorResult } from '../authors.types';
import type { CreateAuthorDto } from '../dto/body/create-author.dto';
import { Author } from '../entities/author.entity';

@Injectable()
export class CreateAuthorAction {
  private readonly logger = new Logger(CreateAuthorAction.name);

  constructor(
    private readonly db: DataSource,
    private readonly authors: AuthorsService,
    private readonly files: FilesService,
  ) {}

  async execute(
    ownerId: string,
    dto: CreateAuthorDto,
  ): Promise<CreateAuthorResult> {
    let upload: UploadedFile | null = null;
    let newPhoto: string | null = null;
    try {
      return await this.db.transaction(async (manager) => {
        const author = new Author();
        author.fullName = dto.fullName;
        author.comment = dto.comment ?? null;

        if (dto.photoId != null) {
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
        author.photo = newPhoto;
        const saved = await this.authors.save(author, manager);
        return { status: 'success', details: saved, message: 'Автор создан' };
      });
    } catch (error: unknown) {
      // После отката временная загрузка доступна для повторной попытки.
      upload = null;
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
        message: 'Не удалось создать автора',
      };
    } finally {
      if (upload) {
        await this.files
          .removeFile(upload)
          .catch((error: unknown) => this.logger.warn(error));
      }
    }
  }
}
